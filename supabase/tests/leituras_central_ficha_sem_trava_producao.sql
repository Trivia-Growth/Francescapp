-- Leituras da Central e da Ficha sem trava de sessão (migration 20261214400000), sobre o esquema
-- de produção. Mesma bateria de `leituras_lista_sem_trava_producao.sql` (#284): positivos e
-- negativos por perfil, sem `FOR UPDATE` na concessão (pgrowlocks) com contraprova, negativos de
-- sessão, evento com rota e escrita (complexidade `classificar`) ainda na porta com trava.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

create extension if not exists pgrowlocks with schema extensions;
create function pg_temp.cf_modos(rot text) returns text language sql as $$
 select coalesce(string_agg(distinct m, ','), '') from (
  select unnest(l.modes) m from extensions.pgrowlocks('identidade.concessao_equipe') l
  join identidade.concessao_equipe c on c.ctid = l.locked_row join tf_ator a on a.id = c.usuario_id and a.rotulo = rot) x $$;

-- Leitura como `authenticated`: atencao | indicadores | complexidade | retrato | relatos.
create function pg_temp.cf_ler(rot text, op text, caso uuid default '7f300000-0000-4000-8000-000000000001')
returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; r jsonb; ev jsonb; t jsonb;
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo=rot;
 if op in ('retrato','relatos') then
  r := (pg_temp.tf_bloco(rot, op, caso))->'r';
  select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.rota) order by x.acao,x.resultado),'[]') into ev
   from auditoria.evento x where x.ator_usuario_id=(select id from tf_ator where rotulo=rot)
    and x.instante >= statement_timestamp() and x.acao in ('consultar_sessao_pedido','consultar_sessao_nativa');
  return jsonb_build_object('r',r,'ev',ev);
 end if;
 t := pg_temp.tf_assinar(case op
   when 'atencao' then jsonb_build_object('request_id',req,'limite',10)
   when 'indicadores' then jsonb_build_object('request_id',req)
   else jsonb_build_object('request_id',req,'paciente_id',caso) end,
  case op when 'atencao' then 'api.operacao_atencao' when 'indicadores' then 'api.operacao_indicadores'
   else 'api.complexidade_caso.consultar' end);
 begin
  set local role authenticated;
  r := case op when 'atencao' then api.operacao_atencao(sid,req,t)
   when 'indicadores' then api.operacao_indicadores(sid,req,t)
   else api.complexidade_caso(sid,req,'consultar',t) end;
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.rota) order by x.acao,x.resultado),'[]') into ev
  from auditoria.evento x where x.request_id=req;
 return jsonb_build_object('r',r,'ev',ev,'req',req);
end $$;

create function pg_temp.cf_estado(r jsonb) returns text language sql as $$
 select case
  when r is null or jsonb_typeof(r) = 'null' then 'negado'
  when r ? 'excecao' then 'excecao:'||(r->>'excecao')
  when coalesce(r#>>'{erro,codigo}', r->>'erro') = 'sem_permissao' then 'negado'
  when coalesce(r#>>'{erro,codigo}', r->>'erro') = 'nao_autenticado' then 'nao_autenticado'
  when r ? 'erro' then 'erro:'||coalesce(r#>>'{erro,codigo}',r->>'erro')
  else 'ok' end $$;

do $$
declare r jsonb; op text; rot text; caso1 uuid := '7f300000-0000-4000-8000-000000000001';
begin
 -- (1) Positivos e negativos por perfil.
 foreach op in array array['atencao','indicadores','complexidade','retrato','relatos'] loop
  r := pg_temp.cf_ler('A',op);
  if pg_temp.cf_estado(r->'r') <> 'ok' then raise exception 'ADMIN_% %', op, r; end if;
  if pg_temp.cf_modos('A') ~ 'Update' then raise exception 'LEITURA_TRAVOU A em % (%)', op, pg_temp.cf_modos('A'); end if;
 end loop;
 foreach op in array array['atencao','retrato','relatos'] loop
  r := pg_temp.cf_ler('P',op);
  if pg_temp.cf_estado(r->'r') <> 'ok' then raise exception 'PROFISSIONAL_% %', op, r; end if;
 end loop;
 -- Indicadores da operação são só da Administradora.
 r := pg_temp.cf_ler('P','indicadores');
 if pg_temp.cf_estado(r->'r') <> 'negado' then raise exception 'INDICADORES_PROFISSIONAL %', r; end if;
 foreach op in array array['retrato','relatos'] loop
  r := pg_temp.cf_ler('S',op,caso1);
  if pg_temp.cf_estado(r->'r') <> 'negado' then raise exception 'SEM_VINCULO_% %', op, r; end if;
 end loop;
 foreach op in array array['atencao','retrato'] loop
  r := pg_temp.cf_ler('F',op);
  if pg_temp.cf_estado(r->'r') not in ('negado','nao_autenticado') then raise exception 'FINANCEIRO_% %', op, r; end if;
 end loop;

 -- (2) Nenhuma leitura deixou `FOR UPDATE` na concessão.
 foreach rot in array array['A','P','S'] loop
  if pg_temp.cf_modos(rot) ~ 'Update' then raise exception 'LEITURA_TRAVOU % (%)', rot, pg_temp.cf_modos(rot); end if;
 end loop;

 -- (4) Evento de sessão com a rota declarada, sem a porta antiga.
 r := pg_temp.cf_ler('A','atencao');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/operacao/atencao"]]'
    or (r->'ev') @> '[["consultar_sessao_nativa"]]' then raise exception 'EVENTOS_ATENCAO %', r->'ev'; end if;
 r := pg_temp.cf_ler('A','indicadores');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/operacao/indicadores"]]' then
  raise exception 'EVENTOS_INDICADORES %', r->'ev';
 end if;

 -- (3) Negativos de sessão na Central e na Ficha.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-00000000000b';
 if pg_temp.cf_estado((pg_temp.cf_ler('P','atencao'))->'r') <> 'nao_autenticado'
    or pg_temp.cf_estado((pg_temp.cf_ler('P','retrato'))->'r') <> 'nao_autenticado' then
  raise exception 'SESSAO_REVOGADA_LEU';
 end if;
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
   where session_id='7f100000-0000-4000-8000-00000000000b';
 update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
   revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
   where usuario_id='7f000000-0000-4000-8000-00000000000b';
 if pg_temp.cf_estado((pg_temp.cf_ler('P','indicadores'))->'r') <> 'nao_autenticado'
    or pg_temp.cf_estado((pg_temp.cf_ler('P','relatos'))->'r') <> 'nao_autenticado' then
  raise exception 'CONCESSAO_REVOGADA_LEU';
 end if;
 update identidade.concessao_equipe set estado='vinculada',revogada_em=null,revogada_por_usuario_id=null,
   motivo_revogacao_cifrado=null where usuario_id='7f000000-0000-4000-8000-00000000000b';
 update public.usuario set ativo=false where id='7f000000-0000-4000-8000-00000000000b';
 if pg_temp.cf_estado((pg_temp.cf_ler('P','atencao'))->'r') <> 'nao_autenticado'
    or pg_temp.cf_estado((pg_temp.cf_ler('P','retrato'))->'r') <> 'nao_autenticado' then
  raise exception 'USUARIO_INATIVO_LEU';
 end if;
 update public.usuario set ativo=true where id='7f000000-0000-4000-8000-00000000000b';
 delete from auth.sessions where id='7f100000-0000-4000-8000-00000000000b';
 if pg_temp.cf_estado((pg_temp.cf_ler('P','indicadores'))->'r') <> 'nao_autenticado'
    or pg_temp.cf_estado((pg_temp.cf_ler('P','relatos'))->'r') <> 'nao_autenticado' then
  raise exception 'SESSAO_AUTH_REMOVIDA_LEU';
 end if;

 -- Contraprova da detecção: a porta antiga trava a concessão da Administradora.
 perform pg_temp.tf_claims('A');
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
 if pg_temp.cf_modos('A') !~ 'Update' then raise exception 'CONTRAPROVA_SEM_TRAVA_NAO_DETECTOU'; end if;
end $$;

-- (5) A escrita da complexidade e qualquer operação fora da lista seguem na porta com trava.
do $$
declare corpo text := pg_get_functiondef('operacao.central_admitir(uuid,uuid,jsonb,text,text[])'::regprocedure);
begin
 if corpo !~ 'if p_operacao in \(''api.operacao_atencao'', ''api.operacao_indicadores'', ''api.complexidade_caso.consultar''\) then'
    or corpo !~ 'else\s+sessao := api\.consultar_sessao_nativa\(p_request_id\);' then
  raise exception 'CENTRAL_ESCRITA_SEM_TRAVA';
 end if;
 if pg_get_functiondef('api.ficha_equipe_leitura(uuid,uuid,uuid,text,jsonb)'::regprocedure) ~ 'consultar_sessao_nativa\(' then
  raise exception 'FICHA_AINDA_NA_PORTA_ANTIGA';
 end if;
end $$;

select 'leituras_central_ficha_sem_trava_producao: ok' as resultado;
rollback;
