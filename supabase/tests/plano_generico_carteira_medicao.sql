-- Medição (não roda no ensaio automático; não termina em `_producao`): enriquecimento e resumo da
-- Carteira com 200 casos fictícios, por perfil e por modo de plano (padrão, genérico, sob medida).
-- Rodar: scripts/local/base-producao.sh <migrations acima da versão máxima> supabase/tests/plano_generico_carteira_medicao.sql
-- Perfis: Administradora (200 casos), CM com 60 vínculos, Profissional com 3 vínculos. Cada caso tem
-- 3 objetivos (o primeiro com 2 versões), 3 tarefas e acompanhamento; lote de enriquecimento de até 20.
-- Os modos padrão e genérico se repetem no fim, para separar o efeito do modo do efeito da ordem
-- (cada chamada grava auditoria). A primeira chamada de cada modo replaneja (o ALTER FUNCTION invalida o plano, como numa conexão
-- nova); as outras 9 reaproveitam a conexão. Tempos em ms: primeira, p50 e p95 das 10.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql
set local session_replication_role = replica;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id,criado_em)
 select ('7fc00000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid, pg_temp.tf_env(), '7f000000-0000-4000-8000-00000000000a',
  clock_timestamp() - make_interval(mins => i)
 from generate_series(1,198) i;
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 select gen_random_uuid(), ('7fc00000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid, 1, 'ativo',
  case when i <= 59 then '7f000000-0000-4000-8000-00000000000c'::uuid end, gen_random_uuid(), '7f000000-0000-4000-8000-00000000000a'
 from generate_series(1,198) i;
-- CM com 60 casos (o caso 1 da fixture e mais 59); Profissional com 3 (o caso 1 e mais 2).
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(), ('7fc00000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid, '7f000000-0000-4000-8000-00000000000c'::uuid,
  '7f000000-0000-4000-8000-00000000000a'::uuid, pg_temp.tf_env() from generate_series(1,59) i
 union all
 select gen_random_uuid(), ('7fc00000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid, '7f000000-0000-4000-8000-00000000000b'::uuid,
  '7f000000-0000-4000-8000-00000000000a'::uuid, pg_temp.tf_env() from generate_series(1,2) i;
insert into cadastro.objetivo_cuidado(id,paciente_id)
 select gen_random_uuid(), p.id from cadastro.paciente p cross join generate_series(1,3) where p.id::text like '7f%';
insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id)
 select gen_random_uuid(), o.id, v, nullif(v-1,0), pg_temp.tf_env(), '7f000000-0000-4000-8000-00000000000c'
 from cadastro.objetivo_cuidado o cross join generate_series(1,2) v
 join cadastro.paciente p on p.id = o.paciente_id and p.id::text like '7f%';
insert into cadastro.tarefa_cuidado(id,paciente_id)
 select gen_random_uuid(), p.id from cadastro.paciente p cross join generate_series(1,3) where p.id::text like '7f%';
insert into cadastro.tarefa_cuidado_versao(id,tarefa_id,versao,conteudo_cifrado,criado_por_usuario_id)
 select gen_random_uuid(), t.id, 1, pg_temp.tf_env(), '7f000000-0000-4000-8000-00000000000c'
 from cadastro.tarefa_cuidado t join cadastro.paciente p on p.id = t.paciente_id and p.id::text like '7f%';
set local session_replication_role = origin;
analyze cadastro.paciente, cadastro.acesso_paciente, cadastro.acompanhamento_caso, cadastro.objetivo_cuidado,
 cadastro.objetivo_cuidado_versao, cadastro.tarefa_cuidado, cadastro.tarefa_cuidado_versao;

create function pg_temp.md_lote(rot text) returns jsonb language sql as $$
 select jsonb_agg(id) from (
  select p.id from cadastro.paciente p
  where rot = 'A' or exists (select 1 from cadastro.acesso_paciente x join tf_ator a on a.id = x.usuario_id and a.rotulo = rot
    where x.paciente_id = p.id and x.revogada_em is null)
  order by p.id limit 20) l $$;
create function pg_temp.md_chamar(op text, rot text, lote jsonb) returns numeric language plpgsql as $$
declare sid uuid; t0 timestamptz; r jsonb; req uuid := gen_random_uuid(); t jsonb;
begin
 perform pg_temp.tf_claims(rot); select a.sid into sid from tf_ator a where a.rotulo=rot;
 if op = 'enriquecer' then
  t := pg_temp.tf_assinar(jsonb_build_object('pacientes', lote, 'detalhar', true, 'request_id', req), 'api.enriquecer_lista_casos');
 end if;
 t0 := clock_timestamp();
 set local role authenticated;
 if op = 'resumo' then r := api.consultar_resumo_carteira(sid, req); else r := api.enriquecer_lista_casos(t); end if;
 reset role;
 if r ? 'erro' then raise exception 'MEDICAO_% % %', op, rot, r; end if;
 return extract(epoch from clock_timestamp() - t0) * 1000;
end $$;

do $$
declare modo text; op text; rot text; i int; t numeric[]; lote jsonb; p50 numeric; p95 numeric;
begin
 foreach modo in array array['auto','force_generic_plan','force_custom_plan','force_generic_plan#2','auto#2'] loop
  foreach op in array array['resumo','enriquecer'] loop
   foreach rot in array array['A','C','P'] loop
    if op = 'resumo' then
     execute format('alter function api.consultar_resumo_carteira(uuid,uuid) %s',
       case when split_part(modo,'#',1) = 'auto' then 'reset plan_cache_mode' else 'set plan_cache_mode = ' || split_part(modo,'#',1) end);
    else
     execute format('alter function api.enriquecer_lista_casos(jsonb) %s',
       case when split_part(modo,'#',1) = 'auto' then 'reset plan_cache_mode' else 'set plan_cache_mode = ' || split_part(modo,'#',1) end);
    end if;
    lote := pg_temp.md_lote(rot);
    t := '{}';
    for i in 1..10 loop t := t || pg_temp.md_chamar(op, rot, lote); end loop;
    select percentile_disc(0.5) within group (order by x), percentile_disc(0.95) within group (order by x)
      into p50, p95 from unnest(t[2:10]) x;
    raise notice 'MEDICAO_%_%_%_OK lote=% primeira=% p50=% p95=%', upper(op), rot, upper(replace(modo,'#','_')),
      jsonb_array_length(lote), round(t[1], 1), round(p50, 1), round(p95, 1);
   end loop;
  end loop;
 end loop;
end $$;
rollback;
