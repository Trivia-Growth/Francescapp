-- Tela da Lista em um pedido (migration 20261214800000), sobre o esquema de produção:
--   1. interruptor vazio → indisponivel;
--   2. perfis: Administradora (dois casos, distribuição), CM e Profissional com vínculo (caso 1,
--      sem distribuição), sem vínculo (página vazia), Financeiro e Família recusados;
--   3. paridade bloco a bloco com as RPCs separadas (página, enriquecimento, etapas, resumo,
--      distribuição) e o enriquecimento da rota rica sobre o miolo extraído;
--   4. auditoria por pedido: os eventos de negócio das leituras, no mesmo request_id;
--   5. uma admissão por pedido (um evento de sessão), interruptor de Etapas e falha isolada nos
--      miolos;
--   6. negativos de atestado, de recorte divergente da carteira, de sessão revogada; sem FOR UPDATE.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),'ffcm.etapas_caso.ativo','true','booleano','Prova tela lista','servidor'
on conflict (chave) do update set valor='true';

-- Sessão técnica (T): Administradora com concessão técnica, exceção técnica e senha. Passa pela
-- carteira, mas não lê como sessão clínica: sem código de caso e sem etapa por caso (rota rica).
insert into tf_ator values ('T','7f000000-0000-4000-8000-0000000000aa','7f100000-0000-4000-8000-0000000000aa','administrador');
insert into auth.users(id,email,email_confirmed_at,aud,role)
 values('7f000000-0000-4000-8000-0000000000aa','tecnica@example.test',clock_timestamp(),'authenticated','authenticated');
insert into auth.sessions(id,user_id) values('7f100000-0000-4000-8000-0000000000aa','7f000000-0000-4000-8000-0000000000aa');
insert into public.usuario(id,perfil) values('7f000000-0000-4000-8000-0000000000aa','administrador');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,motivo_cifrado,criada_em,vinculada_em)
 values('7f200000-0000-4000-8000-0000000000aa',pg_temp.tf_env(),md5('tecnica'),'administrador','tecnica','vinculada',
  '7f000000-0000-4000-8000-0000000000aa',pg_temp.tf_env(),now()-interval '1 minute',now());
insert into identidade.excecao_tecnica(usuario_id,concessao_id,motivo_cifrado)
 values('7f000000-0000-4000-8000-0000000000aa','7f200000-0000-4000-8000-0000000000aa',pg_temp.tf_env());
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
 values('7f100000-0000-4000-8000-0000000000aa','7f000000-0000-4000-8000-0000000000aa','7f200000-0000-4000-8000-0000000000aa',1,'tecnica');

create extension if not exists pgrowlocks with schema extensions;
create function pg_temp.tl_modos(rot text) returns text language sql as $$
 select coalesce(string_agg(distinct m, ','), '') from (
  select unnest(l.modes) m from extensions.pgrowlocks('identidade.concessao_equipe') l
  join identidade.concessao_equipe c on c.ctid = l.locked_row join tf_ator a on a.id = c.usuario_id and a.rotulo = rot) x $$;

-- Comando da tela: entrada atestada da tela + transporte assinado da carteira (mesmo recorte).
create function pg_temp.tl_comando(req uuid, limite int default 20, filtros jsonb default null,
  operacao text default 'api.tela_lista', limite_carteira int default null) returns jsonb language plpgsql as $$
declare e jsonb; c jsonb;
begin
 e := jsonb_build_object('limite', limite, 'request_id', req) || case when filtros is null then '{}'::jsonb else jsonb_build_object('filtros', filtros) end;
 c := jsonb_build_object('limite', coalesce(limite_carteira, limite), 'request_id', req) || case when filtros is null then '{}'::jsonb else jsonb_build_object('filtros', filtros) end;
 return pg_temp.tf_assinar(e, operacao) || jsonb_build_object('carteira', pg_temp.tf_assinar(c, 'api.listar_pacientes'));
end $$;
create function pg_temp.tl_ler(rot text, comando_fn text default null) returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; r jsonb; ev jsonb; cmd jsonb;
begin
 perform pg_temp.tf_claims(rot);
 if rot = 'T' then
  perform set_config('request.jwt.claims', jsonb_build_object('sub','7f000000-0000-4000-8000-0000000000aa','role','authenticated',
   'session_id','7f100000-0000-4000-8000-0000000000aa','amr',jsonb_build_array(jsonb_build_object('method','password')))::text, true);
 end if;
 select a.sid into sid from tf_ator a where a.rotulo = rot;
 cmd := case comando_fn
   when 'outra_operacao' then pg_temp.tl_comando(req, 20, null, 'api.listar_pacientes')
   when 'recorte_divergente' then pg_temp.tl_comando(req, 20, null, 'api.tela_lista', 10)
   when 'sem_atestado' then pg_temp.tl_comando(req) #- '{entrada,atestado}'
   when 'filtro_adm' then pg_temp.tl_comando(req, 20, '{"situacao":"ativo"}'::jsonb)
   else pg_temp.tl_comando(req) end;
 begin
  set local role authenticated;
  r := api.tela_lista(sid, req, cmd);
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao', sqlstate, 'mensagem', sqlerrm);
 end;
 select coalesce(jsonb_agg(jsonb_build_array(x.acao, x.resultado) order by x.acao, x.resultado), '[]') into ev
   from auditoria.evento x where x.request_id = req;
 return jsonb_build_object('r', r, 'ev', ev, 'req', req);
end $$;

-- Leituras separadas, como as rotas atuais, para a paridade.
create function pg_temp.tl_separado(rot text, ids jsonb) returns jsonb language plpgsql as $$
declare sid uuid; req uuid := gen_random_uuid(); r jsonb := '{}';
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo = rot;
 set local role authenticated;
 r := r || jsonb_build_object('pagina', api.listar_pacientes(pg_temp.tf_assinar(jsonb_build_object('limite', 20, 'request_id', req), 'api.listar_pacientes')));
 r := r || jsonb_build_object('resumo', api.consultar_resumo_carteira(sid, gen_random_uuid()));
 if jsonb_array_length(ids) > 0 then
  r := r || jsonb_build_object('enriquecimento', api.enriquecer_lista_casos(pg_temp.tf_assinar(
    jsonb_build_object('pacientes', ids, 'detalhar', true, 'request_id', gen_random_uuid()), 'api.enriquecer_lista_casos')));
  r := r || jsonb_build_object('etapas', api.etapas_caso(sid, gen_random_uuid(), 'lote', jsonb_build_object('paciente_ids', ids)));
 end if;
 r := r || jsonb_build_object('distribuicao', api.etapas_caso(sid, gen_random_uuid(), 'distribuicao', '{}'::jsonb));
 reset role;
 return r;
end $$;

do $$
declare r jsonb; s jsonb; rot text; ids jsonb; caso1 text := '7f300000-0000-4000-8000-000000000001';
begin
 -- (1) Interruptor vazio.
 r := pg_temp.tl_ler('A');
 if r#>>'{r,erro,codigo}' is distinct from 'indisponivel' then raise exception 'TL_INTERRUPTOR %', r; end if;
 update identidade.configuracao_sistema set valor = '["administrador","profissional"]' where chave = 'ffcm.telas.lista.perfis';

 -- (2) e (3) Perfis e paridade.
 foreach rot in array array['A','C','P','S'] loop
  r := pg_temp.tl_ler(rot);
  if r->'r' ? 'erro' or r->'r' ? 'excecao' or r#>>'{r,pagina,estado}' <> 'ok' or r#>>'{r,resumo,estado}' <> 'ok' then
   raise exception 'TL_POSITIVO_% %', rot, r; end if;
  if pg_temp.tl_modos(rot) ~ 'Update' then raise exception 'TL_TRAVOU_% %', rot, pg_temp.tl_modos(rot); end if;
  select coalesce(jsonb_agg(i->'paciente_id' order by n), '[]') into ids
    from jsonb_array_elements(r#>'{r,pagina,dados,itens}') with ordinality x(i, n);
  s := pg_temp.tl_separado(rot, ids);
  if r#>'{r,pagina,dados}' is distinct from s#>'{pagina,dados}' then raise exception 'TL_PARIDADE_PAGINA_% tela=% rota=%', rot, r#>'{r,pagina}', s->'pagina'; end if;
  if (r#>'{r,resumo,dados}') - 'request_id' is distinct from (s->'resumo') - 'request_id' then raise exception 'TL_PARIDADE_RESUMO_% tela=% rota=%', rot, r#>'{r,resumo}', s->'resumo'; end if;
  if jsonb_array_length(ids) > 0 then
   if r#>>'{r,enriquecimento,estado}' <> 'ok' or r#>'{r,enriquecimento,dados}' is distinct from s#>'{enriquecimento,dados}' then
    raise exception 'TL_PARIDADE_ENRIQUECIMENTO_% tela=% rota=%', rot, r#>'{r,enriquecimento}', s->'enriquecimento'; end if;
   if r#>>'{r,etapas,estado}' <> 'ok' or r#>'{r,etapas,dados}' is distinct from s->'etapas' then
    raise exception 'TL_PARIDADE_ETAPAS_% tela=% rota=%', rot, r#>'{r,etapas}', s->'etapas'; end if;
  elsif r#>>'{r,enriquecimento,estado}' <> 'indisponivel' then raise exception 'TL_SEM_CASOS_ENRIQUECEU_% %', rot, r; end if;
  if rot = 'A' then
   if r#>>'{r,distribuicao_etapas,estado}' <> 'ok' or r#>'{r,distribuicao_etapas,dados}' is distinct from s->'distribuicao' then
    raise exception 'TL_PARIDADE_DISTRIBUICAO tela=% rota=%', r#>'{r,distribuicao_etapas}', s->'distribuicao'; end if;
  elsif r#>>'{r,distribuicao_etapas,estado}' <> 'sem_permissao' then raise exception 'TL_DISTRIBUICAO_FORA_% %', rot, r; end if;
  -- Alcance.
  if rot in ('C','P') and (jsonb_array_length(ids) <> 1 or ids->>0 <> caso1) then raise exception 'TL_ALCANCE_% %', rot, ids; end if;
  if rot = 'S' and jsonb_array_length(ids) <> 0 then raise exception 'TL_SEM_VINCULO_VE %', ids; end if;
  if rot = 'A' and (position(caso1 in ids::text) = 0 or position('7f300000-0000-4000-8000-000000000002' in ids::text) = 0) then
   raise exception 'TL_ADMIN %', ids; end if;
  -- (4) Auditoria no mesmo request_id.
  if not (r->'ev') @> '[["api.listar_pacientes","permitido"],["api.consultar_resumo_carteira","permitido"]]'
    or (jsonb_array_length(ids) > 0 and not (r->'ev') @> '[["api.enriquecer_lista_casos","permitido"],["api.etapas.lote","permitido"]]')
    or (rot = 'A' and not (r->'ev') @> '[["api.etapas.distribuicao","permitido"]]')
    or (r->'ev') @> '[["api.tela_lista"]]' then
   raise exception 'TL_EVENTOS_% %', rot, r->'ev'; end if;
 end loop;
 raise notice 'TL_PERFIS_E_PARIDADE_OK';

 -- Sessão técnica: página sim, código não, etapa por caso não (não pede o lote); o enriquecimento
 -- tem o mesmo evento da rota separada.
 r := pg_temp.tl_ler('T');
 if r#>>'{r,pagina,estado}' is distinct from 'ok' or r#>>'{r,etapas,estado}' is distinct from 'indisponivel'
   or exists (select 1 from jsonb_array_elements(r#>'{r,enriquecimento,dados}') d where d->>'codigo' is not null)
   or (r->'ev') @> '[["api.etapas.lote"]]' or not (r->'ev') @> '[["api.enriquecer_lista_casos","permitido"]]' then
  raise exception 'TL_SESSAO_TECNICA %', r; end if;
 raise notice 'TL_SESSAO_TECNICA_OK';

 -- Financeiro e Família.
 foreach rot in array array['F','M'] loop
  r := pg_temp.tl_ler(rot);
  if coalesce(r#>>'{r,erro,codigo}', '') not in ('sem_permissao','nao_autenticado') or r->'r' ? 'pagina' then
   raise exception 'TL_FORA_DA_EQUIPE_% %', rot, r; end if;
  if (r->'ev') @> '[["api.listar_pacientes"]]' then raise exception 'TL_FORA_DA_EQUIPE_LEU_% %', rot, r->'ev'; end if;
 end loop;

 -- (5) Atestado e recorte.
 foreach rot in array array['outra_operacao','recorte_divergente','sem_atestado'] loop
  r := pg_temp.tl_ler('A', rot);
  if r#>>'{r,erro,codigo}' is distinct from 'sem_permissao' or not (r->'ev') @> '[["api.tela_lista","negado"]]'
    or (r->'ev') @> '[["api.listar_pacientes"]]' then raise exception 'TL_ATESTADO_% %', rot, r; end if;
 end loop;
 -- Sessão revogada; vínculo revogado entre dois pedidos.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-00000000000c';
 r := pg_temp.tl_ler('C');
 if r#>>'{r,erro,codigo}' is distinct from 'nao_autenticado' then raise exception 'TL_SESSAO_REVOGADA %', r; end if;
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
   where session_id='7f100000-0000-4000-8000-00000000000c';
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where usuario_id='7f000000-0000-4000-8000-00000000000b' and revogada_em is null;
 r := pg_temp.tl_ler('P');
 if r#>>'{r,pagina,estado}' <> 'ok' or position(caso1 in (r#>'{r,pagina}')::text) > 0 then raise exception 'TL_VINCULO_REVOGADO %', r; end if;
 raise notice 'TL_NEGATIVOS_OK';

 -- Contraprova da detecção de trava.
 perform pg_temp.tf_claims('A');
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
 if pg_temp.tl_modos('A') !~ 'Update' then raise exception 'TL_CONTRAPROVA'; end if;
end $$;

-- Uma admissão por pedido (tela-lista-uma-admissao): a tela grava UM evento de sessão
-- (`consultar_sessao_pedido`) e os eventos de negócio das leituras pelos miolos únicos; o
-- interruptor de Etapas desligado deixa etapas e distribuição indisponíveis; falha num miolo vira
-- `erro` só no bloco, sem recusar o pedido nem cair noutra leitura.
do $$
declare r jsonb; caso text;
begin
 r := pg_temp.tl_ler('A');
 if (select count(*) from jsonb_array_elements(r->'ev') e where e->>0 = 'consultar_sessao_pedido') <> 1
   or not (r->'ev') @> '[["api.etapas.lote","permitido"],["api.etapas.distribuicao","permitido"],["api.consultar_resumo_carteira","permitido"]]' then
  raise exception 'TL_UMA_ADMISSAO %', r->'ev'; end if;
 if (select count(*) from auditoria.etapas_recorte_leitura c join auditoria.evento e on e.id = c.evento_id
     where e.request_id = (r->>'req')::uuid) <> 2 then raise exception 'TL_RECORTE_ETAPAS %', r->>'req'; end if;
 update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.etapas_caso.ativo';
 r := pg_temp.tl_ler('A');
 if r#>>'{r,etapas,estado}' is distinct from 'indisponivel' or r#>>'{r,distribuicao_etapas,estado}' is distinct from 'indisponivel'
   or (r->'ev') @> '[["api.etapas.lote"]]' then raise exception 'TL_ETAPAS_DESLIGADA %', r; end if;
 update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.etapas_caso.ativo';
 foreach caso in array array['resumo','etapas'] loop
  begin
   if caso = 'resumo' then
    alter function identidade.resumo_carteira_dados(uuid, text, uuid) rename to resumo_carteira_dados_real;
    create function identidade.resumo_carteira_dados(a uuid, b text, c uuid) returns jsonb language plpgsql
      as $q$ begin raise exception 'falha simulada'; end $q$;
    grant execute on function identidade.resumo_carteira_dados(uuid, text, uuid) to ffcmapp_tela_lista_owner;
   else
    alter function identidade.etapas_leitura_carteira(uuid, text, text, uuid[], uuid) rename to etapas_leitura_carteira_real;
    create function identidade.etapas_leitura_carteira(a uuid, b text, c text, d uuid[], e uuid) returns jsonb language plpgsql
      as $q$ begin raise exception 'falha simulada'; end $q$;
    grant execute on function identidade.etapas_leitura_carteira(uuid, text, text, uuid[], uuid) to ffcmapp_tela_lista_owner;
   end if;
   r := pg_temp.tl_ler('A');
   raise exception using errcode = 'P0099', message = 'desfaz';
  exception when sqlstate 'P0099' then null;
  end;
  if r->'r' ? 'erro' or r#>>'{r,pagina,estado}' is distinct from 'ok'
    or (caso = 'resumo' and r#>>'{r,resumo,estado}' is distinct from 'erro')
    or (caso = 'etapas' and (r#>>'{r,etapas,estado}' is distinct from 'erro' or r#>>'{r,distribuicao_etapas,estado}' is distinct from 'erro')) then
   raise exception 'TL_FALHA_MIOLO_% %', caso, r; end if;
 end loop;
 -- Profissional com filtro da Administradora (revisão do #308, sem dublê): recusa do pedido inteiro
 -- com `entrada_invalida` e evento `negado` da tela, sem leitura da carteira nem do resumo.
 r := pg_temp.tl_ler('P', 'filtro_adm');
 if r#>>'{r,erro,codigo}' is distinct from 'entrada_invalida' or r->'r' ? 'pagina'
   or not (r->'ev') @> '[["api.tela_lista","negado"]]'
   or (r->'ev') @> '[["api.listar_pacientes"]]' or (r->'ev') @> '[["api.consultar_resumo_carteira"]]' then
  raise exception 'TL_FILTRO_ADM_PROFISSIONAL %', r; end if;
 -- A Administradora com o mesmo filtro lê normalmente.
 r := pg_temp.tl_ler('A', 'filtro_adm');
 if r#>>'{r,pagina,estado}' is distinct from 'ok' then raise exception 'TL_FILTRO_ADM_ADMINISTRADORA %', r; end if;
 raise notice 'TL_UMA_ADMISSAO_OK';
end $$;

-- Chamadas diretas aos miolos com ator diferente do JWT, perfil inválido ou distribuição por
-- Profissional são recusadas pelo próprio miolo.
do $$
declare caso text; recusou boolean;
begin
 perform pg_temp.tf_claims('A');
 foreach caso in array array['resumo_outro_ator','resumo_familia','etapas_outro_ator','etapas_dist_profissional','etapas_lote_repetido'] loop
  recusou := false;
  begin
   case caso
    when 'resumo_outro_ator' then perform identidade.resumo_carteira_dados('7f000000-0000-4000-8000-00000000000c', 'administrador', null);
    when 'resumo_familia' then perform identidade.resumo_carteira_dados('7f000000-0000-4000-8000-00000000000a', 'familia', null);
    when 'etapas_outro_ator' then perform identidade.etapas_leitura_carteira('7f000000-0000-4000-8000-00000000000c', 'administrador', 'distribuicao', null, null);
    when 'etapas_dist_profissional' then perform identidade.etapas_leitura_carteira('7f000000-0000-4000-8000-00000000000a', 'profissional', 'distribuicao', null, null);
    else perform identidade.etapas_leitura_carteira('7f000000-0000-4000-8000-00000000000a', 'administrador', 'lote',
      array['7f300000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001']::uuid[], null);
   end case;
  exception when insufficient_privilege then recusou := true;
  end;
  if not recusou then raise exception 'TL_MIOLO_ACEITOU_%', caso; end if;
 end loop;
 raise notice 'TL_MIOLOS_RECUSAM_OK';
end $$;

do $$
begin
 if has_function_privilege('authenticated', 'identidade.casos_enriquecidos(uuid,text,uuid[],boolean,text[])', 'execute')
   or has_function_privilege('anon', 'api.tela_lista(uuid,uuid,jsonb)', 'execute')
   or not has_function_privilege('authenticated', 'api.tela_lista(uuid,uuid,jsonb)', 'execute')
   or (select rolbypassrls from pg_roles where rolname = 'ffcmapp_tela_lista_owner') then
  raise exception 'TL_PRIVILEGIOS'; end if;
 -- Miolos da revisão #308: ninguém além dos owners executa; o owner da tela perdeu as RPCs antigas.
 if exists (select 1 from unnest(array['public','anon','authenticated','service_role']) papel,
     unnest(array['identidade.resumo_carteira_dados(uuid,text,uuid)',
       'identidade.etapas_leitura_carteira(uuid,text,text,uuid[],uuid)']) f
     where has_function_privilege(papel, f, 'execute'))
   or not has_function_privilege('ffcmapp_tela_lista_owner', 'identidade.resumo_carteira_dados(uuid,text,uuid)', 'execute')
   or not has_function_privilege('ffcmapp_tela_lista_owner', 'identidade.etapas_leitura_carteira(uuid,text,text,uuid[],uuid)', 'execute')
   or has_function_privilege('ffcmapp_tela_lista_owner', 'api.etapas_caso(uuid,uuid,text,jsonb)', 'execute')
   or has_function_privilege('ffcmapp_tela_lista_owner', 'api.consultar_resumo_carteira(uuid,uuid)', 'execute') then
  raise exception 'TL_PRIVILEGIOS_MIOLOS'; end if;
 raise notice 'TL_PRIVILEGIOS_OK';
end $$;

select 'tela_lista_producao: ok' as resultado;
rollback;
