-- bff-ficha, fatia 1: prova da tela agregada sobre o esquema de produção (com a migration
-- 20261214150000). Paridade de dados e de auditoria com as rotas por bloco, negativos por
-- perfil, sessão, atestado, interruptor, grants e custo (uma admissão e um atestado por pedido).
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

-- Conteúdo fictício nos blocos do caso 1, para a paridade comparar dado de verdade.
set local session_replication_role = replica;
insert into cadastro.etapa_caso_transicao(id,paciente_id,versao,etapa_anterior,etapa,ator_usuario_id,chave_idempotencia,digest_entrada,auditoria_id)
 values(gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',1,null,'diagnostico','7f000000-0000-4000-8000-00000000000a','tf-etapa',repeat('e',43),gen_random_uuid());
insert into cadastro.objetivo_cuidado(id,paciente_id) values
 ('7f400000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001'),
 ('7f400000-0000-4000-8000-000000000002','7f300000-0000-4000-8000-000000000001');
insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id,visibilidade)
 select gen_random_uuid(),o,v,nullif(v-1,0),pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000c','interna'
 from (values ('7f400000-0000-4000-8000-000000000001'::uuid,1),('7f400000-0000-4000-8000-000000000001'::uuid,2),
  ('7f400000-0000-4000-8000-000000000002'::uuid,1)) x(o,v);
insert into cadastro.rede_cuidado_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
 values(gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',1,pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000c');
insert into cadastro.anamnese_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
 values(gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',1,pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000c'),
       (gen_random_uuid(),'7f300000-0000-4000-8000-000000000002',1,pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000a');
insert into cadastro.tarefa_cuidado(id,paciente_id) values('7f600000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001');
insert into cadastro.tarefa_cuidado_versao(id,tarefa_id,versao,conteudo_cifrado,criado_por_usuario_id)
 values(gen_random_uuid(),'7f600000-0000-4000-8000-000000000001',1,pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000b');
-- Documentos: um com duas versões, um removido, um indisponível para a família; contato,
-- retrato publicado e o evento real do acompanhamento (motivo cifrado da leitura de edição).
insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id) select d,'7f300000-0000-4000-8000-000000000001',
 '7f000000-0000-4000-8000-00000000000c' from unnest(array['7f700000-0000-4000-8000-000000000001','7f700000-0000-4000-8000-000000000002',
 '7f700000-0000-4000-8000-000000000003']::uuid[]) d;
insert into cadastro.documento_caso_versao(id,documento_id,paciente_id,versao,versao_esperada,categoria,origem,data_documento,audiencia,estado,conteudo_cifrado,criado_por_usuario_id,criado_em)
 select gen_random_uuid(),d,'7f300000-0000-4000-8000-000000000001',v,nullif(v-1,0),'laudo','prova',date '2026-11-01'+v,a,e,pg_temp.tf_env(),
  '7f000000-0000-4000-8000-00000000000c',clock_timestamp()
 from (values ('7f700000-0000-4000-8000-000000000001'::uuid,1,'equipe','disponivel'),('7f700000-0000-4000-8000-000000000001'::uuid,2,'equipe','disponivel'),
  ('7f700000-0000-4000-8000-000000000002'::uuid,1,'equipe','removido'),('7f700000-0000-4000-8000-000000000003'::uuid,1,'equipe_e_familia','indisponivel')) x(d,v,a,e);
insert into cadastro.contato_paciente(id,paciente_id,tipo,valor_cifrado,versao,criado_em)
 values(gen_random_uuid(),'7f300000-0000-4000-8000-000000000001','telefone',pg_temp.tf_env(),1,clock_timestamp());
insert into cadastro.portal_familia_publicacao(id,paciente_id,revisao_id,versao,autor_id,tipo,visivel,exibir_idade,conteudo)
 values('7f300000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001',gen_random_uuid(),1,
  '7f000000-0000-4000-8000-00000000000c','identidade',true,false,pg_temp.tf_env());
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id,motivo_cifrado)
 select a.auditoria_id,'7f000000-0000-4000-8000-00000000000a','api.editar_paciente','paciente',a.paciente_id,'permitido',gen_random_uuid(),pg_temp.tf_env()
 from cadastro.acompanhamento_caso a where a.paciente_id='7f300000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
set local track_functions = 'all';
update identidade.configuracao_sistema set valor='["administrador","profissional"]' where chave='ffcm.telas.ficha.perfis';

-- Pedido à tela como `authenticated`, com atestado. `ajuste` altera a entrada assinada ou o
-- transporte para os negativos.
create function pg_temp.tf_tela(rot text, caso uuid, nomes text[] default null, ajuste text default null)
returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; e jsonb; t jsonb; r jsonb; op text; ev jsonb;
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo=rot;
 op := case when nomes is null then 'api.tela_ficha' else 'api.tela_ficha_blocos' end;
 e := jsonb_build_object('request_id',req,'paciente_id',caso)
   || case when nomes is null then '{}'::jsonb else jsonb_build_object('nomes',to_jsonb(nomes)) end;
 t := pg_temp.tf_assinar(e, case when ajuste='outra_operacao' then 'api.ler_anamnese' else op end);
 if ajuste='sem_atestado' then t := jsonb_build_object('entrada',e); end if;
 if ajuste='outra_entrada' then t := jsonb_set(t,'{entrada,paciente_id}',to_jsonb('7f300000-0000-4000-8000-000000000002'::text)); end if;
 if ajuste='expirado' then t := jsonb_set(t,'{entrada,atestado,expira_em}',to_jsonb((clock_timestamp()-interval '1 second')::text)); end if;
 if ajuste='outra_sessao' then sid := gen_random_uuid(); end if;
 set local role authenticated;
 if nomes is null then r := api.tela_ficha(sid,req,t); else r := api.tela_ficha_blocos(sid,req,t); end if;
 reset role;
 select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.tipo_objeto,x.objeto_id) order by x.acao,x.resultado),'[]')
  into ev from auditoria.evento x where x.request_id=req and x.acao<>'consultar_sessao_pedido';
 return jsonb_build_object('r',r,'ev',ev,'sessao',(select count(*) from auditoria.evento x where x.request_id=req and x.acao='consultar_sessao_pedido'));
end $$;

-- Eventos de bloco de uma chamada à rota antiga, sem os de sessão.
create function pg_temp.tf_eventos_rota(req uuid) returns jsonb language sql as $$
 select coalesce(jsonb_agg(jsonb_build_array(x.acao,x.resultado,x.tipo_objeto,x.objeto_id) order by x.acao,x.resultado),'[]')
 from auditoria.evento x where x.request_id=req and x.acao not in ('consultar_sessao_nativa','consultar_sessao_pedido') $$;

do $$
declare
 caso1 constant uuid := '7f300000-0000-4000-8000-000000000001';
 caso2 constant uuid := '7f300000-0000-4000-8000-000000000002';
 ausente constant uuid := '7f300000-0000-4000-8000-000000000009';
 rot text; c uuid; b text; t jsonb; x jsonb; esperado jsonb; obtido jsonb; eventos jsonb;
 todos text[];
begin
 -- 1. Paridade por perfil admitido e caso: estado, dados e eventos de cada bloco.
 for rot, c in select * from (values ('A',caso1),('A',caso2),('C',caso1),('P',caso1)) v(r,c) loop
  t := pg_temp.tf_tela(rot,c);
  x := pg_temp.tf_tela(rot,c,array['plano','rede','tarefas','anamnese','relatos']);
  if t->'r' ? 'erro' or x->'r' ? 'erro' then raise exception 'TELA_FICHA_RECUSA_INDEVIDA: % % % %',rot,c,t,x; end if;
  if (t->>'sessao')::int <> 1 or (x->>'sessao')::int <> 1 then raise exception 'TELA_FICHA_ADMISSAO_NAO_UNICA: %',rot; end if;
  t := jsonb_set(jsonb_set(t,'{r,blocos}',(t#>'{r,blocos}')||(x#>'{r,blocos}')),'{ev}',(t->'ev')||(x->'ev'));
  eventos := '[]';
  todos := array['retrato','etapa','andamento','pendencias','linha_tempo','documentos','plano','rede','tarefas','anamnese','relatos']
    || case when rot='A' then array['situacao'] else '{}'::text[] end;
  if (select array_agg(k order by k) from jsonb_object_keys(t#>'{r,blocos}') k) is distinct from (select array_agg(k order by k) from unnest(todos) k) then
   raise exception 'TELA_FICHA_BLOCOS: % %',rot,t;
  end if;
  foreach b in array todos loop
   x := pg_temp.tf_bloco(rot,b,c,case when b='linha_tempo' then '{"limite":5}'::jsonb else '{}'::jsonb end);
   obtido := t#>array['r','blocos',b];
   esperado := case
     when pg_temp.tf_resumo(x->'r') in ('negado','outro:null') then '{"estado":"sem_permissao"}'::jsonb
     when b in ('retrato','relatos','etapa') then jsonb_build_object('estado','ok','dados',x->'r')
     when b='andamento' then null
     when b='anamnese' then jsonb_build_object('estado','ok','dados',x#>'{r,dados}') || case when x->'r' ? 'pode_editar' then jsonb_build_object('pode_editar',x#>'{r,pode_editar}') else '{}'::jsonb end
     else jsonb_build_object('estado','ok','dados',x#>'{r,dados}') end;
   if b='andamento' then
    -- A rota lia o plano página a página; a tela traz todos os objetivos vigentes de uma vez.
    x := pg_temp.tf_bloco(rot,'plano',c);
    if obtido->>'estado' <> 'ok' or (select array_agg(i->>'registro_id' order by i->>'registro_id') from jsonb_array_elements(obtido#>'{dados,itens}') i)
       is distinct from (select array_agg(i->>'registro_id' order by i->>'registro_id') from jsonb_array_elements(x#>'{r,dados,itens}') i) then
     raise exception 'TELA_FICHA_PARIDADE_ANDAMENTO: % % %',rot,obtido,x;
    end if;
    eventos := eventos || pg_temp.tf_eventos_rota((x->>'req')::uuid);
    x := pg_temp.tf_bloco(rot,'andamento',c);
   elsif obtido is distinct from esperado then
    raise exception 'TELA_FICHA_PARIDADE: % % caso % tela=% rota=%',rot,b,c,obtido,esperado;
   end if;
   eventos := eventos || pg_temp.tf_eventos_rota((x->>'req')::uuid);
  end loop;
  -- Mesmo multiconjunto de eventos de bloco (o request_id é um só na tela).
  if (select jsonb_agg(e order by e::text) from jsonb_array_elements(t->'ev') e)
     is distinct from (select jsonb_agg(e order by e::text) from jsonb_array_elements(eventos) e) then
   raise exception 'TELA_FICHA_PARIDADE_AUDITORIA: % % tela=% rotas=%',rot,c,t->'ev',eventos;
  end if;
 end loop;

 -- A paridade acima comparou dado de verdade nos blocos de projeção própria.
 t := pg_temp.tf_tela('A',caso1);
 if jsonb_array_length(t#>'{r,blocos,documentos,dados,documentos}') <> 2
   or t#>'{r,blocos,retrato,dados,dados}' is null
   or jsonb_array_length(t#>'{r,blocos,situacao,dados,contatos}') <> 1
   or t#>'{r,blocos,situacao,dados,acompanhamento,0,motivo}' is null then
  raise exception 'TELA_FICHA_FIXTURE_VAZIA: %',t;
 end if;

 -- Documentos sob demanda (conferência de compartilhamento na Edge): mesma lista e o mesmo
 -- evento da primeira dobra.
 x := pg_temp.tf_tela('A',caso1,array['documentos']);
 if x#>'{r,blocos,documentos}' is distinct from t#>'{r,blocos,documentos}'
   or x->'ev' <> jsonb_build_array(jsonb_build_array('api.ler_documentos','permitido','paciente',caso1)) then
  raise exception 'TELA_FICHA_DOCUMENTOS_SOB_DEMANDA: %',x;
 end if;

 -- 2. D5 + 14/12/2026: a Administradora sem vínculo lê a anamnese e também pode editá-la (sem a
 -- marca `pode_editar = false`).
 t := pg_temp.tf_tela('A',caso2,array['anamnese']);
 if t#>'{r,blocos,anamnese}' ? 'pode_editar' or t#>>'{r,blocos,anamnese,estado}' <> 'ok' then
  raise exception 'TELA_FICHA_D5: %',t;
 end if;
 if (select count(*) from auditoria.evento ev where ev.acao='api.ler_anamnese' and ev.resultado='permitido'
     and ev.objeto_id=caso2 and ev.ator_usuario_id='7f000000-0000-4000-8000-00000000000a') = 0 then
  raise exception 'TELA_FICHA_D5_AUDITORIA';
 end if;

 -- 3. Tarefas da Administradora: até 06/12/2026 era o exemplo de bloco recusado; desde a decisão
 --    (a) de tarefas-por-conta ela lê as tarefas de qualquer caso, com o evento permitido da rota.
 t := pg_temp.tf_tela('A',caso1,array['tarefas']);
 if t#>>'{r,blocos,tarefas,estado}' is distinct from 'ok' or t->'ev' <> jsonb_build_array(jsonb_build_array('api.ler_tarefas_cuidado','permitido','paciente',caso1)) then
  raise exception 'TELA_FICHA_TAREFAS_ADMIN: %',t;
 end if;
 if (pg_temp.tf_tela('P',caso1))#>'{r,blocos}' ? 'situacao' then raise exception 'TELA_FICHA_SITUACAO_PROFISSIONAL'; end if;

 -- 4. Recusa do caso: sem bloco, um evento negado sem o id do caso, igual para caso
 --    inexistente; Financeiro e Família recusados antes de qualquer bloco.
 for rot, c in select * from (values ('S',caso1),('P',caso2),('C',caso2),('P',ausente),('A',ausente),('F',caso1)) v(r,c) loop
  foreach b in array array['primeira','blocos'] loop
   t := case when b='primeira' then pg_temp.tf_tela(rot,c) else pg_temp.tf_tela(rot,c,array['anamnese','plano']) end;
   if t->'r' is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb
     or t->'ev' is distinct from jsonb_build_array(jsonb_build_array(case when b='primeira' then 'api.tela_ficha' else 'api.tela_ficha_blocos' end,'negado','paciente',null)) then
    raise exception 'TELA_FICHA_RECUSA_CASO: % % % %',rot,c,b,t;
   end if;
  end loop;
 end loop;

 -- Família (fatia 2): a sessão familiar não é admitida pela porta da equipe, como nas rotas
 -- só da equipe (retrato, relatos, vínculo): 401, sem bloco nem evento de bloco.
 t := pg_temp.tf_tela('M',caso1);
 if t->'r' is distinct from '{"erro":{"codigo":"nao_autenticado"}}' or t->'ev' <> '[]' then raise exception 'TELA_FICHA_FAMILIA: %',t; end if;

 -- Financeiro: nenhuma função de bloco chega a rodar.
 perform pg_stat_clear_snapshot();
 declare antes bigint := coalesce((select calls from pg_stat_xact_user_functions where funcname='tela_ficha_bloco'),0); begin
  perform pg_temp.tf_tela('F',caso1);
  perform pg_temp.tf_tela('F',caso1,array['anamnese']);
  if coalesce((select calls from pg_stat_xact_user_functions where funcname='tela_ficha_bloco'),0) <> antes then
   raise exception 'TELA_FICHA_FINANCEIRO_LEU_BLOCO';
  end if;
 end;

 -- Exceção num bloco: só ele vira `erro`, sem o evento dele; os outros seguem.
 revoke select (conteudo_cifrado) on cadastro.rede_cuidado_versao from ffcmapp_tela_ficha_owner;
 t := pg_temp.tf_tela('C',caso1,array['rede','anamnese']);
 grant select (conteudo_cifrado) on cadastro.rede_cuidado_versao to ffcmapp_tela_ficha_owner;
 if t#>'{r,blocos,rede}' <> '{"estado":"erro"}' or t#>>'{r,blocos,anamnese,estado}' <> 'ok'
   or t->'ev' <> jsonb_build_array(jsonb_build_array('api.ler_anamnese','permitido','paciente',caso1)) then
  raise exception 'TELA_FICHA_ISOLAMENTO: %',t;
 end if;

 -- 5. Vínculo revogado entre dois pedidos.
 if (pg_temp.tf_tela('P',caso1))->'r' ? 'erro' then raise exception 'TELA_FICHA_ANTES_REVOGACAO'; end if;
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
  motivo_revogacao_cifrado=pg_temp.tf_env() where paciente_id=caso1 and usuario_id='7f000000-0000-4000-8000-00000000000b';
 if (pg_temp.tf_tela('P',caso1))->'r' is distinct from '{"erro":{"codigo":"sem_permissao"}}' then raise exception 'TELA_FICHA_REVOGACAO'; end if;

 -- 6. Atestado: ausente, de outra operação, de outra entrada, expirado.
 foreach b in array array['sem_atestado','outra_operacao','outra_entrada','expirado'] loop
  t := pg_temp.tf_tela('C',caso1,null,b);
  if t->'r' is distinct from '{"erro":{"codigo":"sem_permissao"}}' or jsonb_array_length(t->'ev') <> 1 then
   raise exception 'TELA_FICHA_ATESTADO: % %',b,t;
  end if;
 end loop;

 -- 7. Sessão: id divergente do token, sessão encerrada, usuário inativo.
 t := pg_temp.tf_tela('C',caso1,null,'outra_sessao');
 if t->'r' is distinct from '{"erro":{"codigo":"nao_autenticado"}}' or t->'ev' <> '[]' then raise exception 'TELA_FICHA_SESSAO_DIVERGENTE: %',t; end if;
 update identidade.sessao set encerrada_em=clock_timestamp() where session_id='7f100000-0000-4000-8000-00000000000c';
 t := pg_temp.tf_tela('C',caso1);
 if t->'r' is distinct from '{"erro":{"codigo":"nao_autenticado"}}' or t->'ev' <> '[]' then raise exception 'TELA_FICHA_SESSAO_ENCERRADA: %',t; end if;
 update public.usuario set ativo=false where id='7f000000-0000-4000-8000-00000000000a';
 t := pg_temp.tf_tela('A',caso1);
 if t->'r' is distinct from '{"erro":{"codigo":"nao_autenticado"}}' then raise exception 'TELA_FICHA_USUARIO_INATIVO: %',t; end if;
 update public.usuario set ativo=true where id='7f000000-0000-4000-8000-00000000000a';
 update identidade.concessao_equipe set estado='revogada', revogada_em=clock_timestamp(),
  revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a', motivo_revogacao_cifrado=pg_temp.tf_env()
  where usuario_id='7f000000-0000-4000-8000-00000000000d';
 perform pg_temp.tf_claims('S');
 t := pg_temp.tf_tela('S',caso2);
 if t->'r' is distinct from '{"erro":{"codigo":"nao_autenticado"}}' or t->'ev' <> '[]' then raise exception 'TELA_FICHA_CONCESSAO_REVOGADA: %',t; end if;

 -- 8. Entrada inválida e interruptor.
 if (pg_temp.tf_tela('A',caso1,array['etapa']))->'r' is distinct from '{"erro":{"codigo":"entrada_invalida"}}'
   or (pg_temp.tf_tela('A',caso1,array['plano','plano']))->'r' is distinct from '{"erro":{"codigo":"entrada_invalida"}}' then
  raise exception 'TELA_FICHA_NOMES';
 end if;
 -- Sem a linha `ffcm.plano.ativo` no catálogo, a rota do Plano entrega (decide na Edge); a
 -- tela também. O Andamento, como a rota de Etapas, fica indisponível.
 delete from identidade.configuracao_sistema where chave='ffcm.plano.ativo';
 t := pg_temp.tf_tela('C',caso1,array['plano']);
 x := pg_temp.tf_bloco('C','plano',caso1);
 if t#>>'{r,blocos,plano,estado}' <> 'ok' or t#>'{r,blocos,plano,dados}' is distinct from x#>'{r,dados}' then
  raise exception 'TELA_FICHA_PLANO_SEM_LINHA: % %',t,x;
 end if;
 if (pg_temp.tf_tela('C',caso1))#>'{r,blocos,andamento}' <> '{"estado":"indisponivel"}' then
  raise exception 'TELA_FICHA_ANDAMENTO_SEM_PLANO';
 end if;
 insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
  values(gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Prova tela ficha','servidor');

 -- Interruptor de serviço decidido na Edge: bloco indisponível, sem leitura nem evento.
 perform pg_temp.tf_claims('C');
 declare req uuid := gen_random_uuid(); r jsonb; begin
  set local role authenticated;
  r := api.tela_ficha('7f100000-0000-4000-8000-00000000000c',req,pg_temp.tf_assinar(jsonb_build_object('request_id',req,
    'paciente_id',caso1,'desligados',jsonb_build_array('linha_tempo','documentos')),'api.tela_ficha'));
  reset role;
  if r#>'{blocos,linha_tempo}' <> '{"estado":"indisponivel"}' or r#>'{blocos,documentos}' <> '{"estado":"indisponivel"}'
    or r#>>'{blocos,etapa,estado}' <> 'ok'
    or exists (select 1 from auditoria.evento ev where ev.request_id=req and ev.acao in ('api.ler_linha_tempo','api.ler_documentos')) then
   raise exception 'TELA_FICHA_DESLIGADOS: %',r;
  end if;
 end;
 update identidade.configuracao_sistema set valor='["profissional"]' where chave='ffcm.telas.ficha.perfis';
 t := pg_temp.tf_tela('A',caso1);
 if t->'r' is distinct from '{"erro":{"codigo":"indisponivel"}}' or t->'ev' <> '[]' then raise exception 'TELA_FICHA_INTERRUPTOR: %',t; end if;

 raise notice 'TELA_FICHA_OK';
end $$;

-- 9. Grants: funções internas fora do alcance dos papéis da API; owner exclusivo, sem BYPASSRLS
--    e sem escrita além do evento de auditoria.
do $$
declare papel text; f text;
begin
 foreach papel in array array['anon','authenticated','service_role'] loop
  foreach f in array array['operacao.tela_ficha_atestado(uuid,uuid,jsonb,text,text[])',
    'operacao.tela_ficha_bloco(text,uuid,text,uuid,boolean,uuid)','operacao.tela_ficha_montar(uuid,uuid,jsonb,text,text[])'] loop
   if has_function_privilege(papel,f,'EXECUTE') then raise exception 'TELA_FICHA_EXECUCAO_DIRETA: % %',papel,f; end if;
  end loop;
  if has_function_privilege(papel,'api.tela_ficha(uuid,uuid,jsonb)','EXECUTE') <> (papel='authenticated')
    or has_function_privilege(papel,'api.tela_ficha_blocos(uuid,uuid,jsonb)','EXECUTE') <> (papel='authenticated') then
   raise exception 'TELA_FICHA_GRANT_API: %',papel;
  end if;
 end loop;
 if (select rolbypassrls or rolsuper or rolcanlogin from pg_roles where rolname='ffcmapp_tela_ficha_owner') then
  raise exception 'TELA_FICHA_OWNER_PRIVILEGIADO';
 end if;
 if exists (select 1 from information_schema.table_privileges where grantee='ffcmapp_tela_ficha_owner'
     and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE'))
   or exists (select 1 from information_schema.column_privileges where grantee='ffcmapp_tela_ficha_owner'
     and privilege_type in ('INSERT','UPDATE') and table_schema||'.'||table_name <> 'auditoria.evento') then
  raise exception 'TELA_FICHA_OWNER_ESCRITA';
 end if;
 raise notice 'TELA_FICHA_GRANTS_OK';
end $$;
rollback;
