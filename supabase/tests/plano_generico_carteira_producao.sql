-- Plano genérico nas leituras da Carteira (migration 20261214600000), sobre o esquema de produção:
-- configuração e privilégios das funções, mesmo resultado com e sem o plano genérico por perfil
-- (Administradora, CM, Profissional com e sem vínculo), comparado ao padrão e ao plano sempre sob
-- medida, com objetivos e tarefas comparados como conjunto; negativos (Financeiro, Família, sem
-- vínculo no enriquecimento) e o tempo por chamada como evidência, sem asserção de tempo.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

-- Caso 1 com vários objetivos (um com duas versões) e várias tarefas: as listas do enriquecimento
-- não têm ordem definida (`jsonb_agg` sem `order by`), por isso a paridade as compara como conjunto.
set local session_replication_role = replica;
insert into cadastro.objetivo_cuidado(id,paciente_id)
 select ('7fa00000-0000-4000-8000-00000000000'||i)::uuid,'7f300000-0000-4000-8000-000000000001' from generate_series(1,3) i;
insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id)
 select gen_random_uuid(),('7fa00000-0000-4000-8000-00000000000'||i)::uuid,v,nullif(v-1,0),pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000c'
 from generate_series(1,3) i cross join generate_series(1,case when i=1 then 2 else 1 end) v;
insert into cadastro.tarefa_cuidado(id,paciente_id)
 select ('7fb00000-0000-4000-8000-00000000000'||i)::uuid,'7f300000-0000-4000-8000-000000000001' from generate_series(1,3) i;
insert into cadastro.tarefa_cuidado_versao(id,tarefa_id,versao,conteudo_cifrado,criado_por_usuario_id)
 select gen_random_uuid(),('7fb00000-0000-4000-8000-00000000000'||i)::uuid,1,pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000c'
 from generate_series(1,3) i;
set local session_replication_role = origin;

do $$
declare f regprocedure;
begin
 foreach f in array array['api.enriquecer_lista_casos(jsonb)'::regprocedure, 'api.consultar_resumo_carteira(uuid,uuid)'::regprocedure] loop
  if not exists (select 1 from pg_proc p where p.oid = f and 'plan_cache_mode=force_generic_plan' = any(p.proconfig)) then
   raise exception 'SEM_PLANO_GENERICO %', f; end if;
  if (select pg_get_userbyid(p.proowner) from pg_proc p where p.oid = f) <> 'ffcmapp_carteira_owner' then
   raise exception 'OWNER_MUDOU %', f; end if;
  if not exists (select 1 from pg_proc p where p.oid = f and p.prosecdef
     and 'search_path=""' = any(p.proconfig) and 'row_security=on' = any(p.proconfig)) then
   raise exception 'CONFIG_DE_SEGURANCA_MUDOU %', f; end if;
  if not has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then
   raise exception 'ACL_MUDOU %', f; end if;
 end loop;
end $$;

create function pg_temp.pg_resumo(rot text) returns jsonb language plpgsql as $$
declare sid uuid; r jsonb;
begin
 perform pg_temp.tf_claims(rot); select a.sid into sid from tf_ator a where a.rotulo=rot;
 set local role authenticated; r := api.consultar_resumo_carteira(sid, gen_random_uuid()); reset role;
 return r - 'request_id';
end $$;
create function pg_temp.pg_enriquecer(rot text, caso uuid default '7f300000-0000-4000-8000-000000000001') returns jsonb
language plpgsql as $$
declare r jsonb; req uuid := gen_random_uuid(); t jsonb;
begin
 perform pg_temp.tf_claims(rot);
 t := pg_temp.tf_assinar(jsonb_build_object('pacientes', jsonb_build_array(caso), 'detalhar', true, 'request_id', req),
   'api.enriquecer_lista_casos');
 set local role authenticated; r := api.enriquecer_lista_casos(t); reset role;
 return r - 'request_id';
end $$;
-- Ordena objetivos e tarefas de cada caso (conjuntos sem ordem definida na função).
create function pg_temp.pg_norm(r jsonb) returns jsonb language sql as $$
 select case when jsonb_typeof(r->'dados') is distinct from 'array' then r
  else jsonb_set(r, '{dados}', (select coalesce(jsonb_agg(
    c || jsonb_build_object(
     'objetivos', (select coalesce(jsonb_agg(o order by o::text), '[]') from jsonb_array_elements(c->'objetivos') o),
     'tarefas', (select coalesce(jsonb_agg(t order by t::text), '[]') from jsonb_array_elements(c->'tarefas') t))
    order by n), '[]') from jsonb_array_elements(r->'dados') with ordinality x(c, n))) end $$;
create function pg_temp.pg_tempo(op text, rot text) returns numeric language plpgsql as $$
declare t0 timestamptz := clock_timestamp();
begin
 if op = 'resumo' then perform pg_temp.pg_resumo(rot); else perform pg_temp.pg_enriquecer(rot); end if;
 return round(extract(epoch from clock_timestamp() - t0) * 1000, 1);
end $$;

create temporary table pg_resultado(modo text, op text, rot text, r jsonb);
do $$
declare rot text; i int; tempos_e numeric[] := '{}'; tempos_r numeric[] := '{}';
begin
 -- Com o plano genérico (estado da migration).
 foreach rot in array array['A','C','P','S','F','M'] loop
  insert into pg_resultado values ('generico','resumo',rot,pg_temp.pg_resumo(rot));
  insert into pg_resultado values ('generico','enriquecer',rot,pg_temp.pg_norm(pg_temp.pg_enriquecer(rot)));
 end loop;
 for i in 1..6 loop
  tempos_e := tempos_e || pg_temp.pg_tempo('enriquecer','A');
  tempos_r := tempos_r || pg_temp.pg_tempo('resumo','A');
 end loop;
 raise notice 'PLANO_GENERICO_TEMPOS_OK enriquecer=% resumo=%', tempos_e, tempos_r;

 -- Sem ele (padrão anterior), mesmas chamadas.
 alter function api.enriquecer_lista_casos(jsonb) reset plan_cache_mode;
 alter function api.consultar_resumo_carteira(uuid,uuid) reset plan_cache_mode;
 foreach rot in array array['A','C','P','S','F','M'] loop
  insert into pg_resultado values ('padrao','resumo',rot,pg_temp.pg_resumo(rot));
  insert into pg_resultado values ('padrao','enriquecer',rot,pg_temp.pg_norm(pg_temp.pg_enriquecer(rot)));
 end loop;
 tempos_e := '{}'; tempos_r := '{}';
 for i in 1..6 loop
  tempos_e := tempos_e || pg_temp.pg_tempo('enriquecer','A');
  tempos_r := tempos_r || pg_temp.pg_tempo('resumo','A');
 end loop;
 raise notice 'PLANO_PADRAO_TEMPOS_OK enriquecer=% resumo=%', tempos_e, tempos_r;

 -- Plano sempre sob medida, para comparar também com o caso realmente personalizado.
 alter function api.enriquecer_lista_casos(jsonb) set plan_cache_mode = force_custom_plan;
 alter function api.consultar_resumo_carteira(uuid,uuid) set plan_cache_mode = force_custom_plan;
 foreach rot in array array['A','C','P','S','F','M'] loop
  insert into pg_resultado values ('custom','resumo',rot,pg_temp.pg_resumo(rot));
  insert into pg_resultado values ('custom','enriquecer',rot,pg_temp.pg_norm(pg_temp.pg_enriquecer(rot)));
 end loop;
end $$;

do $$
declare x record;
begin
 -- Paridade: mesmo JSON por perfil e operação nos dois modos.
 for x in select g.op, g.rot, g.r as gen, p.r as pad from pg_resultado g
   join pg_resultado p on p.op = g.op and p.rot = g.rot and p.modo in ('padrao','custom') where g.modo = 'generico' loop
  if x.gen is distinct from x.pad then raise exception 'PARIDADE_% % generico=% padrao=%', x.op, x.rot, x.gen, x.pad; end if;
 end loop;
 if (select count(*) from pg_resultado where modo='custom') <> 12 then raise exception 'RODADA_CUSTOM_INCOMPLETA'; end if;
 -- O caso 1 traz os 3 objetivos (versão vigente) e as 3 tarefas.
 if (select jsonb_array_length(r#>'{dados,0,objetivos}') from pg_resultado where modo='generico' and op='enriquecer' and rot='C') <> 3
   or (select jsonb_array_length(r#>'{dados,0,tarefas}') from pg_resultado where modo='generico' and op='enriquecer' and rot='C') <> 3 then
  raise exception 'OBJETIVOS_TAREFAS %', (select r from pg_resultado where modo='generico' and op='enriquecer' and rot='C'); end if;
 -- Positivos: Administradora, CM e Profissional com vínculo leem o caso 1.
 for x in select * from pg_resultado where modo = 'generico' and rot in ('A','C','P') loop
  if x.r ? 'erro' or (x.r->>'ok') = 'false' then raise exception 'POSITIVO_% % %', x.op, x.rot, x.r; end if;
 end loop;
 if position('7f300000-0000-4000-8000-000000000001' in
   (select r::text from pg_resultado where modo='generico' and op='enriquecer' and rot='C')) = 0 then
  raise exception 'ENRIQUECER_SEM_O_CASO'; end if;
 -- Negativos: sem vínculo no enriquecimento do caso 1; Financeiro e Família nas duas leituras.
 if coalesce((select r#>>'{erro,codigo}' from pg_resultado where modo='generico' and op='enriquecer' and rot='S'),'') <> 'sem_permissao' then
  raise exception 'SEM_VINCULO_ENRIQUECEU %', (select r from pg_resultado where modo='generico' and op='enriquecer' and rot='S'); end if;
 for x in select * from pg_resultado where modo = 'generico' and rot in ('F','M') loop
  if coalesce(x.r#>>'{erro,codigo}','') not in ('sem_permissao','nao_autenticado') then raise exception 'NEGATIVO_% % %', x.op, x.rot, x.r; end if;
 end loop;
 raise notice 'PLANO_GENERICO_PARIDADE_OK';
end $$;

select 'plano_generico_carteira_producao: ok' as resultado;
rollback;
