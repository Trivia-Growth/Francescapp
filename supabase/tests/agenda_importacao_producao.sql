\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

-- Login local do complemento da referência. As filiações reais do pool exigem outra prova.
set local session authorization ffcmapp_vault_login;
do $$ begin
  if session_user <> 'ffcmapp_vault_login' then raise exception 'AGENDA_LOGIN_FIXTURE'; end if;
  begin
    set local role ffcmapp_agenda_importacao_operador;
    raise exception 'AGENDA_LOGIN_OPERADOR';
  exception when insufficient_privilege then null; end;
  begin
    set local role ffcmapp_agenda_importacao_owner;
    raise exception 'AGENDA_LOGIN_OWNER';
  exception when insufficient_privilege then null; end;
end $$;
reset session authorization;

-- A fonte administrada só abre para a inscrição fictícia com marca durável nesta fixture.
do $$
<<origem_teste>>
declare
  u uuid; sid uuid; concessao uuid; outro uuid; sid_outro uuid; registro uuid; papel text; comando text;
  origem text := 'https://agenda.example.test';
  alvo text := repeat('z',20);
  revisao text := 'isolado_v1';
  dados jsonb; prova jsonb; exclusao jsonb; versao_fila xid; uso_operacao boolean;
  hash_fixture constant text := repeat('a',64);
  operador text := 'ffcmapp_agenda_importacao_operador';
  dono_importacao constant text := 'ffcmapp_agenda_importacao_owner';
  dono_espelho constant text := 'ffcmapp_agenda_espelho_owner';
  fonte_exclusao constant regprocedure := 'identidade.agenda_importacao_exclusao_espelho(uuid,uuid,uuid)';
  conferir_exclusao constant regprocedure := 'identidade.agenda_espelho_conferir_exclusao_piloto(uuid,uuid,uuid)';
  entrada_estavel constant regprocedure := 'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)';
  objeto_espelho regclass;
  inscrever text := 'identidade.agenda_importacao_inscrever_teste(uuid,uuid,text,text,text)';
  revogar text := 'identidade.agenda_importacao_revogar_teste(uuid,text)';
begin
  select id,tf.sid into u,sid from tf_ator tf where rotulo='S';
  select id,tf.sid into outro,sid_outro from tf_ator tf where rotulo='P';
  select concessao_id into concessao from identidade.sessao where session_id=sid;
  if exists (select from identidade.agenda_importacao_inscricao where revogada_em is null)
    or exists (select from operacao.agenda_espelho_profissional where piloto_inscricao is not null)
    then raise exception 'AGENDA_FONTE_BASE_PREINSCRITA'; end if;
  dados := jsonb_build_object('origem',origem,'ref',alvo,'revisaoDeploy',revisao,'inscricaoId',gen_random_uuid(),
    'exclusaoEspelho',true);
  set local role ffcmapp_agenda_importacao_executor;
  foreach comando in array array['evidencias','registrar','credencial','importar'] loop
    begin
      perform identidade.agenda_importacao_piloto(u,sid,comando,dados);
      raise exception 'AGENDA_FONTE_BASE_ABERTA: %',comando;
    exception when insufficient_privilege then
      if sqlerrm <> 'AGENDA_IMPORTACAO_FONTE_RECUSADA' then raise; end if;
    end;
  end loop;
  reset role;
  if exists (select from identidade.agenda_importacao_state where usuario_id=u)
    or exists (select from identidade.agenda_importacao_conta where usuario_id=u)
    or exists (select from identidade.agenda_importacao_compromisso where usuario_id=u)
    or exists (select from operacao.agenda_espelho_profissional where usuario_id=u and piloto_inscricao is not null)
    then raise exception 'AGENDA_FONTE_BASE_RESIDUO'; end if;
  raise notice 'AGENDA_IMPORTACAO_BASE_SEM_INSCRICAO_OK';

  if not exists (select from pg_proc where oid=entrada_estavel and proowner=dono_importacao::regrole and prosecdef)
    or not exists (select from pg_proc where oid=fonte_exclusao and proowner=dono_importacao::regrole and not prosecdef)
    or not exists (select from pg_proc where oid=conferir_exclusao and proowner=dono_espelho::regrole and prosecdef)
    or not has_function_privilege(dono_importacao,conferir_exclusao,'EXECUTE')
    or exists (select from pg_roles where rolname in (dono_importacao,dono_espelho)
      and (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication))
    or not exists (select from pg_class where oid='operacao.agenda_espelho_profissional'::regclass
      and relrowsecurity and relforcerowsecurity)
    then raise exception 'AGENDA_FONTE_LEITURA_FRONTEIRA'; end if;
  -- A ACL do helper contém o dono e um único EXECUTE sem delegação.
  if (select count(*)=2
      and count(*) filter (where acl.grantee=dono_importacao::regrole)=1
      and bool_and(acl.grantor=p.proowner and acl.grantee in (p.proowner,dono_importacao::regrole)
        and acl.privilege_type='EXECUTE' and not acl.is_grantable)
    from pg_proc p cross join lateral aclexplode(p.proacl) acl where p.oid=conferir_exclusao) is not true
    then raise exception 'AGENDA_FONTE_LEITURA_ACL'; end if;
  -- A complementação local pode ter filiações administrativas. Nenhum dono
  -- integra outro papel e nenhum membro de aplicação herda ou assume um dono.
  if exists (select from pg_auth_members m join pg_roles membro on membro.oid=m.member
      where m.member in (dono_importacao::regrole,dono_espelho::regrole)
        or (m.roleid in (dono_importacao::regrole,dono_espelho::regrole)
          and membro.rolname not in ('postgres','supabase_admin')))
    then raise exception 'AGENDA_FONTE_LEITURA_FILIACAO_DONOS'; end if;
  foreach objeto_espelho in array array[
    'operacao.agenda_espelho_profissional','operacao.agenda_espelho_item','operacao.agenda_espelho_limpeza',
    'operacao.agenda_espelho_mutacao','operacao.agenda_espelho_retirada_acl','operacao.agenda_espelho_criacao_abandonada',
    'operacao.agenda_espelho_despacho','operacao.agenda_espelho_concessoes','operacao.agenda_espelho_origens',
    'identidade.agenda_espelho_state','identidade.agenda_espelho_conta']::regclass[] loop
    if has_table_privilege(dono_importacao,objeto_espelho,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
      or has_any_column_privilege(dono_importacao,objeto_espelho,'SELECT,INSERT,UPDATE,REFERENCES')
      then raise exception 'AGENDA_FONTE_LEITURA_DONO_GRANT: %',objeto_espelho; end if;
  end loop;
  if (select count(*) from pg_class where oid in ('identidade.agenda_importacao_inscricao'::regclass,
      'identidade.agenda_importacao_trilha'::regclass) and relrowsecurity and relforcerowsecurity) <> 2
    or not has_function_privilege(operador,inscrever,'EXECUTE')
    or not has_function_privilege(operador,revogar,'EXECUTE')
    or exists (select 1 from pg_roles where rolname=operador and (rolcanlogin or rolbypassrls))
    then raise exception 'AGENDA_FONTE_RLS'; end if;
  if has_schema_privilege('ffcmapp_agenda_espelho_owner','operacao','CREATE')
    or has_schema_privilege('ffcmapp_agenda_espelho_owner','identidade','CREATE')
    or has_schema_privilege('ffcmapp_agenda_importacao_owner','identidade','CREATE')
    then raise exception 'AGENDA_PILOTO_CREATE_RESIDUAL'; end if;
  foreach papel in array array['anon','authenticated','service_role','ffcmapp_agenda_importacao_executor','ffcmapp_vault_login',
      'ffcmapp_agenda_espelho_executor','ffcmapp_agenda_espelho_oauth_executor',operador] loop
    if exists (select from unnest(array['MEMBER','USAGE','SET']) as modo(privilegio)
      where (papel<>operador and pg_has_role(papel,operador,modo.privilegio))
        or pg_has_role(papel,dono_importacao,modo.privilegio)
        or pg_has_role(papel,dono_espelho,modo.privilegio))
      then raise exception 'AGENDA_FONTE_FILIACAO'; end if;
    if has_any_column_privilege(papel,'identidade.agenda_importacao_trilha','SELECT,INSERT,UPDATE,REFERENCES')
      or has_any_column_privilege(papel,'identidade.agenda_importacao_inscricao','SELECT,INSERT,UPDATE,REFERENCES')
      then raise exception 'AGENDA_FONTE_COLUNAS'; end if;
    if has_function_privilege(papel,'identidade.agenda_espelho_isolar_piloto(uuid,uuid,uuid)','EXECUTE')
      or has_function_privilege(papel,'identidade.agenda_importacao_isolar_teste(uuid,uuid,uuid)','EXECUTE') <> (papel=operador)
      then raise exception 'AGENDA_PILOTO_GRANTS'; end if;
    if has_function_privilege(papel,fonte_exclusao,'EXECUTE')
      or has_function_privilege(papel,conferir_exclusao,'EXECUTE')
      or has_function_privilege(papel,entrada_estavel,'EXECUTE') <> (papel='ffcmapp_agenda_importacao_executor')
      or has_any_column_privilege(papel,'operacao.agenda_espelho_profissional','SELECT,INSERT,UPDATE,REFERENCES')
      or has_table_privilege(papel,'operacao.agenda_espelho_profissional','DELETE,TRUNCATE,TRIGGER')
      then raise exception 'AGENDA_FONTE_LEITURA_GRANTS: %',papel; end if;
    if has_table_privilege(papel,'identidade.agenda_importacao_trilha','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or has_table_privilege(papel,'identidade.agenda_importacao_inscricao','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or has_function_privilege(papel,'identidade.agenda_importacao_piloto_interno(uuid,uuid,text,jsonb)','EXECUTE')
      or has_function_privilege(papel,'identidade.agenda_importacao_identidade(uuid,uuid)','EXECUTE')
      or (papel<>operador and (has_function_privilege(papel,inscrever,'EXECUTE') or has_function_privilege(papel,revogar,'EXECUTE')))
      then raise exception 'AGENDA_FONTE_GRANTS'; end if;
  end loop;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_inscrever_teste(u,concessao,origem,alvo,revisao);
    raise exception 'AGENDA_FONTE_AUTOINSCRICAO';
  exception when insufficient_privilege then null; end;
  set local role ffcmapp_agenda_importacao_operador;
  begin
    perform identidade.agenda_importacao_inscrever_teste(u,concessao,null,alvo,revisao);
    raise exception 'AGENDA_FONTE_SEM_ORIGEM';
  exception when insufficient_privilege then null; end;
  begin
    perform identidade.agenda_importacao_inscrever_teste(outro,concessao,origem,alvo,revisao);
    raise exception 'AGENDA_FONTE_TITULAR_DIVERGENTE';
  exception when insufficient_privilege then null; end;
  registro := identidade.agenda_importacao_inscrever_teste(u,concessao,origem,alvo,revisao);
  begin
    perform identidade.agenda_importacao_inscrever_teste(u,concessao,origem,alvo,revisao);
    raise exception 'AGENDA_FONTE_DUPLICADA';
  exception when unique_violation then null; end;
  reset role;
  if not exists (select 1 from identidade.agenda_importacao_inscricao i
    where i.id=registro and usuario_id=u and concessao_id=concessao and subject='g-'||u::text
      and i.origem=origem_teste.origem and alvo_ref=alvo and i.revisao=origem_teste.revisao)
    then raise exception 'AGENDA_FONTE_IDENTIDADE'; end if;
  -- Usar a mesma fila nas duas leituras: P existe para o dono sob FORCE RLS.
  perform operacao.agenda_espelho_iniciar();
  set local role ffcmapp_agenda_espelho_owner;
  if not row_security_active('operacao.agenda_espelho_profissional')
    or not exists (select from operacao.agenda_espelho_profissional where usuario_id=outro and pendente_em is not null)
    then raise exception 'AGENDA_RLS_CONTROLE_DONO'; end if;
  reset role;
  -- ACL temporária na subtransação. Desfazer antes das demais provas.
  uso_operacao := has_schema_privilege('ffcmapp_agenda_importacao_executor','operacao','USAGE');
  begin
    grant select,insert on identidade.agenda_importacao_trilha to ffcmapp_agenda_importacao_executor;
    grant select,update (revogada_em) on identidade.agenda_importacao_inscricao to ffcmapp_agenda_importacao_executor;
    grant usage on schema operacao to ffcmapp_agenda_importacao_executor;
    grant select on operacao.agenda_espelho_profissional to ffcmapp_agenda_importacao_executor;
    set local role ffcmapp_agenda_importacao_executor;
    if not row_security_active('identidade.agenda_importacao_trilha')
      or not row_security_active('identidade.agenda_importacao_inscricao')
      or not row_security_active('operacao.agenda_espelho_profissional')
      or exists (select from identidade.agenda_importacao_trilha)
      or exists (select from identidade.agenda_importacao_inscricao)
      or exists (select from operacao.agenda_espelho_profissional)
      then raise exception 'AGENDA_RLS_LEITURA'; end if;
    update identidade.agenda_importacao_inscricao set revogada_em=clock_timestamp() where id=registro;
    if found then raise exception 'AGENDA_RLS_REVOGACAO'; end if;
    begin
      insert into identidade.agenda_importacao_trilha(inscricao_id,acao,motivo)
        values (registro,'revogar','interrupcao');
      raise exception 'AGENDA_RLS_ESCRITA';
    exception when insufficient_privilege then
      if sqlerrm not like '%row-level security%' then raise; end if;
    end;
    raise exception using errcode='P6201';
  exception when sqlstate 'P6201' then null; end;
  if has_table_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_trilha','SELECT,INSERT')
    or has_any_column_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_inscricao','SELECT,UPDATE')
    or has_any_column_privilege('ffcmapp_agenda_importacao_executor','operacao.agenda_espelho_profissional','SELECT')
    or has_schema_privilege('ffcmapp_agenda_importacao_executor','operacao','USAGE') is distinct from uso_operacao
    then raise exception 'AGENDA_RLS_ACL_RESIDUAL'; end if;
  raise notice 'AGENDA_IMPORTACAO_RLS_ISOLADA_OK';
  dados := jsonb_build_object('origem',origem,'ref',alvo,'revisaoDeploy',revisao,'revisao','evento-v1','revisaoLocal','evento-v0','inscricaoId',registro,
    'exclusaoEspelho',true);
  set local role ffcmapp_agenda_importacao_executor;
  foreach comando in array array['evidencias','registrar','conectar','credencial','importar','atualizar'] loop
    begin
      perform identidade.agenda_importacao_piloto(u,sid,comando,dados);
      raise exception 'AGENDA_FONTE_ABRIU_SEM_EXCLUSAO';
    exception when insufficient_privilege then
      if sqlerrm <> 'AGENDA_IMPORTACAO_SEM_EXCLUSAO' then raise; end if;
    end;
  end loop;
  begin
    perform identidade.agenda_importacao_piloto(u,sid,'evidencias',dados-'origem');
    raise exception 'AGENDA_FONTE_ORIGEM_AUSENTE';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_FONTE_RECUSADA' then raise; end if;
  end;
  begin
    perform identidade.agenda_importacao_piloto(u,sid,'evidencias',dados || '{"revisaoDeploy":"anterior"}');
    raise exception 'AGENDA_FONTE_REVISAO_DIVERGENTE';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_FONTE_RECUSADA' then raise; end if;
  end;
  begin
    perform identidade.agenda_importacao_piloto(u,sid,'importar',
      (dados-'revisaoDeploy') || jsonb_build_object('revisao',revisao));
    raise exception 'AGENDA_FONTE_CONFUNDIU_REVISOES';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_FONTE_RECUSADA' then raise; end if;
  end;
  begin
    perform identidade.agenda_importacao_piloto(u,sid,'importar',dados-'revisao');
    raise exception 'AGENDA_FONTE_EVENTO_AUSENTE';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_REVISAO_RECUSADA' then raise; end if;
  end;
  reset role;
  begin
    update auth.identities set identity_data=identity_data || '{"email_verified":false}'::jsonb
      where user_id=u and provider='google';
    set local role ffcmapp_agenda_importacao_executor;
    perform identidade.agenda_importacao_piloto(u,sid,'evidencias',dados);
    raise exception 'AGENDA_FONTE_IDENTIDADE_NAO_REVALIDADA';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_IDENTIDADE_RECUSADA' then raise; end if;
  end;
  begin
    update identidade.sessao set revogada_em=clock_timestamp(),
      revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
      where session_id=sid;
    set local role ffcmapp_agenda_importacao_executor;
    perform identidade.agenda_importacao_piloto(u,sid,'evidencias',dados);
    raise exception 'AGENDA_FONTE_SESSAO';
  exception when invalid_authorization_specification then null; end;
  begin
    update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
      revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
      where id=concessao;
    set local role ffcmapp_agenda_importacao_executor;
    perform identidade.agenda_importacao_piloto(u,sid,'evidencias',dados);
    raise exception 'AGENDA_FONTE_CONCESSAO';
  exception when invalid_authorization_specification then null; end;
  -- S é o profissional fictício dedicado sem caso. P permanece elegível.
  reset role;
  if not exists (select from operacao.agenda_espelho_profissional where usuario_id=u and pendente_em is not null)
    then raise exception 'AGENDA_PILOTO_FILA_AUSENTE'; end if;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_isolar_teste(u,concessao,registro);
    raise exception 'AGENDA_PILOTO_AUTOEXCLUSAO';
  exception when insufficient_privilege then null; end;
  set local role ffcmapp_agenda_importacao_operador;
  begin
    perform identidade.agenda_importacao_isolar_teste(u,concessao,gen_random_uuid());
    raise exception 'AGENDA_PILOTO_INSCRICAO_ALHEIA';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_PILOTO_VINCULO' then raise; end if;
  end;
  reset role;
  begin
    update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
      revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',motivo_revogacao_cifrado=pg_temp.tf_env()
      where id=concessao;
    set local role ffcmapp_agenda_importacao_operador;
    perform identidade.agenda_importacao_isolar_teste(u,concessao,registro);
    raise exception 'AGENDA_PILOTO_CONCESSAO_REVOGADA';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_IDENTIDADE_RECUSADA' then raise; end if;
  end;
  begin
    insert into operacao.agenda_espelho_limpeza(usuario_id,paciente_id) values(u,gen_random_uuid());
    set local role ffcmapp_agenda_importacao_operador;
    perform identidade.agenda_importacao_isolar_teste(u,concessao,registro);
    raise exception 'AGENDA_PILOTO_SUPRIMIU_LIMPEZA';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_PILOTO_NAO_ISOLAVEL' then raise; end if;
  end;
  begin
    perform operacao.agenda_espelho_enfileirar(u,true);
    set local role ffcmapp_agenda_importacao_operador;
    perform identidade.agenda_importacao_isolar_teste(u,concessao,registro);
    raise exception 'AGENDA_PILOTO_SUPRIMIU_SUSPENSAO';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_PILOTO_NAO_ISOLAVEL' then raise; end if;
  end;
  begin
    perform operacao.agenda_espelho_reservar(u,gen_random_uuid(),'{"acao":"criar_agenda"}');
    set local role ffcmapp_agenda_importacao_operador;
    perform identidade.agenda_importacao_isolar_teste(u,concessao,registro);
    raise exception 'AGENDA_PILOTO_SUPRIMIU_DIARIO';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_PILOTO_NAO_ISOLAVEL' then raise; end if;
  end;
  set local role ffcmapp_agenda_importacao_operador;
  perform identidade.agenda_importacao_isolar_teste(u,concessao,registro);
  reset role;
  if exists (select from operacao.agenda_espelho_concessoes where usuario_id=u)
    or not exists (select from operacao.agenda_espelho_concessoes where usuario_id=outro)
    then raise exception 'AGENDA_PILOTO_SELECAO'; end if;
  -- Mesmo um gatilho que selecionou antes da exclusão não pode deixar resíduo.
  perform operacao.agenda_espelho_enfileirar(u);
  insert into operacao.agenda_espelho_item(usuario_id,origem,item_id,paciente_id)
    values(u,'turno',gen_random_uuid(),gen_random_uuid());
  if found then raise exception 'AGENDA_PILOTO_ITEM_RESIDUAL'; end if;
  set local role ffcmapp_agenda_espelho_executor;
  begin
    perform operacao.agenda_espelho_reservar(u,gen_random_uuid(),'{"acao":"criar_agenda"}');
    raise exception 'AGENDA_PILOTO_DESPACHOU';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_PILOTO_SEM_DESPACHO' then raise; end if;
  end;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_espelho_conferir_exclusao_piloto(u,concessao,registro);
    raise exception 'AGENDA_FONTE_LEITURA_DIRETA';
  exception when insufficient_privilege then null; end;
  reset role;
  select xmin into strict versao_fila from operacao.agenda_espelho_profissional where usuario_id=u;
  exclusao := jsonb_build_object('usuarioId',u,'concessaoId',concessao,'inscricaoId',registro,
    'selecao',true,'fila',true,'gatilhos',true,'cron',true,'retomada',true);
  set local role ffcmapp_agenda_importacao_owner;
  if identidade.agenda_importacao_exclusao_espelho(u,concessao,registro) is distinct from exclusao
    or identidade.agenda_importacao_exclusao_espelho(outro,concessao,registro) is not null
    or identidade.agenda_importacao_exclusao_espelho(u,gen_random_uuid(),registro) is not null
    or identidade.agenda_importacao_exclusao_espelho(u,concessao,gen_random_uuid()) is not null then
    raise exception 'AGENDA_FONTE_TRIO_DIVERGENTE';
  end if;
  set local role ffcmapp_agenda_importacao_executor;
  prova := identidade.agenda_importacao_piloto(u,sid,'evidencias',dados-'exclusaoEspelho');
  if prova->'exclusaoEspelho' is distinct from exclusao
    or prova #>> '{titular,sessao,sessaoId}' is distinct from sid::text
    or prova->>'ref' is distinct from alvo or prova->>'revisaoDeploy' is distinct from revisao then
    raise exception 'AGENDA_FONTE_EVIDENCIA_DIVERGENTE';
  end if;
  begin
    perform identidade.agenda_importacao_piloto(u,sid_outro,'evidencias',dados);
    raise exception 'AGENDA_FONTE_SESSAO_ALHEIA';
  exception when invalid_authorization_specification then
    if sqlerrm <> 'AGENDA_IMPORTACAO_SESSAO_ENCERRADA' then raise; end if;
  end;
  dados := (dados-'exclusaoEspelho') || jsonb_build_object('hash',hash_fixture,'selado','state-ficticio');
  begin
    perform identidade.agenda_importacao_piloto(u,sid,'registrar',dados || jsonb_build_object('inscricaoId',gen_random_uuid()));
    raise exception 'AGENDA_FONTE_COMANDO_INSCRICAO_ALHEIA';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_RECUSADA' then raise; end if;
  end;
  perform identidade.agenda_importacao_piloto(u,sid,'registrar',dados);
  reset role;
  if not exists (select from identidade.agenda_importacao_state
      where usuario_id=u and sessao_id=sid and inscricao_id=registro and hash=hash_fixture)
    or (select xmin from operacao.agenda_espelho_profissional where usuario_id=u) is distinct from versao_fila then
    raise exception 'AGENDA_FONTE_COMANDO_OU_FILA';
  end if;
  raise notice 'AGENDA_IMPORTACAO_FONTE_TRIO_OK';
  set local role ffcmapp_agenda_importacao_operador;
  begin
    perform identidade.agenda_importacao_revogar_teste(registro,'motivo-livre-nao-permitido');
    raise exception 'AGENDA_FONTE_MOTIVO_LIVRE';
  exception when insufficient_privilege then null; end;
  perform identidade.agenda_importacao_revogar_teste(registro,'encerramento');
  begin
    perform identidade.agenda_importacao_revogar_teste(registro,'interrupcao');
    raise exception 'AGENDA_FONTE_REVOGOU_DUAS_VEZES';
  exception when insufficient_privilege then null; end;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_piloto(u,sid,'importar',dados);
    raise exception 'AGENDA_FONTE_REABRIU';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_FONTE_RECUSADA' then raise; end if;
  end;
  -- A manutenção local segue acessível, sem devolver acesso à RPC original.
  begin
    perform identidade.agenda_importacao_piloto_interno(u,sid,'evidencias',dados);
    raise exception 'AGENDA_FONTE_INTERNA_EXPOSTA';
  exception when insufficient_privilege then null; end;
  perform identidade.agenda_importacao_piloto(u,sid,'lista_local',
    '{"inicio":"2026-12-11T00:00:00Z","fim":"2026-12-12T00:00:00Z"}');
  perform identidade.agenda_importacao_piloto(u,sid,'desconectar',null);
  reset role;
  -- Retomada após revogar. O gatilho de concessão tenta suspender a fila.
  update identidade.concessao_equipe set email_cifrado=email_cifrado where id=concessao;
  perform operacao.agenda_espelho_iniciar();
  if not exists (select from operacao.agenda_espelho_profissional where usuario_id=u
      and piloto_inscricao=registro and piloto_concessao=concessao and pendente_em is null)
    or not exists (select from operacao.agenda_espelho_profissional where usuario_id=outro and pendente_em is not null)
    or exists (select from operacao.agenda_espelho_concessoes where usuario_id=u)
    then raise exception 'AGENDA_PILOTO_RETOMADA'; end if;
  -- Há também C na fixture. Dar prioridade determinística a P no clone.
  update operacao.agenda_espelho_profissional set pendente_em='-infinity' where usuario_id=outro;
  if operacao.agenda_espelho_proximo()->>'usuario' is distinct from outro::text
    then raise exception 'AGENDA_PILOTO_OUTRO_DESPACHO'; end if;
  if (select count(*) from identidade.agenda_importacao_trilha t where inscricao_id=registro
      and t.operador=session_user::regrole::oid and instante is not null
      and (to_jsonb(t)-array['inscricao_id','acao','operador','instante','motivo'])='{}'::jsonb
      and ((acao='inscrever' and motivo='prova_ficticia') or (acao='revogar' and motivo='encerramento'))) <> 2
    or exists (select 1 from identidade.agenda_importacao_state where usuario_id=u)
    or exists (select 1 from identidade.agenda_importacao_compromisso where usuario_id=u)
    then raise exception 'AGENDA_FONTE_TRILHA'; end if;
end $$;

do $$
declare
  p uuid; sp uuid; c uuid; sc uuid; adm uuid; sa uuid;
  g text; item uuid := gen_random_uuid(); j jsonb; entrada jsonb;
  janela jsonb := '{"inicio":"2026-12-11T00:00:00Z","fim":"2026-12-12T00:00:00Z"}';
  papel text;
  piloto jsonb := jsonb_build_object('origem','https://localhost:55467','inscricaoId',gen_random_uuid());
begin
  select id,sid into p,sp from tf_ator where rotulo = 'P';
  select id,sid into c,sc from tf_ator where rotulo = 'C';
  select id,sid into adm,sa from tf_ator where rotulo = 'A';
  foreach papel in array array['anon','authenticated','service_role','ffcmapp_agenda_espelho_oauth_executor','ffcmapp_agenda_espelho_executor'] loop
    if has_table_privilege(papel,'identidade.agenda_importacao_inscricao','SELECT,INSERT,UPDATE,DELETE')
      or has_function_privilege(papel,'identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)','EXECUTE')
      or has_table_privilege(papel,'identidade.agenda_importacao_compromisso','SELECT,INSERT,UPDATE,DELETE')
      or has_function_privilege(papel,'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)','EXECUTE') then
      raise exception 'AGENDA_IMPORTACAO_GRANTS';
    end if;
  end loop;
  if has_function_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)','EXECUTE')
    or has_table_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_inscricao','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_compromisso','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_token(uuid,text,text)','EXECUTE')
    or has_column_privilege('ffcmapp_agenda_importacao_executor','vault.decrypted_secrets','decrypted_secret','SELECT') then
    raise exception 'AGENDA_IMPORTACAO_EXECUTOR';
  end if;
  insert into identidade.agenda_importacao_inscricao(id,origem,usuario_id,concessao_id,subject)
    select (piloto->>'inscricaoId')::uuid,piloto->>'origem',p,concessao_id,'subject-ficticio'
    from identidade.sessao where session_id=sp;
  begin
    insert into identidade.agenda_importacao_inscricao(origem,usuario_id,concessao_id,subject)
      select piloto->>'origem',c,concessao_id,'outro' from identidade.sessao where session_id=sc;
    raise exception 'AGENDA_IMPORTACAO_DUPLA_INSCRICAO';
  exception when unique_violation then null;
  end;
  insert into identidade.agenda_google_escrita (usuario_id,operacao_id,evento_id,acao,subject_google,estado)
    values (p,gen_random_uuid(),'eventoexportado','criar','subject-ficticio','confirmada');
  set local role ffcmapp_agenda_importacao_executor;
  perform identidade.agenda_importacao_piloto(p,sp,'registrar',piloto || jsonb_build_object('hash',repeat('a',64),'selado','ficticio'));
  begin
    perform identidade.agenda_importacao_piloto(c,sc,'consumir',piloto || jsonb_build_object('hash',repeat('a',64)));
    raise exception 'AGENDA_IMPORTACAO_STATE_ALHEIO';
  exception when insufficient_privilege then null;
  end;
  j := identidade.agenda_importacao_piloto(p,sp,'consumir',piloto || jsonb_build_object('hash',repeat('a',64)));
  g := j->>'geracao';
  if g is null or identidade.agenda_importacao_piloto(p,sp,'consumir',piloto || jsonb_build_object('hash',repeat('a',64))) is not null then
    raise exception 'AGENDA_IMPORTACAO_STATE_REUTILIZADO';
  end if;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'conectar',piloto || jsonb_build_object(
      'geracao',g,'subject','outro','refresh','recusado'));
    raise exception 'AGENDA_IMPORTACAO_SUBJECT_ALHEIO';
  exception when insufficient_privilege then null;
  end;
  perform identidade.agenda_importacao_piloto(p,sp,'conectar',piloto || jsonb_build_object(
    'geracao',g,'subject','subject-ficticio','refresh','credencial-ficticia'));
  if (identidade.agenda_importacao_piloto(p,sp,'credencial',piloto)->>'refresh') is distinct from 'credencial-ficticia' then
    raise exception 'AGENDA_IMPORTACAO_VAULT';
  end if;
  entrada := piloto || jsonb_build_object('id',item,'geracao',g,'evento','eventoficticio','revisao','v1','revisaoDeploy','isolado_v1',
    'tituloCifrado',pg_temp.tf_env(),'inicio','2026-12-11T10:00:00Z','fim','2026-12-11T11:00:00Z',
    'expira',extract(epoch from clock_timestamp() + interval '5 minutes') * 1000);
  if identidade.agenda_importacao_piloto(p,sp,'filtrar',piloto ||
    jsonb_build_object('geracao',g,'eventos',jsonb_build_array('eventoficticio','eventoexportado'))) <> '["eventoficticio"]'
  then raise exception 'AGENDA_IMPORTACAO_EXPORTACAO'; end if;
  reset role;
  update auth.sessions set not_after = clock_timestamp() where id = sp;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
    raise exception 'AGENDA_IMPORTACAO_ACEITOU_AUTH_EXPIRADO';
  exception when invalid_authorization_specification then null;
  end;
  reset role;
  update auth.sessions set not_after = null where id = sp;
  delete from auth.sessions where id = sp;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
    raise exception 'AGENDA_IMPORTACAO_ACEITOU_AUTH_AUSENTE';
  exception when invalid_authorization_specification then null;
  end;
  reset role;
  insert into auth.sessions(id,user_id) values (sp,p);
  set local role ffcmapp_agenda_importacao_executor;
  if identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens' <> '[]' then
    raise exception 'AGENDA_IMPORTACAO_GRAVOU_SEM_AUTH';
  end if;
  raise notice 'AGENDA_IMPORTACAO_AUTH_NO_ACEITE_OK';
  perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
  reset role;
  if (select revisao from identidade.agenda_importacao_compromisso where id=item and usuario_id=p)
      is distinct from 'v1' then raise exception 'AGENDA_EVENTO_REVISAO_v1'; end if;
  set local role ffcmapp_agenda_importacao_executor;
  perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada || jsonb_build_object('id',gen_random_uuid()));
  if jsonb_array_length(identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens') <> 1 then
    raise exception 'AGENDA_IMPORTACAO_DEDUPE';
  end if;
  if identidade.agenda_importacao_piloto(c,sc,'listar',janela)->'itens' <> '[]' then
    raise exception 'AGENDA_IMPORTACAO_LISTA_ALHEIA';
  end if;
  begin
    perform identidade.agenda_importacao_piloto(c,sp,'listar',janela);
    raise exception 'AGENDA_IMPORTACAO_SESSAO_ALHEIA';
  exception when invalid_authorization_specification then null;
  end;
  begin
    perform identidade.agenda_importacao_piloto(adm,sa,'listar',janela);
    raise exception 'AGENDA_IMPORTACAO_ADMIN';
  exception when insufficient_privilege then null;
  end;
  begin
    perform identidade.agenda_importacao_piloto(c,sc,'retirar',jsonb_build_object('id',item));
    raise exception 'AGENDA_IMPORTACAO_ESCRITA_ALHEIA';
  exception when insufficient_privilege then null;
  end;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'atualizar',entrada || '{"revisaoLocal":"obsoleta","revisao":"v2"}');
    raise exception 'AGENDA_IMPORTACAO_CONFLITO';
  exception when serialization_failure then null;
  end;
  perform identidade.agenda_importacao_piloto(p,sp,'atualizar',entrada || '{"revisaoLocal":"v1","revisao":"v2"}');
  reset role;
  if (select revisao from identidade.agenda_importacao_compromisso where id=item and usuario_id=p)
      is distinct from 'v2' then raise exception 'AGENDA_EVENTO_REVISAO_v2'; end if;
  set local role ffcmapp_agenda_importacao_executor;
  raise notice 'AGENDA_IMPORTACAO_REVISOES_OK';
  perform identidade.agenda_importacao_piloto(p,sp,'cancelar',entrada || '{"revisaoLocal":"v2"}');
  if identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens' <> '[]' then
    raise exception 'AGENDA_IMPORTACAO_CANCELAMENTO';
  end if;
  entrada := entrada || jsonb_build_object('id',gen_random_uuid(),'evento','eventopreservado');
  perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
  -- A subtransação restaura a inscrição antes do teste independente de desconexão.
  begin
    reset role;
    update identidade.agenda_importacao_inscricao set revogada_em=clock_timestamp() where id=(piloto->>'inscricaoId')::uuid;
    set local role ffcmapp_agenda_importacao_executor;
    begin
      perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada || jsonb_build_object('evento','revogado','id',gen_random_uuid()));
      raise exception 'AGENDA_IMPORTACAO_ACEITE_REVOGADO';
    exception when insufficient_privilege then null;
    end;
    if jsonb_array_length(identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens') <> 1 then
      raise exception 'AGENDA_IMPORTACAO_LISTA_SEM_INSCRICAO';
    end if;
    raise sqlstate 'PT062';
  exception when sqlstate 'PT062' then null;
  end;
  raise notice 'AGENDA_IMPORTACAO_INSCRICAO_UNICA_E_REVOGACAO_OK';
  perform identidade.agenda_importacao_piloto(p,sp,'desconectar','{}');
  j := identidade.agenda_importacao_piloto(p,sp,'listar',janela);
  if (j->>'conectada')::boolean or jsonb_array_length(j->'itens') <> 1 then
    raise exception 'AGENDA_IMPORTACAO_PERDA_AO_DESCONECTAR';
  end if;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
    raise exception 'AGENDA_IMPORTACAO_PREVIA_DESCONECTADA';
  exception when insufficient_privilege then null;
  end;
  reset role;
  update identidade.sessao set revogada_em = clock_timestamp(),
    revogada_por_usuario_id = adm, motivo_revogacao_cifrado = pg_temp.tf_env() where session_id = sp;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'listar',janela);
    raise exception 'AGENDA_IMPORTACAO_SESSAO_REVOGADA';
  exception when invalid_authorization_specification then null;
  end;
  reset role;
  raise notice 'AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK';
end $$;
rollback;

-- A reversão da fixture não concede EXECUTE, não conserva inscrição nem gera trilha órfã.
do $$ begin
  if exists (select 1 from identidade.agenda_importacao_inscricao where origem='https://agenda.example.test')
    or exists (select 1 from identidade.agenda_importacao_trilha)
    or has_function_privilege('ffcmapp_agenda_importacao_executor',
      'identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_importacao_executor',
      'identidade.agenda_importacao_piloto_interno(uuid,uuid,text,jsonb)','EXECUTE')
    then raise exception 'AGENDA_FONTE_REVERSAO'; end if;
  raise notice 'AGENDA_IMPORTACAO_FONTE_ADMINISTRADA_FECHADA_OK';
end $$;

-- Duas transações de aceite confirmadas com a mesma referência devem gerar uma única linha.
create extension if not exists dblink with schema extensions;
\ir agenda_importacao_sessao.sql
insert into identidade.agenda_importacao_inscricao(id,origem,usuario_id,concessao_id,subject)
  values ('7f300000-0000-4000-8000-0000000000eb','https://localhost:55467','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb','concorrente');
insert into identidade.agenda_importacao_conta (usuario_id,subject,geracao,inscricao_id)
  values ('7f000000-0000-4000-8000-0000000000eb','concorrente',123,'7f300000-0000-4000-8000-0000000000eb');

select extensions.dblink_connect('importacao_a','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');
select extensions.dblink_connect('importacao_b','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');
select extensions.dblink_exec('importacao_a','BEGIN');
select extensions.dblink_exec('importacao_a','SET LOCAL ROLE ffcmapp_agenda_importacao_executor');
select extensions.dblink_exec('importacao_b','SET ROLE ffcmapp_agenda_importacao_executor');
do $$
declare
  u uuid := '7f000000-0000-4000-8000-0000000000eb';
  s uuid := '7f100000-0000-4000-8000-0000000000eb';
  dados jsonb := jsonb_build_object('origem','https://localhost:55467','inscricaoId','7f300000-0000-4000-8000-0000000000eb','id',gen_random_uuid(),'geracao','123','evento','concorrente','revisao','v1',
    'tituloCifrado',jsonb_build_object('formato',1,'ciphertext','YQ'),
    'inicio','2026-12-11T10:00:00Z','fim','2026-12-11T11:00:00Z',
    'expira', extract(epoch from clock_timestamp() + interval '5 minutes') * 1000);
  consulta text := 'select identidade.agenda_importacao_piloto(%L,%L,%L,%L)';
begin
  perform resultado from extensions.dblink('importacao_a',format(consulta,u,s,'importar',dados)) as r(resultado jsonb);
  if extensions.dblink_send_query('importacao_b',
    format(consulta,u,s,'importar',dados || jsonb_build_object('id',gen_random_uuid()))) <> 1 then
    raise exception 'AGENDA_IMPORTACAO_CONCORRENCIA_NAO_INICIOU';
  end if;
  perform extensions.dblink_exec('importacao_a','COMMIT');
  perform resultado from extensions.dblink_get_result('importacao_b') as r(resultado jsonb);
  if (select count(*) from identidade.agenda_importacao_compromisso where usuario_id = u and evento_id = 'concorrente') <> 1 then
    raise exception 'AGENDA_IMPORTACAO_CONCORRENCIA_DUPLICOU';
  end if;
  raise notice 'AGENDA_IMPORTACAO_CONCORRENCIA_OK';
end $$;
-- Drenar o resultado assíncrono da deduplicação antes de reutilizar B.
select * from extensions.dblink_get_result('importacao_b') as r(resultado jsonb);
select extensions.dblink_exec('importacao_b','RESET ROLE');
select extensions.dblink_exec('importacao_a','SET ROLE ffcmapp_agenda_importacao_executor');
select extensions.dblink_exec('importacao_a','SET statement_timeout = ''20s''');
select extensions.dblink_exec('importacao_b','SET statement_timeout = ''20s''');

-- A importa pela RPC com a sessão Auth da fixture. B administra somente a
-- inscrição desse clone. O observador comprova a dependência entre os PIDs.
create function pg_temp.provar_revogacao_importacao(
  sessao uuid, inscricao uuid, geracao text, revogar_primeiro boolean
) returns void language plpgsql as $$
declare
  titular constant uuid := '7f000000-0000-4000-8000-0000000000eb';
  contexto jsonb := jsonb_build_object('origem','https://localhost:55467','inscricaoId',inscricao);
  evento text := case when revogar_primeiro then 'revoga-antes' else 'grava-antes' end;
  dados jsonb := contexto || jsonb_build_object('id',gen_random_uuid(),'geracao',geracao,
    'evento',evento,'revisao','v1','tituloCifrado',jsonb_build_object('formato',1,'ciphertext','YQ'),
    'inicio','2026-12-11T10:00:00Z','fim','2026-12-11T11:00:00Z',
    'expira',extract(epoch from clock_timestamp() + interval '5 minutes') * 1000);
  rpc constant text := 'select identidade.agenda_importacao_piloto(%L,%L,%L,%L)';
  aceitar text := format(rpc,titular,sessao,'importar',dados);
  revogar text := format('update identidade.agenda_importacao_inscricao set revogada_em=clock_timestamp()
    where id=%L and revogada_em is null',inscricao);
  pid_a integer;
  pid_b integer;
  aguardando integer;
  bloqueador integer;
  evidencia jsonb;
  estado text;
  limite timestamptz;
begin
  select pid into strict pid_a from extensions.dblink('importacao_a','select pg_backend_pid()') as r(pid integer);
  select pid into strict pid_b from extensions.dblink('importacao_b','select pg_backend_pid()') as r(pid integer);
  select resposta into strict evidencia from extensions.dblink('importacao_a',
    format(rpc,titular,sessao,'evidencias',contexto)) as r(resposta jsonb);
  if evidencia #>> '{conta,geracao}' is distinct from geracao
    or evidencia #>> '{inscricao,inscricaoId}' is distinct from inscricao::text
    or evidencia #>> '{sessao,sessaoId}' is distinct from sessao::text then
    raise exception 'AGENDA_IMPORTACAO_SESSAO_INICIAL_INVALIDA';
  end if;

  perform extensions.dblink_exec('importacao_a','BEGIN ISOLATION LEVEL READ COMMITTED');
  perform extensions.dblink_exec('importacao_b','BEGIN ISOLATION LEVEL READ COMMITTED');
  if revogar_primeiro then
    if extensions.dblink_exec('importacao_b',revogar) <> 'UPDATE 1' then
      raise exception 'AGENDA_IMPORTACAO_REVOGACAO_AUSENTE';
    end if;
    aguardando := pid_a;
    bloqueador := pid_b;
    if extensions.dblink_send_query('importacao_a',aceitar) <> 1 then
      raise exception 'AGENDA_IMPORTACAO_ACEITE_NAO_INICIOU';
    end if;
  else
    perform * from extensions.dblink('importacao_a',aceitar) as r(resultado jsonb);
    aguardando := pid_b;
    bloqueador := pid_a;
    if extensions.dblink_send_query('importacao_b',revogar) <> 1 then
      raise exception 'AGENDA_IMPORTACAO_REVOGACAO_NAO_INICIOU';
    end if;
  end if;

  limite := clock_timestamp() + interval '5 seconds';
  while not (bloqueador = any(pg_blocking_pids(aguardando))) loop
    if clock_timestamp() >= limite then
      raise exception 'AGENDA_IMPORTACAO_ESPERA_AUSENTE: %',evento;
    end if;
    perform pg_sleep(0.01);
  end loop;

  if not revogar_primeiro then
    perform extensions.dblink_exec('importacao_a','COMMIT');
    select resposta into strict estado from extensions.dblink_get_result('importacao_b') as r(resposta text);
    perform * from extensions.dblink_get_result('importacao_b') as r(resposta text);
    if estado <> 'UPDATE 1' then raise exception 'AGENDA_IMPORTACAO_REVOGACAO_FALHOU'; end if;
  end if;
  perform extensions.dblink_exec('importacao_b','COMMIT');
  if not exists (select 1 from identidade.agenda_importacao_inscricao i
    where i.id=inscricao and i.revogada_em is not null) then
    raise exception 'AGENDA_IMPORTACAO_REVOGACAO_NAO_EFETIVADA';
  end if;

  -- A recusa precisa vir da RPC, não de timeout, conflito ou ACL insuficiente.
  begin
    if revogar_primeiro then
      perform * from extensions.dblink_get_result('importacao_a') as r(resultado jsonb);
    else
      -- Nova transação e evento inédito para não confundir a recusa com deduplicação.
      perform * from extensions.dblink('importacao_a',format(rpc,titular,sessao,'importar',
        dados || jsonb_build_object('id',gen_random_uuid(),'evento','apos-revogacao'))) as r(resultado jsonb);
    end if;
    raise exception 'AGENDA_IMPORTACAO_GRAVOU_APOS_REVOGACAO: %',evento;
  exception when sqlstate '42501' then
    if sqlerrm <> 'AGENDA_IMPORTACAO_RECUSADA' then raise; end if;
  end;
  if revogar_primeiro then
    perform * from extensions.dblink_get_result('importacao_a') as r(resultado jsonb);
    perform extensions.dblink_exec('importacao_a','ROLLBACK');
  end if;
  if (select count(*) from identidade.agenda_importacao_compromisso
      where usuario_id=titular and evento_id='grava-antes') <> 1
    or exists (select 1 from identidade.agenda_importacao_compromisso
      where usuario_id=titular and evento_id in ('revoga-antes','apos-revogacao')) then
    raise exception 'AGENDA_IMPORTACAO_RESULTADO_INCOERENTE: %',evento;
  end if;
end $$;

select pg_temp.provar_revogacao_importacao('7f100000-0000-4000-8000-0000000000eb',
  '7f300000-0000-4000-8000-0000000000eb','123',false);

-- Segunda sessão legítima do titular. Outra inscrição e outra conta de prova,
-- sem reabrir o ID revogado. Os dois backends enxergam a fixture já confirmada.
insert into auth.sessions(id,user_id)
  values ('7f100000-0000-4000-8000-0000000000ec','7f000000-0000-4000-8000-0000000000eb');
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
  values ('7f100000-0000-4000-8000-0000000000ec','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb',1,'google_workspace');
delete from identidade.agenda_importacao_conta where usuario_id='7f000000-0000-4000-8000-0000000000eb';
insert into identidade.agenda_importacao_inscricao(id,origem,usuario_id,concessao_id,subject)
  values ('7f300000-0000-4000-8000-0000000000ec','https://localhost:55467','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb','concorrente-2');
insert into identidade.agenda_importacao_conta (usuario_id,subject,geracao,inscricao_id)
  values ('7f000000-0000-4000-8000-0000000000eb','concorrente-2',124,'7f300000-0000-4000-8000-0000000000ec');
select pg_temp.provar_revogacao_importacao('7f100000-0000-4000-8000-0000000000ec',
  '7f300000-0000-4000-8000-0000000000ec','124',true);
-- Somente no clone. Preservar a configuração anterior à fixture concorrente.
create temp table agenda_config_antes as
  select dominio_workspace,google_unico_oauth_confirmado from identidade.configuracao_auth_nativo;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
  values ('example.test',true) on conflict (singleton) do update
  set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
insert into auth.identities(provider_id,user_id,identity_data,provider)
  values ('importacao-concorrente','7f000000-0000-4000-8000-0000000000eb',
    '{"sub":"importacao-concorrente","email":"importacao-concorrente@example.test","email_verified":true,"custom_claims":{"hd":"example.test"}}','google');

-- Apenas a linha da fixture. O preparo termina antes das transações concorrentes.
begin;
-- Paciente e lote exclusivos do clone. O vínculo em disputa é criado com os gatilhos ativos.
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
  values ('7f500000-0000-4000-8000-0000000000eb','agenda-vinculo-fonte','7f000000-0000-4000-8000-0000000000eb');
insert into operacao.configuracao_lote_teste(lote_teste_id) values ('7f500000-0000-4000-8000-0000000000eb');
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id)
  select '7f400000-0000-4000-8000-0000000000eb',motivo_cifrado,usuario_id
  from identidade.concessao_equipe where id='7f200000-0000-4000-8000-0000000000eb';
delete from operacao.configuracao_lote_teste where lote_teste_id='7f500000-0000-4000-8000-0000000000eb';
select operacao.agenda_espelho_enfileirar('7f000000-0000-4000-8000-0000000000eb');
update operacao.agenda_espelho_profissional set pendente_em='-infinity'
  where usuario_id='7f000000-0000-4000-8000-0000000000eb';
-- Encerrar o estado privado da prova anterior, ligado a uma inscrição de loopback baixada.
delete from identidade.agenda_importacao_conta where usuario_id='7f000000-0000-4000-8000-0000000000eb';
commit;

create function pg_temp.esperar_piloto(espera int,dono int,diario boolean)
returns void language plpgsql as $$
declare limite timestamptz := clock_timestamp()+interval '5 seconds';
begin
  while not (dono=any(pg_blocking_pids(espera))) or (diario and not exists
      (select from pg_locks where pid=espera and not granted and locktype='advisory')) loop
    if clock_timestamp()>=limite then raise exception 'AGENDA_PILOTO_SEM_ESPERA'; end if;
    perform pg_sleep(0.01);
  end loop;
end $$;

do $$
declare
  u constant uuid := '7f000000-0000-4000-8000-0000000000eb';
  c constant uuid := '7f200000-0000-4000-8000-0000000000eb';
  s constant uuid := '7f100000-0000-4000-8000-0000000000eb';
  paciente_ficticio constant uuid := '7f400000-0000-4000-8000-0000000000eb';
  lote_ficticio constant uuid := '7f500000-0000-4000-8000-0000000000eb';
  vinculo_ficticio constant uuid := gen_random_uuid();
  vincular constant text := format(
    'insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
       select %L,%L,%L,%L,motivo_cifrado from identidade.concessao_equipe where id=%L returning id',
    vinculo_ficticio,paciente_ficticio,u,u,c);
  inscrever constant text := format(
    'select identidade.agenda_importacao_inscrever_teste(%L,%L,%L,%L,%L)',
    u,c,'https://agenda.example.test',repeat('z',20),'isolado_v1');
  a int; b int; fonte text; alterar text; limite timestamptz; inscricao uuid;
  trabalho jsonb; prova jsonb; consulta text; versao_fila xid; fonte_primeiro boolean; vinculo_retornado uuid;
  tentativa_ficticia constant uuid := gen_random_uuid();
  residuo_ficticio constant uuid := gen_random_uuid();
  reservar constant text := format('select operacao.agenda_espelho_reservar(%L,%L,%L)',
    u,tentativa_ficticia,'{"acao":"criar_agenda"}');
  iniciar constant text := 'begin isolation level read committed';
  executor constant text := 'set local role ffcmapp_agenda_espelho_executor';
  executor_importacao constant text := 'set local role ffcmapp_agenda_importacao_executor';
begin
  perform extensions.dblink_exec('importacao_a','set role ffcmapp_agenda_importacao_operador');
  perform extensions.dblink_exec('importacao_b','reset role');
  select pid into strict a from extensions.dblink('importacao_a','select pg_backend_pid()') as r(pid int);
  select pid into strict b from extensions.dblink('importacao_b','select pg_backend_pid()') as r(pid int);
  if a=b or pg_backend_pid() in (a,b) then raise exception 'AGENDA_PILOTO_BACKENDS'; end if;

  -- Diário primeiro. B só detém a chave do diário e confirma a intenção antes da releitura.
  perform extensions.dblink_exec('importacao_b',iniciar);
  perform extensions.dblink_exec('importacao_b',executor);
  perform * from extensions.dblink('importacao_b',reservar) as r(v text);
  perform extensions.dblink_exec('importacao_a',iniciar);
  select id into strict inscricao from extensions.dblink('importacao_a',inscrever) as r(id uuid);
  if extensions.dblink_send_query('importacao_a',format(
      'select identidade.agenda_importacao_isolar_teste(%L,%L,%L)',u,c,inscricao)) <> 1
    then raise exception 'AGENDA_PILOTO_ENVIO_DIARIO'; end if;
  perform pg_temp.esperar_piloto(a,b,true);
  perform extensions.dblink_exec('importacao_b','commit');
  begin
    perform * from extensions.dblink_get_result('importacao_a') as r(v text);
    raise exception 'AGENDA_PILOTO_IGNOROU_DIARIO';
  exception when sqlstate '42501' then
    if sqlerrm <> 'AGENDA_PILOTO_NAO_ISOLAVEL' then raise; end if;
  end;
  perform * from extensions.dblink_get_result('importacao_a') as r(v text);
  perform extensions.dblink_exec('importacao_a','rollback');
  if exists (select from identidade.agenda_importacao_inscricao where id=inscricao)
    or not exists (select from operacao.agenda_espelho_profissional where usuario_id=u
      and piloto_inscricao is null and pendente_em is not null)
    or not exists (select from operacao.agenda_espelho_mutacao where usuario_id=u and tentativa=tentativa_ficticia)
    then raise exception 'AGENDA_PILOTO_ROLLBACK_DIARIO'; end if;
  -- Autocommit independente. Somente a intenção sintética nunca iniciada desta prova.
  if extensions.dblink_exec('importacao_b',format(
      'delete from operacao.agenda_espelho_mutacao where usuario_id=%L and tentativa=%L and iniciada_em is null',
      u,tentativa_ficticia)) <> 'DELETE 1' then raise exception 'AGENDA_PILOTO_BAIXA_DIARIO'; end if;
  raise notice 'AGENDA_IMPORTACAO_DIARIO_PRIMEIRO_OK';

  -- Nesta transação B só toca a fila por proximo(). Sem FOR UPDATE, A não aguardaria B.
  perform extensions.dblink_exec('importacao_b',iniciar);
  perform extensions.dblink_exec('importacao_b',executor);
  select tarefa into strict trabalho from extensions.dblink('importacao_b',
    'select operacao.agenda_espelho_proximo()') as r(tarefa jsonb);
  if trabalho is distinct from jsonb_build_object('usuario',u,'agenda',null,'acao','descansar')
    then raise exception 'AGENDA_PILOTO_DESPACHO_INESPERADO'; end if;
  perform extensions.dblink_exec('importacao_a',iniciar);
  select id into strict inscricao from extensions.dblink('importacao_a',inscrever) as r(id uuid);
  if extensions.dblink_send_query('importacao_a',format(
      'select identidade.agenda_importacao_isolar_teste(%L,%L,%L)',u,c,inscricao)) <> 1
    then raise exception 'AGENDA_PILOTO_ENVIO'; end if;
  perform pg_temp.esperar_piloto(a,b,false);
  perform extensions.dblink_exec('importacao_b','commit');
  perform * from extensions.dblink_get_result('importacao_a') as r(v text);
  if not found then raise exception 'AGENDA_PILOTO_NAO_CONCLUIU'; end if;
  perform * from extensions.dblink_get_result('importacao_a') as r(v text);

  -- A já isolou, ainda sem commit. B inicia outra transação como diário.
  perform extensions.dblink_exec('importacao_b',iniciar);
  perform extensions.dblink_exec('importacao_b',executor);
  if extensions.dblink_send_query('importacao_b',reservar) <> 1
    then raise exception 'AGENDA_PILOTO_ENVIO_RESERVA'; end if;
  perform pg_temp.esperar_piloto(b,a,true);
  perform extensions.dblink_exec('importacao_a','commit');
  begin
    perform * from extensions.dblink_get_result('importacao_b') as r(v text);
    raise exception 'AGENDA_PILOTO_DIARIO_APOS_EXCLUSAO';
  exception when sqlstate '42501' then
    if sqlerrm <> 'AGENDA_PILOTO_SEM_DESPACHO' then raise; end if;
  end;
  perform * from extensions.dblink_get_result('importacao_b') as r(v text);
  perform extensions.dblink_exec('importacao_b','rollback');
  -- Terceiro backend, sem ler estado não confirmado de A ou B.
  if not exists (select from operacao.agenda_espelho_profissional p
      join identidade.agenda_importacao_inscricao i on i.id=p.piloto_inscricao
      where p.usuario_id=u and p.piloto_concessao=c and i.id=inscricao and i.revogada_em is null
        and p.pendente_em is null and i.usuario_id=u and i.concessao_id=c)
    or exists (select from operacao.agenda_espelho_mutacao where usuario_id=u)
    or exists (select from operacao.agenda_espelho_concessoes where usuario_id=u)
    then raise exception 'AGENDA_PILOTO_COMMIT_AUSENTE'; end if;
  raise notice 'AGENDA_IMPORTACAO_DESPACHO_CONCORRENTE_OK';
  raise notice 'AGENDA_IMPORTACAO_EXCLUSAO_PRIMEIRO_OK';

  consulta := format('select identidade.agenda_importacao_piloto(%L,%L,%L,%L)',
    u,s,'evidencias',jsonb_build_object('origem','https://agenda.example.test','ref',repeat('z',20),
      'revisaoDeploy','isolado_v1'));
  select xmin into strict versao_fila from operacao.agenda_espelho_profissional where usuario_id=u;
  -- Fila primeiro: B só trava a linha. Depois da leitura, A precisa manter a
  -- mesma linha travada até o commit, inclusive contra o upsert de retomada.
  perform extensions.dblink_exec('importacao_b',iniciar);
  perform * from extensions.dblink('importacao_b',format(
    'select usuario_id from operacao.agenda_espelho_profissional where usuario_id=%L for update',u)) as r(id uuid);
  perform extensions.dblink_exec('importacao_a',iniciar);
  perform extensions.dblink_exec('importacao_a',executor_importacao);
  if extensions.dblink_send_query('importacao_a',consulta) <> 1 then raise exception 'AGENDA_FONTE_ENVIO_FILA'; end if;
  perform pg_temp.esperar_piloto(a,b,false);
  perform extensions.dblink_exec('importacao_b','rollback');
  select resposta into strict prova from extensions.dblink_get_result('importacao_a') as r(resposta jsonb);
  perform * from extensions.dblink_get_result('importacao_a') as r(resposta jsonb);
  if prova #>> '{exclusaoEspelho,inscricaoId}' is distinct from inscricao::text then
    raise exception 'AGENDA_FONTE_TRIO_APOS_COMMIT';
  end if;
  perform extensions.dblink_exec('importacao_b',iniciar);
  if extensions.dblink_send_query('importacao_b',format('select operacao.agenda_espelho_enfileirar(%L,true)',u)) <> 1 then
    raise exception 'AGENDA_FONTE_ENVIO_RETOMADA';
  end if;
  perform pg_temp.esperar_piloto(b,a,false);
  perform extensions.dblink_exec('importacao_a','commit');
  perform * from extensions.dblink_get_result('importacao_b') as r(v text);
  perform * from extensions.dblink_get_result('importacao_b') as r(v text);
  perform extensions.dblink_exec('importacao_b','rollback');

  -- B mantém só a chave do diário. Enquanto A espera, o observador confirma
  -- que A já trava a fila. B confirma um resíduo sintético do clone durante
  -- a espera, que deve aparecer no novo snapshot da fonte.
  perform extensions.dblink_exec('importacao_b',iniciar);
  perform * from extensions.dblink('importacao_b',format(
    'select pg_advisory_xact_lock(hashtextextended(%L,0))','agenda.diario.'||u::text)) as r(v text);
  perform extensions.dblink_exec('importacao_a',iniciar);
  perform extensions.dblink_exec('importacao_a',executor_importacao);
  if extensions.dblink_send_query('importacao_a',consulta) <> 1 then raise exception 'AGENDA_FONTE_ENVIO_RELEITURA'; end if;
  perform pg_temp.esperar_piloto(a,b,true);
  begin
    perform from operacao.agenda_espelho_profissional where usuario_id=u for update nowait;
    raise exception 'AGENDA_FONTE_ORDEM_FILA_DIARIO';
  exception when lock_not_available then null; end;
  if extensions.dblink_exec('importacao_b',format(
      'insert into operacao.agenda_espelho_criacao_abandonada(usuario_id,tentativa) values (%L,%L)',
      u,residuo_ficticio)) <> 'INSERT 0 1' then raise exception 'AGENDA_FONTE_RESIDUO_AUSENTE'; end if;
  perform extensions.dblink_exec('importacao_b','commit');
  begin
    perform * from extensions.dblink_get_result('importacao_a') as r(resposta jsonb);
    raise exception 'AGENDA_FONTE_SEM_RELEITURA';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_IMPORTACAO_SEM_EXCLUSAO' then raise; end if;
  end;
  perform * from extensions.dblink_get_result('importacao_a') as r(resposta jsonb);
  perform extensions.dblink_exec('importacao_a','rollback');
  if extensions.dblink_exec('importacao_b',format(
      'delete from operacao.agenda_espelho_criacao_abandonada where usuario_id=%L and tentativa=%L',
      u,residuo_ficticio)) <> 'DELETE 1' then raise exception 'AGENDA_FONTE_RESIDUO_NAO_LIMPO'; end if;

  -- Vínculo primeiro: o INSERT com gatilho trava a fila, confirma e torna a
  -- decisão inválida. Fonte primeiro: o mesmo INSERT aguarda A; só depois
  -- confirma, e uma nova chamada autenticada deve perceber o vínculo.
  foreach fonte_primeiro in array array[false,true] loop
    perform extensions.dblink_exec('importacao_a',iniciar);
    perform extensions.dblink_exec('importacao_a',executor_importacao);
    perform extensions.dblink_exec('importacao_b',iniciar);
    if fonte_primeiro then
      select resposta into strict prova from extensions.dblink('importacao_a',consulta) as r(resposta jsonb);
      if prova #>> '{exclusaoEspelho,inscricaoId}' is distinct from inscricao::text then
        raise exception 'AGENDA_FONTE_VINCULO_CONTROLE';
      end if;
      if extensions.dblink_send_query('importacao_b',vincular) <> 1 then raise exception 'AGENDA_FONTE_ENVIO_VINCULO'; end if;
      perform pg_temp.esperar_piloto(b,a,false);
      perform extensions.dblink_exec('importacao_a','commit');
      select id into strict vinculo_retornado from extensions.dblink_get_result('importacao_b') as r(id uuid);
      perform * from extensions.dblink_get_result('importacao_b') as r(id uuid);
    else
      select id into strict vinculo_retornado from extensions.dblink('importacao_b',vincular) as r(id uuid);
      if extensions.dblink_send_query('importacao_a',consulta) <> 1 then raise exception 'AGENDA_VINCULO_ENVIO_FONTE'; end if;
      perform pg_temp.esperar_piloto(a,b,false);
    end if;
    if vinculo_retornado is distinct from vinculo_ficticio
      or exists (select from cadastro.acesso_paciente where id=vinculo_ficticio) then
      raise exception 'AGENDA_FONTE_VINCULO_ANTES_DO_COMMIT';
    end if;
    perform extensions.dblink_exec('importacao_b','commit');
    if not exists (select from cadastro.acesso_paciente where id=vinculo_ficticio
      and usuario_id=u and paciente_id=paciente_ficticio and revogada_em is null) then
      raise exception 'AGENDA_FONTE_VINCULO_NAO_CONFIRMADO';
    end if;
    if fonte_primeiro then
      perform extensions.dblink_exec('importacao_a',iniciar);
      perform extensions.dblink_exec('importacao_a',executor_importacao);
    end if;
    begin
      if fonte_primeiro then
        perform * from extensions.dblink('importacao_a',consulta) as r(resposta jsonb);
      else
        perform * from extensions.dblink_get_result('importacao_a') as r(resposta jsonb);
      end if;
      raise exception 'AGENDA_FONTE_COM_VINCULO: fonte_primeiro=%',fonte_primeiro;
    exception when insufficient_privilege then
      if sqlerrm <> 'AGENDA_IMPORTACAO_SEM_EXCLUSAO' then raise; end if;
    end;
    if not fonte_primeiro then
      perform * from extensions.dblink_get_result('importacao_a') as r(resposta jsonb);
    end if;
    perform extensions.dblink_exec('importacao_a','rollback');
    if extensions.dblink_exec('importacao_b',format(
        'delete from cadastro.acesso_paciente where id=%L and usuario_id=%L and paciente_id=%L',
        vinculo_ficticio,u,paciente_ficticio)) <> 'DELETE 1' then raise exception 'AGENDA_FONTE_VINCULO_NAO_LIMPO'; end if;
    if exists (select from cadastro.acesso_paciente where id=vinculo_ficticio)
      or exists (select from operacao.agenda_espelho_limpeza where usuario_id=u and paciente_id=paciente_ficticio) then
      raise exception 'AGENDA_FONTE_VINCULO_RESIDUAL';
    end if;
  end loop;

  -- Fonte primeiro: o executor institucional só tenta reservar no diário,
  -- aguarda a advisory da fonte e recusa depois que A confirma.
  perform extensions.dblink_exec('importacao_a',iniciar);
  perform extensions.dblink_exec('importacao_a',executor_importacao);
  select resposta into strict prova from extensions.dblink('importacao_a',consulta) as r(resposta jsonb);
  if prova #>> '{exclusaoEspelho,inscricaoId}' is distinct from inscricao::text then
    raise exception 'AGENDA_FONTE_DIARIO_CONTROLE';
  end if;
  perform extensions.dblink_exec('importacao_b',iniciar);
  perform extensions.dblink_exec('importacao_b',executor);
  if extensions.dblink_send_query('importacao_b',reservar) <> 1 then raise exception 'AGENDA_FONTE_ENVIO_RESERVA'; end if;
  perform pg_temp.esperar_piloto(b,a,true);
  perform extensions.dblink_exec('importacao_a','commit');
  begin
    perform * from extensions.dblink_get_result('importacao_b') as r(v text);
    raise exception 'AGENDA_FONTE_DIARIO_ACEITO';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_PILOTO_SEM_DESPACHO' then raise; end if;
  end;
  perform * from extensions.dblink_get_result('importacao_b') as r(v text);
  perform extensions.dblink_exec('importacao_b','rollback');
  if exists (select from operacao.agenda_espelho_mutacao where usuario_id=u or tentativa=tentativa_ficticia)
    then raise exception 'AGENDA_FONTE_DIARIO_RESIDUAL'; end if;

  perform extensions.dblink_exec('importacao_a','begin isolation level repeatable read');
  perform extensions.dblink_exec('importacao_a',executor_importacao);
  begin
    perform * from extensions.dblink('importacao_a',consulta) as r(resposta jsonb);
    raise exception 'AGENDA_FONTE_ISOLAMENTO_ACEITO';
  exception when insufficient_privilege then
    if sqlerrm <> 'AGENDA_PILOTO_ISOLAMENTO' then raise; end if;
  end;
  perform extensions.dblink_exec('importacao_a','rollback');
  if (select xmin from operacao.agenda_espelho_profissional where usuario_id=u) is distinct from versao_fila then
    raise exception 'AGENDA_FONTE_ALTEROU_FILA';
  end if;
  delete from cadastro.paciente where id=paciente_ficticio and lote_teste_id=lote_ficticio
    and criado_por_usuario_id=u;
  if not found then raise exception 'AGENDA_FONTE_PACIENTE_NAO_LIMPO'; end if;
  delete from operacao.lote_teste where id=lote_ficticio and identificacao='agenda-vinculo-fonte'
    and responsavel_usuario_id=u;
  if not found then raise exception 'AGENDA_FONTE_LOTE_NAO_LIMPO'; end if;
  raise notice 'AGENDA_IMPORTACAO_FONTE_TRAVAS_OK';

  perform extensions.dblink_exec('importacao_a',iniciar);
  perform * from extensions.dblink('importacao_a',format(
    'select identidade.agenda_importacao_revogar_teste(%L,%L)',inscricao,'encerramento')) as r(v text);
  perform extensions.dblink_exec('importacao_a','commit');
  if not exists (select from identidade.agenda_importacao_inscricao i
      join identidade.agenda_importacao_trilha t on t.inscricao_id=i.id and t.acao='revogar'
      join operacao.agenda_espelho_profissional p on p.piloto_inscricao=i.id
      where i.id=inscricao and i.revogada_em is not null and t.motivo='encerramento'
        and p.usuario_id=u and p.piloto_concessao=c and p.pendente_em is null)
    then raise exception 'AGENDA_PILOTO_BAIXA_NAO_PERSISTIU'; end if;

  foreach fonte in array array['auth','dominio','concessao'] loop
    -- Controle positivo em A antes de cada disputa, sem conservar a inscrição.
    perform extensions.dblink_exec('importacao_a','begin');
    perform * from extensions.dblink('importacao_a',inscrever) as r(id uuid);
    perform extensions.dblink_exec('importacao_a','rollback');
    perform extensions.dblink_exec('importacao_b','begin');
    perform * from extensions.dblink('importacao_b',
      format('select id from identidade.concessao_equipe where id=%L for update',c)) as r(id uuid);
    if extensions.dblink_send_query('importacao_a',inscrever) <> 1 then raise exception 'AGENDA_FONTE_ENVIO'; end if;
    limite := clock_timestamp()+interval '5 seconds';
    while not (b=any(pg_blocking_pids(a))) loop
      if clock_timestamp()>=limite then raise exception 'AGENDA_FONTE_SEM_ESPERA %',fonte; end if;
      perform pg_sleep(0.01);
    end loop;
    alterar := case fonte
      when 'auth' then format($q$update auth.identities set identity_data=identity_data || '{"email_verified":false}'::jsonb
        where user_id=%L and provider='google'$q$,u)
      when 'dominio' then $q$update identidade.configuracao_auth_nativo set dominio_workspace='outro.test'$q$
      else format($q$update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
        revogada_por_usuario_id=%L,motivo_revogacao_cifrado=motivo_cifrado where id=%L$q$,u,c) end;
    if extensions.dblink_exec('importacao_b',alterar) <> 'UPDATE 1' then raise exception 'AGENDA_FONTE_ALTERACAO'; end if;
    perform extensions.dblink_exec('importacao_b','commit');
    begin
      perform * from extensions.dblink_get_result('importacao_a') as r(id uuid);
      raise exception 'AGENDA_FONTE_OBSOLETA %',fonte;
    exception when insufficient_privilege then
      if sqlerrm <> 'AGENDA_IMPORTACAO_IDENTIDADE_RECUSADA' then raise; end if;
    end;
    perform * from extensions.dblink_get_result('importacao_a') as r(id uuid);
    if exists (select from identidade.agenda_importacao_inscricao where usuario_id=u and revogada_em is null)
      then raise exception 'AGENDA_FONTE_VAGA_OCUPADA'; end if;
    if fonte='auth' then
      perform extensions.dblink_exec('importacao_b',format($q$update auth.identities
        set identity_data=identity_data || '{"email_verified":true}'::jsonb where user_id=%L$q$,u));
    elsif fonte='dominio' then
      perform extensions.dblink_exec('importacao_b',$q$update identidade.configuracao_auth_nativo
        set dominio_workspace='example.test'$q$);
    end if;
  end loop;
  raise notice 'AGENDA_IMPORTACAO_FONTES_CONCORRENTES_OK';
end $$;
-- A última disputa revogou a concessão original em B. Nova concessão efetiva,
-- mesmo titular e subject. O gatilho roda no commit anterior à contraprova.
begin;
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,
    usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
  select '7f200000-0000-4000-8000-0000000000ed',email_cifrado,email_hmac,perfil,metodo,'vinculada',
    usuario_id,subject_google,motivo_cifrado,now(),now()
  from identidade.concessao_equipe where id='7f200000-0000-4000-8000-0000000000eb'
    and usuario_id='7f000000-0000-4000-8000-0000000000eb' and estado='revogada';
commit;

-- Segundo profissional e reprocessamento ficam restritos à subprova descartada.
begin;
do $$
declare
  u constant uuid := '7f000000-0000-4000-8000-0000000000eb';
  anterior constant uuid := '7f200000-0000-4000-8000-0000000000eb';
  nova constant uuid := '7f200000-0000-4000-8000-0000000000ed';
  outro constant uuid := gen_random_uuid();
  trabalho jsonb;
begin
  if not exists (select from identidade.concessao_equipe c join public.usuario p on p.id=c.usuario_id
      where c.id=nova and c.usuario_id=u and c.estado='vinculada' and c.perfil='profissional'
        and p.ativo and p.perfil=c.perfil and c.metodo='google_workspace')
    then raise exception 'AGENDA_PILOTO_SEM_NOVA_CONCESSAO'; end if;
  insert into auth.users(id,email,aud,role)
    values(outro,'controle-espelho@example.test','authenticated','authenticated');
  insert into public.usuario(id,perfil) values(outro,'profissional');
  insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,
      usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
    select gen_random_uuid(),email_cifrado,md5(outro::text),perfil,metodo,'vinculada',
      outro,'controle-'||outro::text,motivo_cifrado,now(),now()
    from identidade.concessao_equipe where id=nova;
  perform operacao.agenda_espelho_iniciar();
  perform operacao.agenda_espelho_enfileirar(u,true);
  if not exists (select from operacao.agenda_espelho_profissional p
      join identidade.agenda_importacao_inscricao i on i.id=p.piloto_inscricao
      where p.usuario_id=u and p.piloto_concessao=anterior and p.pendente_em is null
        and not p.suspender and p.agenda_id is null and i.usuario_id=u and i.concessao_id=anterior
        and i.revogada_em is not null and i.alvo_ref is not null)
    or exists (select from operacao.agenda_espelho_concessoes where usuario_id=u)
    or exists (select from operacao.agenda_espelho_mutacao where usuario_id=u)
    or not exists (select from operacao.agenda_espelho_concessoes where usuario_id=outro)
    then raise exception 'AGENDA_PILOTO_RETOMADA_APOS_COMMIT'; end if;
  update operacao.agenda_espelho_profissional set pendente_em='-infinity'
    where usuario_id=outro and pendente_em is not null;
  if not found then raise exception 'AGENDA_PILOTO_CONTROLE_FORA_DA_FILA'; end if;
  set local role ffcmapp_agenda_espelho_executor;
  trabalho := operacao.agenda_espelho_proximo();
  if trabalho is distinct from jsonb_build_object('usuario',outro,'agenda',null,'acao','descansar')
    then raise exception 'AGENDA_PILOTO_OUTRO_NAO_SELECIONADO'; end if;
  raise notice 'AGENDA_IMPORTACAO_EXCLUSAO_DURAVEL_OK';
end $$;
rollback;

update identidade.configuracao_auth_nativo set dominio_workspace=a.dominio_workspace,
  google_unico_oauth_confirmado=a.google_unico_oauth_confirmado from agenda_config_antes a;
delete from identidade.configuracao_auth_nativo where not exists (select from agenda_config_antes);
delete from auth.identities where user_id='7f000000-0000-4000-8000-0000000000eb';
select extensions.dblink_disconnect('importacao_a');
select extensions.dblink_disconnect('importacao_b');
do $$ begin raise notice 'AGENDA_IMPORTACAO_REVOGACAO_CONCORRENTE_OK'; end $$;
delete from identidade.agenda_importacao_compromisso where usuario_id = '7f000000-0000-4000-8000-0000000000eb';
delete from identidade.agenda_importacao_conta where usuario_id = '7f000000-0000-4000-8000-0000000000eb';
\ir agenda_importacao_baixar_sessao.sql
-- Só após as provas e a baixa da fixture. A trilha imutável termina com o clone.
delete from operacao.agenda_espelho_profissional
  where usuario_id='7f000000-0000-4000-8000-0000000000eb'
    and piloto_concessao='7f200000-0000-4000-8000-0000000000eb'
    and piloto_inscricao is not null and pendente_em is null;
