-- Meus casos sem trava de sessão (migration 20261214500000), sobre o esquema de produção. Mesma
-- bateria dos PRs anteriores da fatia sistêmica: perfis e alcance, sem `FOR UPDATE` na concessão
-- (pgrowlocks) com contraprova, negativos de sessão e de vínculo e eventos por pedido.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

create extension if not exists pgrowlocks with schema extensions;
create function pg_temp.mc_modos(rot text) returns text language sql as $$
 select coalesce(string_agg(distinct m, ','), '') from (
  select unnest(l.modes) m from extensions.pgrowlocks('identidade.concessao_equipe') l
  join identidade.concessao_equipe c on c.ctid = l.locked_row join tf_ator a on a.id = c.usuario_id and a.rotulo = rot) x $$;

create function pg_temp.mc_ler(rot text, caso uuid default null) returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; r jsonb; ev jsonb; t jsonb;
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo=rot;
 t := pg_temp.tf_assinar(jsonb_build_object('request_id',req)
   || case when caso is null then '{}'::jsonb else jsonb_build_object('paciente_id',caso) end, 'api.meus_casos');
 begin
  set local role authenticated;
  r := api.meus_casos(sid,req,t);
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.rota) order by x.acao,x.resultado),'[]') into ev
  from auditoria.evento x where x.request_id=req;
 return jsonb_build_object('r',r,'ev',ev,'req',req);
end $$;

create function pg_temp.mc_estado(r jsonb) returns text language sql as $$
 select case
  when r is null or jsonb_typeof(r) = 'null' then 'negado'
  when r ? 'excecao' then 'excecao:'||(r->>'excecao')
  when coalesce(r#>>'{erro,codigo}', r->>'erro') = 'sem_permissao' then 'negado'
  when coalesce(r#>>'{erro,codigo}', r->>'erro') = 'nao_autenticado' then 'nao_autenticado'
  when r ? 'erro' then 'erro:'||coalesce(r#>>'{erro,codigo}',r->>'erro')
  else 'ok' end $$;

do $$
declare r jsonb; rot text; caso1 text := '7f300000-0000-4000-8000-000000000001';
begin
 -- (1) Positivos e alcance: CM e Profissional com vínculo veem o caso 1; sem vínculo não vê.
 foreach rot in array array['A','C','P','S'] loop
  r := pg_temp.mc_ler(rot);
  if pg_temp.mc_estado(r->'r') <> 'ok' then raise exception 'MEUS_CASOS_% %', rot, r; end if;
  if pg_temp.mc_modos(rot) ~ 'Update' then raise exception 'LEITURA_TRAVOU % (%)', rot, pg_temp.mc_modos(rot); end if;
 end loop;
 if position(caso1 in ((pg_temp.mc_ler('C'))->'r')::text) = 0 then raise exception 'CM_SEM_O_CASO'; end if;
 if position(caso1 in ((pg_temp.mc_ler('P'))->'r')::text) = 0 then raise exception 'PROFISSIONAL_SEM_O_CASO'; end if;
 if position(caso1 in ((pg_temp.mc_ler('S'))->'r')::text) > 0 then raise exception 'SEM_VINCULO_VE_O_CASO'; end if;
 -- Financeiro e Família recusados.
 foreach rot in array array['F','M'] loop
  r := pg_temp.mc_ler(rot);
  if pg_temp.mc_estado(r->'r') not in ('negado','nao_autenticado') then raise exception 'FORA_DA_EQUIPE_% %', rot, r; end if;
 end loop;

 -- (4) Evento D2 com a rota e evento da operação, por pedido, sem a porta antiga.
 r := pg_temp.mc_ler('C');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/meus-casos"]]'
    or not (r->'ev') @> '[["api.meus_casos","permitido"]]'
    or (r->'ev') @> '[["consultar_sessao_nativa"]]' then raise exception 'EVENTOS %', r->'ev'; end if;

 -- (3) Negativos de sessão e de vínculo.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-00000000000c';
 if pg_temp.mc_estado((pg_temp.mc_ler('C'))->'r') <> 'nao_autenticado' then raise exception 'SESSAO_REVOGADA_LEU'; end if;
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
   where session_id='7f100000-0000-4000-8000-00000000000c';
 update identidade.sessao set encerrada_em=clock_timestamp() where session_id='7f100000-0000-4000-8000-00000000000c';
 if pg_temp.mc_estado((pg_temp.mc_ler('C'))->'r') <> 'nao_autenticado' then raise exception 'SESSAO_ENCERRADA_LEU'; end if;
 update identidade.sessao set encerrada_em=null where session_id='7f100000-0000-4000-8000-00000000000c';
 update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
   revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
   where usuario_id='7f000000-0000-4000-8000-00000000000c';
 if pg_temp.mc_estado((pg_temp.mc_ler('C'))->'r') <> 'nao_autenticado' then raise exception 'CONCESSAO_REVOGADA_LEU'; end if;
 update identidade.concessao_equipe set estado='vinculada',revogada_em=null,revogada_por_usuario_id=null,
   motivo_revogacao_cifrado=null where usuario_id='7f000000-0000-4000-8000-00000000000c';
 update public.usuario set ativo=false where id='7f000000-0000-4000-8000-00000000000c';
 if pg_temp.mc_estado((pg_temp.mc_ler('C'))->'r') <> 'nao_autenticado' then raise exception 'USUARIO_INATIVO_LEU'; end if;
 update public.usuario set ativo=true where id='7f000000-0000-4000-8000-00000000000c';
 -- Vínculo efetivamente revogado: o caso some de Meus casos do CM.
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env()
   where paciente_id=caso1::uuid and usuario_id='7f000000-0000-4000-8000-00000000000c' and revogada_em is null;
 r := pg_temp.mc_ler('C');
 if pg_temp.mc_estado(r->'r') <> 'ok' or position(caso1 in (r->'r')::text) > 0 then raise exception 'VINCULO_REVOGADO_AINDA_VE %', r; end if;
 delete from auth.sessions where id='7f100000-0000-4000-8000-00000000000c';
 if pg_temp.mc_estado((pg_temp.mc_ler('C'))->'r') <> 'nao_autenticado' then raise exception 'SESSAO_AUTH_REMOVIDA_LEU'; end if;

 -- Contraprova da detecção.
 perform pg_temp.tf_claims('A');
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
 if pg_temp.mc_modos('A') !~ 'Update' then raise exception 'CONTRAPROVA_SEM_TRAVA_NAO_DETECTOU'; end if;
end $$;

do $$
begin
 if pg_get_functiondef('operacao.meus_casos(uuid,uuid,jsonb)'::regprocedure) ~ 'consultar_sessao_nativa\(' then
  raise exception 'MEUS_CASOS_AINDA_NA_PORTA_ANTIGA';
 end if;
end $$;

select 'leituras_meus_casos_sem_trava_producao: ok' as resultado;
rollback;
