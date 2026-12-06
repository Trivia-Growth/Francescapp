-- Agenda e compromissos sem trava de sessão nas leituras (migration 20261214550000), sobre o esquema
-- de produção. Mesma bateria dos PRs anteriores da fatia sistêmica: perfis e alcance, sem `FOR UPDATE`
-- na concessão (pgrowlocks) com contraprova, negativos de sessão e de vínculo, eventos por pedido e
-- conteúdo com dados fictícios (audiência familiar e fila) e escritas (`criar`, `alterar`, `decidir`,
-- `pedir`) ainda na porta com trava, cada uma isolada.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),c,'true','booleano','Prova agenda sem trava','servidor'
from unnest(array['ffcm.agenda_caso.ativo','ffcm.portal_familia.ativo']) c
on conflict (chave) do update set valor='true';

-- Dados fictícios de compromissos e fila (revisão do #289): K1 publicável à família e K2 interno no
-- caso 1; K3 no caso 2. Pedido aberto da Família em K1 (fila do CM) e outro em K3 (só a Administradora).
set local session_replication_role = replica;
insert into cadastro.compromisso_caso(id,paciente_id,criado_por_usuario_id) values
 ('7f900000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001','7f000000-0000-4000-8000-00000000000c'),
 ('7f900000-0000-4000-8000-000000000002','7f300000-0000-4000-8000-000000000001','7f000000-0000-4000-8000-00000000000c'),
 ('7f900000-0000-4000-8000-000000000003','7f300000-0000-4000-8000-000000000002','7f000000-0000-4000-8000-00000000000a');
insert into cadastro.compromisso_caso_versao(id,compromisso_id,paciente_id,versao,tipo,profissional_usuario_id,inicio,fim,
  modalidade,audiencia,situacao,autor_usuario_id)
 select gen_random_uuid(),k,c,1,'sessao','7f000000-0000-4000-8000-00000000000b',
  date_trunc('hour',statement_timestamp())+interval '3 days',date_trunc('hour',statement_timestamp())+interval '3 days 1 hour',
  'presencial',a,'previsto','7f000000-0000-4000-8000-00000000000c'
 from (values ('7f900000-0000-4000-8000-000000000001'::uuid,'7f300000-0000-4000-8000-000000000001'::uuid,'equipe_e_familia'),
  ('7f900000-0000-4000-8000-000000000002'::uuid,'7f300000-0000-4000-8000-000000000001'::uuid,'equipe'),
  ('7f900000-0000-4000-8000-000000000003'::uuid,'7f300000-0000-4000-8000-000000000002'::uuid,'equipe_e_familia')) x(k,c,a);
insert into cadastro.pedido_remarcacao(id,compromisso_id,paciente_id,versao_compromisso,solicitante_usuario_id,motivo_cifrado) values
 ('7f910000-0000-4000-8000-000000000001','7f900000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001',1,
  '7f000000-0000-4000-8000-0000000000e1',pg_temp.tf_env()),
 ('7f910000-0000-4000-8000-000000000003','7f900000-0000-4000-8000-000000000003','7f300000-0000-4000-8000-000000000002',1,
  '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env());
set local session_replication_role = origin;

create extension if not exists pgrowlocks with schema extensions;
create function pg_temp.ag_modos(rot text) returns text language sql as $$
 select coalesce(string_agg(distinct m, ','), '') from (
  select unnest(l.modes) m from extensions.pgrowlocks('identidade.concessao_equipe') l
  join identidade.concessao_equipe c on c.ctid = l.locked_row join tf_ator a on a.id = c.usuario_id and a.rotulo = rot) x $$;

-- op: agenda | listar | remarcacoes | familia | criar | alterar | decidir | pedir
create function pg_temp.ag_ler(rot text, op text, caso uuid default null) returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; r jsonb; ev jsonb; e jsonb;
 periodo jsonb := jsonb_build_object('inicio', date_trunc('day', statement_timestamp()),
   'fim', date_trunc('day', statement_timestamp()) + interval '7 days');
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo=rot;
 e := jsonb_build_object('request_id',req)
   || case when caso is null then '{}'::jsonb else jsonb_build_object('paciente_id',caso) end;
 begin
  set local role authenticated;
  r := case op
   when 'agenda' then api.agenda_periodo(sid,req,pg_temp.tf_assinar(e||periodo,'api.agenda_periodo'))
   when 'listar' then api.compromissos_caso(sid,req,pg_temp.tf_assinar(e||periodo||'{"acao":"listar"}','api.compromissos_caso'))
   when 'familia' then api.compromissos_familia(sid,req,caso,pg_temp.tf_assinar(e||'{"acao":"listar"}','api.compromissos_familia'))
   when 'pedir' then api.compromissos_familia(sid,req,caso,pg_temp.tf_assinar(e||'{"acao":"pedir"}','api.compromissos_familia'))
   else api.compromissos_caso(sid,req,pg_temp.tf_assinar(e||jsonb_build_object('acao',op),'api.compromissos_caso')) end;
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.rota) order by x.acao,x.resultado),'[]') into ev
  from auditoria.evento x where x.request_id=req;
 return jsonb_build_object('r',r,'ev',ev,'req',req);
end $$;

create function pg_temp.ag_estado(r jsonb) returns text language sql as $$
 select case
  when r is null or jsonb_typeof(r) = 'null' then 'negado'
  when r ? 'excecao' then 'excecao:'||(r->>'excecao')
  when coalesce(r#>>'{erro,codigo}', r->>'erro') = 'sem_permissao' then 'negado'
  when coalesce(r#>>'{erro,codigo}', r->>'erro') = 'nao_autenticado' then 'nao_autenticado'
  when r ? 'erro' then 'erro:'||coalesce(r#>>'{erro,codigo}',r->>'erro')
  else 'ok' end $$;

-- Lê e confere estado esperado e ausência de `FOR UPDATE` na concessão do ator.
create function pg_temp.ag_conferir(rot text, op text, caso uuid, esperado text) returns jsonb language plpgsql as $$
declare r jsonb := pg_temp.ag_ler(rot, op, caso);
begin
 if pg_temp.ag_estado(r->'r') <> esperado then raise exception 'ESTADO_% % % esperado % obtido %', rot, op, caso, esperado, r; end if;
 if pg_temp.ag_modos(rot) ~ 'Update' then raise exception 'LEITURA_TRAVOU % % (%)', rot, op, pg_temp.ag_modos(rot); end if;
 return r;
end $$;

-- Escrita medida por pedido: trava do ator antes e depois e eventos do pedido. Cada escrita usa um
-- ator ainda sem trava, para não herdar a de uma escrita anterior (revisão do #289; desfazer a
-- subtransação não limpa o que o `pgrowlocks` mostra).
create function pg_temp.ag_escrita(rot text, op text, caso uuid default null) returns jsonb language plpgsql as $$
declare antes text := pg_temp.ag_modos(rot); r jsonb := pg_temp.ag_ler(rot, op, caso);
begin
 return r || jsonb_build_object('antes', antes, 'depois', pg_temp.ag_modos(rot));
end $$;

do $$
declare r jsonb; rot text; op text;
 caso1 uuid := '7f300000-0000-4000-8000-000000000001'; caso2 uuid := '7f300000-0000-4000-8000-000000000002';
begin
 -- (1) Positivos e alcance, sem trava.
 foreach op in array array['agenda','listar','remarcacoes'] loop
  foreach rot in array array['A','C','P','S'] loop perform pg_temp.ag_conferir(rot, op, null, 'ok'); end loop;
  perform pg_temp.ag_conferir('F', op, null, 'negado');
  perform pg_temp.ag_conferir('M', op, null, 'nao_autenticado');
 end loop;
 foreach op in array array['agenda','listar'] loop
  perform pg_temp.ag_conferir('A', op, caso2, 'ok');
  perform pg_temp.ag_conferir('P', op, caso1, 'ok');
  perform pg_temp.ag_conferir('S', op, caso1, 'negado');
 end loop;
 -- Família: o próprio caso, nunca outro; a equipe não usa a rota da família.
 perform pg_temp.ag_conferir('M', 'familia', caso1, 'ok');
 perform pg_temp.ag_conferir('M', 'familia', caso2, 'negado');
 perform pg_temp.ag_conferir('C', 'familia', caso1, 'negado');

 -- (4) Evento D2 com a rota e evento da operação, por pedido, sem a porta antiga.
 r := pg_temp.ag_ler('C','agenda');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/agenda"]]'
    or not (r->'ev') @> '[["api.agenda_periodo","permitido"]]' then raise exception 'EVENTOS_AGENDA %', r->'ev'; end if;
 r := pg_temp.ag_ler('C','listar');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/agenda/compromissos"]]'
    or not (r->'ev') @> '[["api.listar_compromissos_caso","permitido"]]' then raise exception 'EVENTOS_LISTAR %', r->'ev'; end if;
 r := pg_temp.ag_ler('C','remarcacoes');
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/agenda/remarcacoes"]]'
    or not (r->'ev') @> '[["api.listar_remarcacoes_caso","permitido"]]' then raise exception 'EVENTOS_REMARCACOES %', r->'ev'; end if;
 r := pg_temp.ag_ler('M','familia',caso1);
 if not (r->'ev') @> '[["consultar_sessao_pedido","permitido","GET /api/familiar/pacientes/~/acompanhamento"]]'
    or not (r->'ev') @> '[["api.listar_compromissos_familia","permitido"]]' then raise exception 'EVENTOS_FAMILIA %', r->'ev'; end if;

 -- (2) Conteúdo com dados fictícios: audiência familiar e fila de remarcações.
 r := pg_temp.ag_conferir('M', 'familia', caso1, 'ok');
 if position('7f900000-0000-4000-8000-000000000001' in (r->'r')::text) = 0 then raise exception 'FAMILIA_SEM_O_PUBLICAVEL %', r; end if;
 if position('7f900000-0000-4000-8000-000000000002' in (r->'r')::text) > 0 then raise exception 'FAMILIA_VE_O_INTERNO %', r; end if;
 r := pg_temp.ag_conferir('C', 'listar', null, 'ok');
 if position('7f900000-0000-4000-8000-000000000001' in (r->'r')::text) = 0
    or position('7f900000-0000-4000-8000-000000000002' in (r->'r')::text) = 0
    or position('7f900000-0000-4000-8000-000000000003' in (r->'r')::text) > 0 then raise exception 'CM_LISTA_FORA_DO_ALCANCE %', r; end if;
 r := pg_temp.ag_conferir('S', 'listar', null, 'ok');
 if position('7f900000' in (r->'r')::text) > 0 then raise exception 'SEM_VINCULO_VE_COMPROMISSO %', r; end if;
 r := pg_temp.ag_conferir('C', 'remarcacoes', null, 'ok');
 if position('7f910000-0000-4000-8000-000000000001' in (r->'r')::text) = 0
    or position('7f910000-0000-4000-8000-000000000003' in (r->'r')::text) > 0 then raise exception 'FILA_DO_CM %', r; end if;
 r := pg_temp.ag_conferir('A', 'remarcacoes', null, 'ok');
 if position('7f910000-0000-4000-8000-000000000001' in (r->'r')::text) = 0
    or position('7f910000-0000-4000-8000-000000000003' in (r->'r')::text) = 0 then raise exception 'FILA_DA_ADMINISTRADORA %', r; end if;
 foreach rot in array array['P','S'] loop
  r := pg_temp.ag_conferir(rot, 'remarcacoes', null, 'ok');
  if position('7f910000' in (r->'r')::text) > 0 then raise exception 'FILA_SEM_GESTAO_% %', rot, r; end if;
 end loop;

 -- (5) Escritas seguem na porta com trava, cada uma medida por pedido: sem trava antes, `FOR UPDATE` depois,
 -- evento da porta antiga e nenhum evento D2 no pedido.
 -- Atores distintos e ainda sem trava (a Administradora fica para a contraprova e o Profissional
 -- para os negativos). O Financeiro só é recusado depois da porta, que já travou.
 foreach op in array array['S:criar','C:alterar','F:decidir'] loop
  rot := split_part(op, ':', 1); op := split_part(op, ':', 2);
  r := pg_temp.ag_escrita(rot, op);
  if r->>'antes' ~ 'Update' or r->>'depois' !~ 'Update' then raise exception 'ESCRITA_TRAVA_% %', op, r; end if;
  if (r->'ev') @> '[["consultar_sessao_pedido"]]' or not (r->'ev') @> '[["consultar_sessao_nativa"]]' then
   raise exception 'ESCRITA_PORTA_% %', op, r->'ev'; end if;
 end loop;
 -- `pedir` com vínculo familiar vigente: a porta antiga recusa a Família e o fallback familiar a
 -- admite; a entrada vazia é recusada depois, como `entrada_invalida`, sem evento D2.
 r := pg_temp.ag_escrita('M', 'pedir', caso1);
 if (r->'ev') @> '[["consultar_sessao_pedido"]]' or not (r->'ev') @> '[["consultar_sessao_nativa"]]'
    or pg_temp.ag_estado(r->'r') <> 'erro:entrada_invalida' then raise exception 'PEDIR_PORTA %', r; end if;
end $$;

do $$
declare r jsonb; op text;
 caso1 uuid := '7f300000-0000-4000-8000-000000000001';
begin
 -- (3) Negativos de sessão, nas três leituras da equipe.
 foreach op in array array['agenda','listar','remarcacoes'] loop
  update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
    motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-00000000000b';
  perform pg_temp.ag_conferir('P', op, null, 'nao_autenticado');
  update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
    where session_id='7f100000-0000-4000-8000-00000000000b';
  update identidade.sessao set encerrada_em=clock_timestamp() where session_id='7f100000-0000-4000-8000-00000000000b';
  perform pg_temp.ag_conferir('P', op, null, 'nao_autenticado');
  update identidade.sessao set encerrada_em=null where session_id='7f100000-0000-4000-8000-00000000000b';
  update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
    revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
    where usuario_id='7f000000-0000-4000-8000-00000000000b';
  perform pg_temp.ag_conferir('P', op, null, 'nao_autenticado');
  update identidade.concessao_equipe set estado='vinculada',revogada_em=null,revogada_por_usuario_id=null,
    motivo_revogacao_cifrado=null where usuario_id='7f000000-0000-4000-8000-00000000000b';
  update public.usuario set ativo=false where id='7f000000-0000-4000-8000-00000000000b';
  perform pg_temp.ag_conferir('P', op, null, 'nao_autenticado');
  update public.usuario set ativo=true where id='7f000000-0000-4000-8000-00000000000b';
 end loop;
 -- Família: sessão revogada e vínculo revogado.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-0000000000e1';
 perform pg_temp.ag_conferir('M', 'familia', caso1, 'nao_autenticado');
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
   where session_id='7f100000-0000-4000-8000-0000000000e1';
 perform pg_temp.ag_conferir('M', 'familia', caso1, 'ok');
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env()
   where paciente_id=caso1 and usuario_id='7f000000-0000-4000-8000-0000000000e1' and revogada_em is null;
 r := pg_temp.ag_ler('M','familia',caso1);
 if pg_temp.ag_estado(r->'r') not in ('negado','nao_autenticado') then raise exception 'FAMILIA_VINCULO_REVOGADO_LEU %', r; end if;
 -- Vínculo efetivamente revogado do Profissional: o filtro pelo caso passa a ser recusado.
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env()
   where paciente_id=caso1 and usuario_id='7f000000-0000-4000-8000-00000000000b' and revogada_em is null;
 foreach op in array array['agenda','listar'] loop perform pg_temp.ag_conferir('P', op, caso1, 'negado'); end loop;
 delete from auth.sessions where id='7f100000-0000-4000-8000-00000000000b';
 foreach op in array array['agenda','listar','remarcacoes'] loop perform pg_temp.ag_conferir('P', op, null, 'nao_autenticado'); end loop;

 -- Contraprova da detecção.
 perform pg_temp.tf_claims('A');
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
 if pg_temp.ag_modos('A') !~ 'Update' then raise exception 'CONTRAPROVA_SEM_TRAVA_NAO_DETECTOU'; end if;
end $$;

do $$
begin
 if pg_get_functiondef('operacao.agenda_periodo(uuid,uuid,jsonb)'::regprocedure) ~ 'consultar_sessao_nativa\(' then
  raise exception 'AGENDA_AINDA_NA_PORTA_ANTIGA';
 end if;
end $$;

select 'leituras_agenda_sem_trava_producao: ok' as resultado;
rollback;
