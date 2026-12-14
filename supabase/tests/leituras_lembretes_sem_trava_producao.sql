-- Leituras dos lembretes da lista sem trava de sessão (migration 20261214450000), sobre o esquema
-- de produção. Mesma bateria de #284/#285: positivos e negativos por perfil, sem `FOR UPDATE` na
-- concessão (pgrowlocks) com contraprova, negativos de sessão e de vínculo, eventos por pedido e
-- escritas (gerar/revisar/publicar, ajustar/registrar) ainda na porta com trava.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql
update identidade.configuracao_sistema set valor='true' where chave in ('ffcm.relatorio_mensal.ativo','ffcm.plano.ativo');

-- Relatórios do caso 1: um publicado (mês passado, rascunho → revisado → publicado) e um só em
-- rascunho (dois meses antes). A família só pode receber o publicado.
set local session_replication_role = replica;
insert into cadastro.relatorio_mensal_familia(id,paciente_id,competencia) values
 ('7f810000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001',
  (date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo') - interval '1 month')::date),
 ('7f810000-0000-4000-8000-000000000002','7f300000-0000-4000-8000-000000000001',
  (date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo') - interval '2 months')::date);
insert into cadastro.relatorio_mensal_familia_versao(id,relatorio_id,versao,estado,origem,conteudo_cifrado,conteudo_versao,versao_prompt,itens,autor_usuario_id,auditoria_id)
 select gen_random_uuid(),r,v,e,o,case when e='publicado' then null else pg_temp.tf_env() end,case when e='publicado' then 2 end,
  case when e='rascunho' then 'v1' end,case when e='rascunho' then 1 end,'7f000000-0000-4000-8000-00000000000c',gen_random_uuid()
 from (values ('7f810000-0000-4000-8000-000000000001'::uuid,1,'rascunho','compilacao'),
  ('7f810000-0000-4000-8000-000000000001'::uuid,2,'revisado','case_manager'),
  ('7f810000-0000-4000-8000-000000000001'::uuid,3,'publicado','case_manager'),
  ('7f810000-0000-4000-8000-000000000002'::uuid,1,'rascunho','compilacao')) x(r,v,e,o);
set local session_replication_role = origin;

create extension if not exists pgrowlocks with schema extensions;
create function pg_temp.lb_modos(rot text) returns text language sql as $$
 select coalesce(string_agg(distinct m, ','), '') from (
  select unnest(l.modes) m from extensions.pgrowlocks('identidade.concessao_equipe') l
  join identidade.concessao_equipe c on c.ctid = l.locked_row join tf_ator a on a.id = c.usuario_id and a.rotulo = rot) x $$;

-- rel_listar | rel_lembretes | rev_consultar | rev_lembretes
create function pg_temp.lb_ler(rot text, op text, caso uuid default '7f300000-0000-4000-8000-000000000001')
returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; r jsonb; ev jsonb;
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo=rot;
 begin
  set local role authenticated;
  r := case op
   when 'rel_listar' then api.relatorio_mensal_familia(sid,req,'listar',jsonb_build_object('paciente_id',caso))
   when 'rel_lembretes' then api.relatorio_mensal_familia(sid,req,'lembretes','{}'::jsonb)
   when 'rel_familia' then api.relatorio_mensal_familia(sid,req,'familia',jsonb_build_object('paciente_id',caso))
   when 'rel_pacote' then api.relatorio_mensal_familia(sid,req,'pacote',jsonb_build_object('paciente_id',caso,
     'competencia',date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date))
   when 'rev_consultar' then api.revisao_plano(sid,req,'consultar',jsonb_build_object('paciente_id',caso))
   when 'rev_lembretes' then api.revisao_plano(sid,req,'lembretes','{}'::jsonb) end;
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.rota) order by x.acao,x.resultado),'[]') into ev
  from auditoria.evento x where x.request_id=req;
 return jsonb_build_object('r',r,'ev',ev,'req',req);
end $$;

create function pg_temp.lb_estado(r jsonb) returns text language sql as $$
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
 -- (1) Positivos por perfil, sem deixar `FOR UPDATE` na concessão.
 foreach op in array array['rel_listar','rel_lembretes','rev_consultar','rev_lembretes'] loop
  r := pg_temp.lb_ler('A',op);
  if pg_temp.lb_estado(r->'r') <> 'ok' then raise exception 'ADMIN_% %', op, r; end if;
  if pg_temp.lb_modos('A') ~ 'Update' then raise exception 'LEITURA_TRAVOU A em % (%)', op, pg_temp.lb_modos('A'); end if;
 end loop;
 -- CM responsável lê os relatórios do caso; Profissional com vínculo lê a revisão do plano.
 foreach op in array array['rel_listar','rel_lembretes','rev_consultar','rev_lembretes'] loop
  r := pg_temp.lb_ler('C',op);
  if pg_temp.lb_estado(r->'r') <> 'ok' then raise exception 'CM_% %', op, r; end if;
 end loop;
 foreach op in array array['rev_lembretes','rel_lembretes'] loop
  r := pg_temp.lb_ler('P',op);
  if pg_temp.lb_estado(r->'r') <> 'ok' then raise exception 'PROFISSIONAL_% %', op, r; end if;
 end loop;
 -- Negativos de alcance: Profissional que não é o CM não lista relatórios; sem vínculo não
 -- consulta a revisão nem os relatórios; Financeiro e Família recusados na equipe.
 -- Relatórios e revisão do caso são da Administradora e do CM: o Profissional que não é o CM é negado.
 foreach op in array array['rel_listar','rev_consultar'] loop
  r := pg_temp.lb_ler('P',op);
  if pg_temp.lb_estado(r->'r') <> 'negado' then raise exception 'NAO_CM_% %', op, r; end if;
 end loop;
 foreach op in array array['rel_listar','rev_consultar'] loop
  r := pg_temp.lb_ler('S',op);
  if pg_temp.lb_estado(r->'r') <> 'negado' then raise exception 'SEM_VINCULO_% %', op, r; end if;
 end loop;
 foreach rot in array array['F','M'] loop
  foreach op in array array['rel_lembretes','rev_lembretes'] loop
   r := pg_temp.lb_ler(rot,op);
   if pg_temp.lb_estado(r->'r') not in ('negado','nao_autenticado') then raise exception 'FORA_DA_EQUIPE_%_% %', rot, op, r; end if;
  end loop;
 end loop;

 -- (2) Nenhuma leitura deixou `FOR UPDATE` na concessão.
 foreach rot in array array['A','C','P','S'] loop
  if pg_temp.lb_modos(rot) ~ 'Update' then raise exception 'LEITURA_TRAVOU % (%)', rot, pg_temp.lb_modos(rot); end if;
 end loop;

 -- (4) Eventos por pedido: D2 com a rota e evento da operação, sem a porta antiga.
 foreach op in array array['rel_lembretes','rev_lembretes','rev_consultar'] loop
  r := pg_temp.lb_ler('A',op);
  if not (r->'ev') @> jsonb_build_array(jsonb_build_array('consultar_sessao_pedido','permitido',case op
       when 'rel_lembretes' then 'GET /api/relatorios-mensais/lembretes'
       when 'rev_lembretes' then 'GET /api/revisoes-plano/lembretes'
       else 'GET /api/revisoes-plano/~' end))
     or (r->'ev') @> '[["consultar_sessao_nativa"]]' then
   raise exception 'EVENTOS_% %', op, r->'ev';
  end if;
 end loop;

 -- Família vinculada lê só o relatório publicado do próprio caso; outro caso é recusado.
 r := pg_temp.lb_ler('M','rel_familia');
 if pg_temp.lb_estado(r->'r') <> 'ok' or jsonb_typeof(r->'r') <> 'array' or jsonb_array_length(r->'r') <> 1
    or r#>>'{r,0,relatorio_id}' <> '7f810000-0000-4000-8000-000000000001'
    or position('7f810000-0000-4000-8000-000000000002' in (r->'r')::text) > 0 then
  raise exception 'FAMILIA_PUBLICADO %', r;
 end if;
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/relatorios-mensais/~/familia"]]'
    or not (r->'ev') @> '[["api.relatorio_mensal.familia","permitido"]]' then
  raise exception 'EVENTOS_FAMILIA %', r->'ev';
 end if;
 r := pg_temp.lb_ler('M','rel_familia','7f300000-0000-4000-8000-000000000002');
 if pg_temp.lb_estado(r->'r') <> 'negado' then raise exception 'FAMILIA_OUTRO_CASO %', r; end if;
 -- Pacote só para quem gere o caso: CM vigente e vinculado e, desde 14/12/2026 (dono), a
 -- Administradora mesmo sem vínculo. Profissional não CM, sem vínculo e Família recusados.
 r := pg_temp.lb_ler('C','rel_pacote');
 if pg_temp.lb_estado(r->'r') <> 'ok' then raise exception 'CM_PACOTE %', r; end if;
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","POST /api/relatorios-mensais/~"]]'
    or not (r->'ev') @> '[["api.relatorio_mensal.pacote","permitido"]]' then
  raise exception 'EVENTOS_PACOTE %', r->'ev';
 end if;
 r := pg_temp.lb_ler('A','rel_pacote');
 if pg_temp.lb_estado(r->'r') <> 'ok' then raise exception 'ADMIN_PACOTE %', r; end if;
 foreach rot in array array['P','S','M'] loop
  r := pg_temp.lb_ler(rot,'rel_pacote');
  if pg_temp.lb_estado(r->'r') not in ('negado','nao_autenticado') then raise exception 'PACOTE_FORA_DA_REGRA_% %', rot, r; end if;
 end loop;
 -- Dupla de eventos por pedido nas demais leituras permitidas.
 foreach op in array array['rel_listar','rel_lembretes','rev_consultar','rev_lembretes'] loop
  r := pg_temp.lb_ler('C',op);
  if not (r->'ev') @> jsonb_build_array(jsonb_build_array(case op
       when 'rel_listar' then 'api.relatorio_mensal.listar' when 'rel_lembretes' then 'api.relatorio_mensal.lembretes'
       when 'rev_consultar' then 'api.revisao_plano.consultar' else 'api.revisao_plano.lembretes' end, 'permitido'))
     or jsonb_array_length(r->'ev') <> 2 then
   raise exception 'DUPLA_DE_EVENTOS_% %', op, r->'ev';
  end if;
 end loop;
 -- Rotas de listar e de consultar pelo contrato HTTP.
 r := pg_temp.lb_ler('A','rel_listar');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/relatorios-mensais/~"]]' then
  raise exception 'ROTA_LISTAR %', r->'ev';
 end if;

 -- (3) Negativos de sessão e de vínculo.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-00000000000c';
 if pg_temp.lb_estado((pg_temp.lb_ler('C','rel_lembretes'))->'r') <> 'nao_autenticado'
    or pg_temp.lb_estado((pg_temp.lb_ler('C','rev_lembretes'))->'r') <> 'nao_autenticado' then
  raise exception 'SESSAO_REVOGADA_LEU';
 end if;
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
   where session_id='7f100000-0000-4000-8000-00000000000c';
 update identidade.sessao set encerrada_em=clock_timestamp() where session_id='7f100000-0000-4000-8000-00000000000c';
 if pg_temp.lb_estado((pg_temp.lb_ler('C','rel_listar'))->'r') <> 'nao_autenticado'
    or pg_temp.lb_estado((pg_temp.lb_ler('C','rev_consultar'))->'r') <> 'nao_autenticado' then
  raise exception 'SESSAO_ENCERRADA_LEU';
 end if;
 update identidade.sessao set encerrada_em=null where session_id='7f100000-0000-4000-8000-00000000000c';
 update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
   revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
   where usuario_id='7f000000-0000-4000-8000-00000000000c';
 if pg_temp.lb_estado((pg_temp.lb_ler('C','rel_lembretes'))->'r') <> 'nao_autenticado' then raise exception 'CONCESSAO_REVOGADA_LEU'; end if;
 update identidade.concessao_equipe set estado='vinculada',revogada_em=null,revogada_por_usuario_id=null,
   motivo_revogacao_cifrado=null where usuario_id='7f000000-0000-4000-8000-00000000000c';
 update public.usuario set ativo=false where id='7f000000-0000-4000-8000-00000000000c';
 if pg_temp.lb_estado((pg_temp.lb_ler('C','rev_lembretes'))->'r') <> 'nao_autenticado' then raise exception 'USUARIO_INATIVO_LEU'; end if;
 update public.usuario set ativo=true where id='7f000000-0000-4000-8000-00000000000c';
 if pg_temp.lb_estado((pg_temp.lb_ler('C','rel_listar'))->'r') <> 'ok' then raise exception 'CM_RESTAURADO_NAO_LEU'; end if;
 -- Vínculo efetivamente revogado: o CM perde a lista de relatórios e a consulta da revisão do caso.
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env()
   where paciente_id=caso1 and usuario_id='7f000000-0000-4000-8000-00000000000c' and revogada_em is null;
 foreach op in array array['rel_listar','rev_consultar','rel_pacote'] loop
  if pg_temp.lb_estado((pg_temp.lb_ler('C',op))->'r') <> 'negado' then raise exception 'VINCULO_REVOGADO_LEU %', op; end if;
 end loop;
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env()
   where paciente_id=caso1 and usuario_id='7f000000-0000-4000-8000-0000000000e1' and revogada_em is null;
 -- Sem nenhum vínculo vigente, a sessão familiar dedicada (D2) deixa de valer: a recusa vem na
 -- admissão (`nao_autenticado`), antes da regra do caso (`sem_permissao`). Os dois recusam.
 r := pg_temp.lb_ler('M','rel_familia');
 if pg_temp.lb_estado(r->'r') not in ('negado','nao_autenticado')
    or jsonb_typeof(r->'r') = 'array' then raise exception 'FAMILIA_VINCULO_REVOGADO_LEU %', r; end if;
 delete from auth.sessions where id='7f100000-0000-4000-8000-00000000000c';
 if pg_temp.lb_estado((pg_temp.lb_ler('C','rel_lembretes'))->'r') <> 'nao_autenticado' then raise exception 'SESSAO_AUTH_REMOVIDA_LEU'; end if;

 -- Contraprova da detecção.
 perform pg_temp.tf_claims('A');
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
 if pg_temp.lb_modos('A') !~ 'Update' then raise exception 'CONTRAPROVA_SEM_TRAVA_NAO_DETECTOU'; end if;
end $$;

-- (5) Escritas seguem na porta com trava.
do $$
begin
 if pg_get_functiondef('api.relatorio_mensal_familia(uuid,uuid,text,jsonb)'::regprocedure)
    !~ 'if gravar then\s+sessao := coalesce\(api\.consultar_sessao_nativa\(p_request_id\), api\.consultar_sessao_familiar_nativa'
  or pg_get_functiondef('api.revisao_plano(uuid,uuid,text,jsonb)'::regprocedure)
    !~ 'if gravar then\s+sessao := api\.consultar_sessao_nativa\(p_request_id\);' then
  raise exception 'ESCRITA_SEM_TRAVA';
 end if;
end $$;

select 'leituras_lembretes_sem_trava_producao: ok' as resultado;
rollback;
