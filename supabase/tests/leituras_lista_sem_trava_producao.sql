-- Leituras da lista sem trava de sessão (migration 20261214350000), sobre o esquema de produção.
-- Prova: (1) as leituras continuam respondendo por perfil como antes; (2) não seguram mais a
-- concessão com `FOR UPDATE` (pgrowlocks), com contraprova pela porta antiga;
-- (3) sessão encerrada, concessão revogada, usuário inativo e sessão Auth removida negam;
-- (4) cada leitura grava um evento `consultar_sessao_pedido` com a rota declarada; (5) a escrita
-- de Etapas continua com a porta com trava.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

-- Leitura como `authenticated`; devolve {r, ev, req}. `op`: resumo | vinculo | etapa | lote |
-- distribuicao | andamento | enriquecer.
create function pg_temp.ls_ler(rot text, op text, caso uuid default '7f300000-0000-4000-8000-000000000001')
returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; r jsonb; ev jsonb; e jsonb;
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo=rot;
 begin
  set local role authenticated;
  case op
   when 'resumo' then r := api.consultar_resumo_carteira(sid,req);
   when 'vinculo' then r := api.confirmar_vinculo_paciente(sid,req,caso);
   when 'etapa' then r := api.etapas_caso(sid,req,'consultar',jsonb_build_object('paciente_id',caso));
   when 'andamento' then r := api.etapas_caso(sid,req,'andamento',jsonb_build_object('paciente_id',caso));
   when 'lote' then r := api.etapas_caso(sid,req,'lote',jsonb_build_object('paciente_ids',jsonb_build_array(caso)));
   when 'distribuicao' then r := api.etapas_caso(sid,req,'distribuicao','{}'::jsonb);
   when 'enriquecer' then
    reset role;
    e := pg_temp.tf_assinar(jsonb_build_object('pacientes',jsonb_build_array(caso),'detalhar',true,'request_id',req),
      'api.enriquecer_lista_casos');
    set local role authenticated;
    r := api.enriquecer_lista_casos(jsonb_build_object('entrada',e->'entrada','entrada_canonica',e->>'entrada_canonica',
      'dados_canonicos',e->>'dados_canonicos'));
  end case;
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.rota) order by x.acao,x.resultado),'[]') into ev
  from auditoria.evento x where x.request_id=req;
 return jsonb_build_object('r',r,'ev',ev,'req',req);
end $$;

-- ok | negado | nao_autenticado | outro
create function pg_temp.ls_estado(r jsonb) returns text language sql as $$
 select case
  -- `confirmar_vinculo_paciente` nega sem corpo (null), com o evento `negado`.
  when r is null or jsonb_typeof(r) = 'null' then 'negado'
  when r ? 'excecao' then 'excecao:'||(r->>'excecao')
  when r#>>'{erro,codigo}' in ('sem_permissao') then 'negado'
  when r#>>'{erro,codigo}' = 'nao_autenticado' then 'nao_autenticado'
  when r ? 'erro' then 'erro:'||coalesce(r#>>'{erro,codigo}',r->>'erro')
  else 'ok' end $$;

-- Travas por linha com o modo (pgrowlocks), só nesta transação de prova. O que enfileirava as
-- leituras paralelas era o `FOR UPDATE` na concessão; `FOR KEY SHARE` (chave estrangeira da
-- fixture) e `FOR SHARE` não bloqueiam leitores entre si.
create extension if not exists pgrowlocks with schema extensions;
create function pg_temp.ls_modos(rot text) returns text language sql as $$
 select coalesce(string_agg(distinct m, ','), '') from (
  select unnest(l.modes) m from extensions.pgrowlocks('identidade.concessao_equipe') l
  join identidade.concessao_equipe c on c.ctid = l.locked_row join tf_ator a on a.id = c.usuario_id and a.rotulo = rot) x $$;
create function pg_temp.ls_sem_trava(rot text) returns boolean language sql as $$
 select pg_temp.ls_modos(rot) !~ 'Update' $$;

update identidade.configuracao_sistema set valor='true' where chave='ffcm.etapas_caso.ativo';

do $$
declare r jsonb; caso1 uuid := '7f300000-0000-4000-8000-000000000001'; caso2 uuid := '7f300000-0000-4000-8000-000000000002';
 op text; esperado text; rot text;
begin
 -- (1) Positivos e negativos por perfil, como antes da migration.
 foreach op in array array['resumo','vinculo','etapa','andamento','lote','distribuicao','enriquecer'] loop
  r := pg_temp.ls_ler('A',op);
  if pg_temp.ls_estado(r->'r') <> 'ok' then raise exception 'ADMIN_% %', op, r; end if;
  if not pg_temp.ls_sem_trava('A') then raise exception 'LEITURA_TRAVOU A em % (%)', op, pg_temp.ls_modos('A'); end if;
 end loop;
 foreach op in array array['resumo','vinculo','etapa','andamento','lote','enriquecer'] loop
  r := pg_temp.ls_ler('P',op);
  if pg_temp.ls_estado(r->'r') <> 'ok' then raise exception 'PROFISSIONAL_% %', op, r; end if;
 end loop;
 -- Profissional sem vínculo no caso: vínculo, Etapas e enriquecimento negam; distribuição é só da Administradora.
 foreach op in array array['vinculo','etapa','enriquecer'] loop
  r := pg_temp.ls_ler('S',op,caso1);
  if pg_temp.ls_estado(r->'r') not in ('negado','erro:sem_permissao') then raise exception 'SEM_VINCULO_% %', op, r; end if;
 end loop;
 -- O lote de Etapas filtra o que a pessoa não alcança: sem vínculo, nenhum item.
 r := pg_temp.ls_ler('S','lote',caso1);
 if r#>'{r,itens}' is distinct from '[]'::jsonb then raise exception 'SEM_VINCULO_LOTE %', r; end if;
 r := pg_temp.ls_ler('P','distribuicao');
 if pg_temp.ls_estado(r->'r') <> 'negado' then raise exception 'DISTRIBUICAO_PROFISSIONAL %', r; end if;
 -- Financeiro não lê a carteira nem Etapas.
 foreach op in array array['resumo','etapa'] loop
  r := pg_temp.ls_ler('F',op);
  if pg_temp.ls_estado(r->'r') not in ('negado','nao_autenticado') then raise exception 'FINANCEIRO_% %', op, r; end if;
 end loop;

 -- (2) Nenhuma leitura deixou `FOR UPDATE` na concessão das pessoas.
 foreach rot in array array['A','P','S'] loop
  if not pg_temp.ls_sem_trava(rot) then raise exception 'LEITURA_TRAVOU % (%)', rot, pg_temp.ls_modos(rot); end if;
 end loop;

 -- (4) Um evento de sessão por leitura, com a rota declarada, e o evento próprio da RPC.
 r := pg_temp.ls_ler('A','resumo');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/carteira/leitura"]]'
    or (r->'ev') @> '[["consultar_sessao_nativa"]]' or jsonb_array_length(r->'ev') <> 2 then
  raise exception 'EVENTOS_RESUMO %', r->'ev';
 end if;
 r := pg_temp.ls_ler('P','lote');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/etapas/lote"]]' then
  raise exception 'EVENTOS_LOTE %', r->'ev';
 end if;

 -- (3) Negativos de sessão: cada um nega no resumo (carteira) e em Etapas.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-00000000000b';
 if pg_temp.ls_estado((pg_temp.ls_ler('P','resumo'))->'r') <> 'nao_autenticado'
    or pg_temp.ls_estado((pg_temp.ls_ler('P','etapa'))->'r') <> 'nao_autenticado' then
  raise exception 'SESSAO_REVOGADA_LEU';
 end if;
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
   where session_id='7f100000-0000-4000-8000-00000000000b';
 update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
   revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
   where usuario_id='7f000000-0000-4000-8000-00000000000b';
 if pg_temp.ls_estado((pg_temp.ls_ler('P','resumo'))->'r') <> 'nao_autenticado'
    or pg_temp.ls_estado((pg_temp.ls_ler('P','lote'))->'r') <> 'nao_autenticado' then
  raise exception 'CONCESSAO_REVOGADA_LEU';
 end if;
 update identidade.concessao_equipe set estado='vinculada',revogada_em=null,revogada_por_usuario_id=null,
   motivo_revogacao_cifrado=null where usuario_id='7f000000-0000-4000-8000-00000000000b';
 update public.usuario set ativo=false where id='7f000000-0000-4000-8000-00000000000b';
 if pg_temp.ls_estado((pg_temp.ls_ler('P','vinculo'))->'r') not in ('nao_autenticado','negado')
    or pg_temp.ls_estado((pg_temp.ls_ler('P','andamento'))->'r') <> 'nao_autenticado' then
  raise exception 'USUARIO_INATIVO_LEU';
 end if;
 update public.usuario set ativo=true where id='7f000000-0000-4000-8000-00000000000b';
 delete from auth.sessions where id='7f100000-0000-4000-8000-00000000000b';
 if pg_temp.ls_estado((pg_temp.ls_ler('P','resumo'))->'r') <> 'nao_autenticado'
    or pg_temp.ls_estado((pg_temp.ls_ler('P','etapa'))->'r') <> 'nao_autenticado' then
  raise exception 'SESSAO_AUTH_REMOVIDA_LEU';
 end if;

 -- Sessão encerrada (encerrada_em, predicado distinto da revogação) nega.
 insert into auth.sessions(id,user_id) values('7f100000-0000-4000-8000-00000000000b','7f000000-0000-4000-8000-00000000000b')
  on conflict do nothing;
 update identidade.sessao set encerrada_em=clock_timestamp() where session_id='7f100000-0000-4000-8000-00000000000b';
 if pg_temp.ls_estado((pg_temp.ls_ler('P','resumo'))->'r') <> 'nao_autenticado'
    or pg_temp.ls_estado((pg_temp.ls_ler('P','lote'))->'r') <> 'nao_autenticado' then
  raise exception 'SESSAO_ENCERRADA_LEU';
 end if;
 update identidade.sessao set encerrada_em=null where session_id='7f100000-0000-4000-8000-00000000000b';
 if pg_temp.ls_estado((pg_temp.ls_ler('P','etapa'))->'r') <> 'ok' then raise exception 'SESSAO_RESTAURADA_NAO_LEU'; end if;

 -- Revogação efetiva do vínculo: o Profissional perde o caso na confirmação, em Etapas e no
 -- enriquecimento; o lote passa a vir vazio.
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env()
   where paciente_id=caso1 and usuario_id='7f000000-0000-4000-8000-00000000000b' and revogada_em is null;
 foreach op in array array['vinculo','etapa','enriquecer'] loop
  r := pg_temp.ls_ler('P',op);
  if pg_temp.ls_estado(r->'r') not in ('negado','erro:sem_permissao') then raise exception 'VINCULO_REVOGADO_% %', op, r; end if;
 end loop;
 if (pg_temp.ls_ler('P','lote'))#>'{r,itens}' is distinct from '[]'::jsonb then raise exception 'VINCULO_REVOGADO_LOTE'; end if;

 -- Família dedicada em Etapas (porta sem trava com sessão familiar): lê a etapa do caso com
 -- vínculo vigente e perde a leitura quando o vínculo é revogado.
 r := pg_temp.ls_ler('M','etapa');
 if pg_temp.ls_estado(r->'r') <> 'ok' then raise exception 'FAMILIA_ETAPA %', r; end if;
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/etapas/consultar"]]' then
  raise exception 'FAMILIA_EVENTO %', r->'ev';
 end if;
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env()
   where paciente_id=caso1 and usuario_id='7f000000-0000-4000-8000-0000000000e1' and revogada_em is null;
 r := pg_temp.ls_ler('M','etapa');
 if pg_temp.ls_estado(r->'r') = 'ok' then raise exception 'FAMILIA_VINCULO_REVOGADO_LEU %', r; end if;

 -- Contraprova da detecção: a porta antiga (que a escrita de Etapas continua usando) trava a
 -- concessão da Administradora nesta transação.
 perform pg_temp.tf_claims('A');
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
 if pg_temp.ls_sem_trava('A') then raise exception 'CONTRAPROVA_SEM_TRAVA_NAO_DETECTOU'; end if;
end $$;

-- (5) A escrita de Etapas continua na porta com trava (D3).
do $$
declare corpo text := pg_get_functiondef('api.etapas_caso(uuid,uuid,text,jsonb)'::regprocedure);
begin
 if corpo !~ 'if p_operacao = ''registrar'' then\s+contexto := api\.consultar_sessao_nativa'
    or corpo !~ 'api\.consultar_sessao_pedido_nativa\(p_request_id, ''GET /api/etapas/'' \|\| p_operacao, true\)' then
  raise exception 'ETAPAS_ESCRITA_SEM_TRAVA_OU_LEITURA_COM_TRAVA';
 end if;
 if pg_get_functiondef('identidade.perfil_leitura_carteira(uuid,uuid)'::regprocedure) ~ 'consultar_sessao_nativa\(' then
  raise exception 'CARTEIRA_AINDA_NA_PORTA_ANTIGA';
 end if;
end $$;

select 'leituras_lista_sem_trava_producao: ok' as resultado;
rollback;
