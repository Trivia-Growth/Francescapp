\set ON_ERROR_STOP on
\c - supabase_admin
begin;
-- O PostgreSQL de referência não roda o Auth. Só as colunas usadas pelo contrato.
alter table auth.users
  add column if not exists banned_until timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists is_sso_user boolean not null default false,
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists encrypted_password text,
  add column if not exists raw_user_meta_data jsonb,
  add column if not exists invited_at timestamptz;
select vault.create_secret(encode(decode(repeat('59',32),'hex'),'base64'),
  'ffcmapp.atestado.convite59', 'fixture');
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.convite59');
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
  select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('5a',32),'hex'),'base64'), c.referencia_hmac_email, 'fixture')
  from identidade.configuracao_auth_nativo c
  where not exists(select 1 from vault.secrets s where s.name=c.referencia_hmac_email);

create function pg_temp.convite59_transporte(entrada jsonb, operacao text, ator uuid, sessao uuid)
returns jsonb language plpgsql as $$
declare
  canonica text := entrada::text;
  dados jsonb;
  mac text;
begin
  dados := jsonb_build_object('key_id','convite59','usuario_id',ator,'session_id',sessao,
    'request_id',entrada->>'request_id','operacao',operacao,'emitido_em',clock_timestamp()-interval '1 second',
    'expira_em',clock_timestamp()+interval '20 seconds',
    'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(canonica,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
  mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||dados::text,'UTF8'),
    decode(repeat('59',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
  return jsonb_build_object('entrada',entrada||jsonb_build_object('atestado',dados||jsonb_build_object('mac',mac)),
    'entrada_canonica',canonica,'dados_canonicos',dados::text);
end $$;

do $$
declare
  admin uuid := gen_random_uuid(); familia uuid := gen_random_uuid(); conta_alheia uuid := gen_random_uuid();
  sessao_admin uuid := gen_random_uuid(); sessao_familia uuid := gen_random_uuid();
  caso uuid := gen_random_uuid(); outro_caso uuid := gen_random_uuid(); concessao uuid := gen_random_uuid();
  convite uuid := gen_random_uuid(); outro_convite uuid := gen_random_uuid();
  tentativa uuid := gen_random_uuid(); outra_tentativa uuid := gen_random_uuid();
  acesso uuid := gen_random_uuid();
  lote uuid := gen_random_uuid();
  terceira_sessao uuid := gen_random_uuid();
  sessao_alheia uuid := gen_random_uuid();
  caso_manual uuid := gen_random_uuid(); manual uuid := gen_random_uuid();
  convite_manual uuid := gen_random_uuid(); reserva_manual uuid := gen_random_uuid();
  tentativa_manual uuid := gen_random_uuid();
  caso_revogado uuid := gen_random_uuid(); acesso_revogado uuid := gen_random_uuid();
  convite_revogado uuid := gen_random_uuid(); reserva_revogada uuid := gen_random_uuid();
  preaut_cancelada uuid := gen_random_uuid();
  contexto_cancelamento uuid;
  motivo_manual jsonb := '{"formato":1,"key_id":"fixture","nonce":"n","ciphertext":"manual","tag":"t"}';
  req uuid := gen_random_uuid();
  email text := 'responsavel-ficticio@example.test'; hmac text := repeat('h',43);
  env jsonb := '{"formato":1,"key_id":"fixture","nonce":"n","ciphertext":"c","tag":"t"}';
  plano jsonb;
  entrada jsonb;
  r jsonb;
  vigente boolean;
  nova uuid := gen_random_uuid(); sessao_nova uuid := gen_random_uuid();
  convite_novo uuid := gen_random_uuid(); tentativa_nova uuid := gen_random_uuid();
begin
  if has_function_privilege('authenticated','auth_privado.destinatario_convite_familiar(text,text,uuid,uuid)','execute')
    or has_function_privilege('authenticated','auth_privado.conta_elegivel_convite_familiar(uuid,uuid,text,text,boolean)','execute')
    or has_function_privilege('authenticated','identidade.prova_convite_familiar_vigente(uuid,uuid,uuid,text)','execute')
    or not has_function_privilege('ffcmapp_vault_executor','identidade.prova_convite_familiar_vigente(uuid,uuid,uuid,text)','execute')
    or has_any_column_privilege('ffcmapp_vault_executor','identidade.convite_familiar','select')
    or has_any_column_privilege('authenticated','identidade.convite_familiar','select')
    or has_any_column_privilege('ffcmapp_ativar_familiar_owner','cadastro.acesso_paciente','insert')
    or has_schema_privilege('ffcmapp_convite_familiar_owner','api','create')
    or has_schema_privilege('ffcmapp_cancelar_preautorizacao_owner','api','create') then
    raise exception 'CONVITE59_GRANTS_INCORRETOS';
  end if;
  insert into auth.users(id,email,email_confirmed_at,aud,role,encrypted_password)
    values(admin,'gestora-ficticia@example.test',clock_timestamp(),'authenticated','authenticated','fixture'),
      (familia,email,clock_timestamp(),'authenticated','authenticated','senha-existente-fixture'),
      (conta_alheia,'outra-conta@example.test',clock_timestamp(),'authenticated','authenticated','fixture');
  insert into auth.sessions(id,user_id)
    values(sessao_admin,admin),(sessao_familia,familia),(terceira_sessao,familia),(sessao_alheia,conta_alheia);
  insert into public.usuario(id,perfil) values(admin,'administrador'),(familia,'familia'),(conta_alheia,'profissional');
  insert into auth.identities(provider_id,user_id,identity_data,provider) values('fixture59',admin,
    '{"sub":"fixture59","email":"gestora-ficticia@example.test","email_verified":true,"custom_claims":{"hd":"example.test"}}','google');
  insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
    values(concessao,env,repeat('e',43),'administrador','google_workspace','vinculada',admin,'fixture59',env,clock_timestamp());
  insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
    values(sessao_admin,admin,concessao,1,'google_workspace');
  insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
    values(lote,'fixture-convite59',admin);
  insert into operacao.configuracao_lote_teste(singleton,lote_teste_id) values(true,lote)
    on conflict(singleton) do update set lote_teste_id=excluded.lote_teste_id;
  insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id)
    values(caso,env,admin),(outro_caso,env,admin),(caso_manual,env,admin),(caso_revogado,env,admin);
  insert into identidade.convite_familiar(id,paciente_id,email_hmac,digest_entrada,email_cifrado,motivo_cifrado,
    criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,acesso_autorizado_em,motivo_acesso_cifrado,
    digest_autorizacao,tentativa_envio_id)
    values (convite,caso,hmac,'fixture-a',env,env,admin,acesso,admin,clock_timestamp(),env,'fixture',tentativa),
     (outro_convite,outro_caso,hmac,'fixture-b',env,env,admin,preaut_cancelada,admin,clock_timestamp(),env,'fixture',outra_tentativa);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated',
    'session_id',sessao_admin,'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
  entrada := jsonb_build_object('request_id',req,'convite_id',convite,'tentativa_id',tentativa,'email',email,'email_hmac',hmac);
  plano := pg_temp.convite59_transporte(entrada||jsonb_build_object('acao','vincular_prova','usuario_id',familia,
    'modo','existente','expira_em',clock_timestamp()+interval '30 minutes'),'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' then raise exception 'NAO_VINCULOU_PROVA %',r; end if;
  if not exists (select 1 from identidade.convite_familiar where id=convite and prova_usuario_id=familia
    and prova_tentativa_id=tentativa and prova_modo='existente') then raise exception 'PROVA_NAO_PERSISTIU'; end if;
  plano := pg_temp.convite59_transporte(
    jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
      'tentativa_id',gen_random_uuid(),'acao','reservar'), 'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'envio_em_andamento' then
    raise exception 'NOVO_ENVIO_ANTES_DA_CONCILIACAO %',r;
  end if;
  plano := pg_temp.convite59_transporte(
    jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
      'tentativa_id',tentativa,'acao','reservar'), 'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  if r->>'repeticao' is distinct from 'true' then raise exception 'REPLAY_REABRIU_ENVIO %',r; end if;
  set local role ffcmapp_vault_executor;
  vigente := identidade.prova_convite_familiar_vigente(convite,tentativa,familia,'existente');
  reset role;
  if vigente is distinct from true then raise exception 'TENTATIVA_ATIVA_NAO_ENCONTRADA'; end if;
  raise notice 'CONVITE59_RESERVA_REPLAY_PROVADOS';

  perform set_config('request.jwt.claims',jsonb_build_object('sub',familia,'role','authenticated',
    'session_id',sessao_familia,'amr',jsonb_build_array(jsonb_build_object('method','password')))::text,true);
  entrada := jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
    'tentativa_id',tentativa,'email_hmac',hmac,'tipo','password');
  plano := pg_temp.convite59_transporte(entrada||jsonb_build_object('convite_id',outro_convite),
    'api.ativar_convite_familiar',familia,sessao_familia);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'false' then raise exception 'CRUZAMENTO_ACEITO %',r; end if;
  update public.usuario set perfil='familia' where id=conta_alheia;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',conta_alheia,'role','authenticated',
    'session_id',sessao_alheia,'amr',jsonb_build_array(jsonb_build_object('method','password')))::text,true);
  plano := pg_temp.convite59_transporte(entrada,'api.ativar_convite_familiar',conta_alheia,sessao_alheia);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'false' then raise exception 'CONTA_ALHEIA_ACEITA %',r; end if;
  update public.usuario set perfil='profissional' where id=conta_alheia;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',familia,'role','authenticated',
    'session_id',sessao_familia,'amr',jsonb_build_array(jsonb_build_object('method','password')))::text,true);
  update identidade.convite_familiar set prova_expira_em=clock_timestamp()-interval '1 second' where id=convite;
  plano := pg_temp.convite59_transporte(entrada,'api.ativar_convite_familiar',familia,sessao_familia);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'false' then raise exception 'EXPIRADO_ACEITO %',r; end if;
  update identidade.convite_familiar set prova_expira_em=clock_timestamp()+interval '20 minutes' where id=convite;
  update public.usuario set perfil='profissional' where id=familia;
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'false' then raise exception 'TROCA_PERFIL_ACEITA %',r; end if;
  update public.usuario set perfil='familia' where id=familia;
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' or r->>'paciente_id' is distinct from caso::text
    or exists(select 1 from cadastro.acesso_paciente a where a.usuario_id=familia) then
    raise exception 'ATIVACAO_NAO_ISOLOU_CONCESSAO %',r;
  end if;
  if (select encrypted_password from auth.users where id=familia) is distinct from 'senha-existente-fixture' then
    raise exception 'SENHA_EXISTENTE_ALTERADA';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',familia,'role','authenticated',
    'session_id',terceira_sessao,'amr',jsonb_build_array(jsonb_build_object('method','password')))::text,true);
  plano := pg_temp.convite59_transporte(
    entrada,'api.ativar_convite_familiar',familia,terceira_sessao);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'false' then raise exception 'REPLAY_OUTRA_SESSAO %',r; end if;
  raise notice 'CONVITE59_CRUZAMENTO_EXPIRACAO_PERFIL_ATIVACAO_OK';

  perform set_config('request.jwt.claims',jsonb_build_object('sub',familia,'role','authenticated',
    'session_id',sessao_familia,'amr',jsonb_build_array(jsonb_build_object('method','password')))::text,true);
  update public.usuario set perfil='profissional' where id=familia;
  begin
    set local role authenticated;
    perform api.materializar_acesso_familiar_nativa(gen_random_uuid());
    reset role;
    raise exception 'VINCULO_COM_TROCA_POSTERIOR_DE_PERFIL';
  exception when insufficient_privilege then
    reset role;
  end;
  if exists(select 1 from cadastro.acesso_paciente a where a.usuario_id=familia) then
    raise exception 'VINCULO_APOS_TROCA_DE_PERFIL';
  end if;
  update public.usuario set perfil='familia' where id=familia;
  set local role authenticated;
  r := api.materializar_acesso_familiar_nativa(gen_random_uuid());
  reset role;
  if r->>'materializados' is distinct from '1'
    or not exists(select 1 from cadastro.acesso_paciente a where a.id=acesso and a.paciente_id=caso and a.usuario_id=familia)
    or exists(select 1 from cadastro.acesso_paciente a where a.paciente_id=outro_caso and a.usuario_id=familia) then
    raise exception 'VINCULO_FORA_DO_CASO %',r;
  end if;
  set local role authenticated;
  r := api.materializar_acesso_familiar_nativa(gen_random_uuid());
  reset role;
  if r->>'materializados' is distinct from '0' then raise exception 'VINCULO_DUPLICADO %',r; end if;
  -- Um vínculo manual entre a autorização e o login não muda de origem.
  insert into identidade.convite_familiar(id,paciente_id,email_hmac,digest_entrada,email_cifrado,
    motivo_cifrado,criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,
    acesso_autorizado_em,motivo_acesso_cifrado,digest_autorizacao,estado,usuario_id,ativado_em,
    ultima_tentativa_id,prova_usuario_id,prova_tentativa_id,prova_modo,prova_expira_em,prova_sessao_ativacao_id)
    values(convite_manual,caso_manual,hmac,'manual',env,env,admin,reserva_manual,admin,
      clock_timestamp(),env,'fixture','ativado',familia,clock_timestamp(),
      tentativa_manual,familia,tentativa_manual,'existente',clock_timestamp()+interval '30 minutes',sessao_familia);
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values(manual,caso_manual,familia,admin,motivo_manual);
  insert into identidade.convite_familiar(id,paciente_id,email_hmac,digest_entrada,email_cifrado,
    motivo_cifrado,criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,
    acesso_autorizado_em,motivo_acesso_cifrado,digest_autorizacao,estado,usuario_id,ativado_em)
    values(convite_revogado,caso_revogado,hmac,'historico',env,env,admin,reserva_revogada,
      admin,clock_timestamp(),env,'fixture','ativado',familia,clock_timestamp());
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,
    motivo_concessao_cifrado,revogada_em,revogado_por_usuario_id,motivo_revogacao_cifrado)
    values(acesso_revogado,caso_revogado,familia,admin,motivo_manual,clock_timestamp(),admin,env);
  set local role authenticated;
  r := api.materializar_acesso_familiar_nativa(gen_random_uuid());
  contexto_cancelamento := api.contexto_cancelamento_convite_familiar(convite_manual,gen_random_uuid());
  reset role;
  if contexto_cancelamento is not null then raise exception 'FAMILIA_LEU_CONTEXTO_ADMIN'; end if;
  if r->>'materializados' is distinct from '0' or not exists(
    select 1 from cadastro.acesso_paciente a where a.id=manual and a.revogada_em is null
      and a.concedido_por_usuario_id=admin and a.motivo_concessao_cifrado=motivo_manual
  ) then raise exception 'MATERIALIZACAO_ALTEROU_VINCULO_MANUAL %',r; end if;
  if exists(select 1 from cadastro.acesso_paciente where paciente_id=caso_revogado and revogada_em is null)
    or not exists(select 1 from cadastro.acesso_paciente where id=acesso_revogado and revogada_em is not null)
  then raise exception 'CONVITE_REATIVOU_VINCULO_MANUAL'; end if;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated',
    'session_id',sessao_admin,'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
  set local role authenticated;
  contexto_cancelamento := api.contexto_cancelamento_convite_familiar(convite_manual,gen_random_uuid());
  reset role;
  if contexto_cancelamento is distinct from reserva_manual then
    raise exception 'CANCELAMENTO_RESOLVEU_VINCULO_MANUAL';
  end if;
  entrada := jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite_manual,
    'acesso_id',manual,'motivo_cifrado',env,'chave_idempotencia','cruzado','digest_idempotencia',repeat('a',43));
  plano := pg_temp.convite59_transporte(
    entrada,'api.cancelar_preautorizacao_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.cancelar_preautorizacao_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'false' then raise exception 'CANCELAMENTO_CRUZADO_ACEITO %',r; end if;
  entrada := entrada || jsonb_build_object('acesso_id',reserva_manual,'chave_idempotencia','preservar-manual');
  plano := pg_temp.convite59_transporte(
    entrada,'api.cancelar_preautorizacao_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.cancelar_preautorizacao_familiar_privado(plano);
  reset role;
  if r->>'acessos_fechados' is distinct from '0' or not exists(
    select 1 from cadastro.acesso_paciente where id=manual and revogada_em is null
  ) then raise exception 'CANCELAMENTO_REVOGOU_MANUAL %',r; end if;
  entrada := entrada || jsonb_build_object('convite_id',outro_convite,'acesso_id',preaut_cancelada,
    'chave_idempotencia','antes-materializacao');
  plano := pg_temp.convite59_transporte(
    entrada,'api.cancelar_preautorizacao_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.cancelar_preautorizacao_familiar_privado(plano);
  reset role;
  if r->>'acessos_fechados' is distinct from '0' then raise exception 'CANCELAMENTO_PENDENTE %',r; end if;
  entrada := entrada || jsonb_build_object('convite_id',convite,'acesso_id',acesso,
    'chave_idempotencia','depois-materializacao');
  plano := pg_temp.convite59_transporte(
    entrada,'api.cancelar_preautorizacao_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.cancelar_preautorizacao_familiar_privado(plano);
  reset role;
  if r->>'acessos_fechados' is distinct from '1' or not exists(
    select 1 from cadastro.acesso_paciente where id=acesso and revogada_em is not null
      and motivo_revogacao_cifrado=env
  ) then raise exception 'CANCELAMENTO_NAO_FECHOU_ACESSO_DO_CONVITE %',r; end if;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',familia,'role','authenticated',
    'session_id',sessao_familia,'amr',jsonb_build_array(jsonb_build_object('method','password')))::text,true);
  set local role authenticated;
  r := api.materializar_acesso_familiar_nativa(gen_random_uuid());
  reset role;
  if exists(select 1 from cadastro.acesso_paciente where id=acesso and revogada_em is null)
    or not exists(select 1 from cadastro.acesso_paciente where id=manual and revogada_em is null) then
    raise exception 'REPLAY_REATIVOU_OU_REVOGOU_OUTRA_ORIGEM %',r;
  end if;

  plano := pg_temp.convite59_transporte(jsonb_build_object('request_id',gen_random_uuid(),
    'convite_id',convite,'tentativa_id',tentativa,'email_hmac',hmac,'tipo','password'),
    'api.ativar_convite_familiar',familia,sessao_familia);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'false' then raise exception 'REVOGACAO_NAO_BLOQUEOU %',r; end if;
  set local role ffcmapp_vault_executor;
  vigente := identidade.prova_convite_familiar_vigente(convite,tentativa,familia,'existente');
  reset role;
  if vigente is distinct from false then raise exception 'REVOGACAO_NAO_BLOQUEOU_PRECHECAGEM'; end if;
  raise notice 'CONVITE59_VINCULO_UNICO_REVOGACAO_GRANTS_OK';

  insert into auth.users(id,email,email_confirmed_at,aud,role,raw_user_meta_data,invited_at,encrypted_password)
    values(nova,'nova-familia@example.test',clock_timestamp(),'authenticated','authenticated',
      jsonb_build_object('convite_familiar_id',convite_novo),clock_timestamp()-interval '1 minute',
      'temporaria-do-auth-fixture');
  insert into auth.sessions(id,user_id) values(sessao_nova,nova);
  r := auth_privado.destinatario_convite_familiar(
    'nova-familia@example.test',repeat('n',43),convite_novo,outro_caso);
  if r->>'modo' is distinct from 'inelegivel' then
    raise exception 'RECUPERACAO_CONFIADA_AOS_METADADOS_AUTH';
  end if;
  insert into identidade.convite_familiar(id,paciente_id,email_hmac,digest_entrada,email_cifrado,motivo_cifrado,
    criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,acesso_autorizado_em,motivo_acesso_cifrado,
    digest_autorizacao,ultima_tentativa_id,estado,prova_usuario_id,prova_tentativa_id,prova_modo,prova_expira_em)
    values(convite_novo,outro_caso,repeat('n',43),'fixture-novo',env,env,admin,gen_random_uuid(),
      admin,clock_timestamp(),env,'fixture',tentativa_nova,'enviado',nova,tentativa_nova,'nova',
      clock_timestamp()+interval '30 minutes');
  r := auth_privado.destinatario_convite_familiar(
    'nova-familia@example.test',repeat('n',43),convite_novo,outro_caso);
  if (r->>'modo',r->>'usuario_id',r->>'retomar') is distinct from ('nova'::text,nova::text,'true'::text)
    then raise exception 'RECUPERACAO_DA_MESMA_TENTATIVA_RECUSADA'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',nova,'role','authenticated',
    'session_id',sessao_nova,'amr',jsonb_build_array(jsonb_build_object('method','otp')))::text,true);
  entrada := jsonb_build_object('request_id',gen_random_uuid(),
    'convite_id',convite_novo,'tentativa_id',tentativa_nova,'email_hmac',repeat('n',43),'tipo','invite');
  plano := pg_temp.convite59_transporte(entrada||jsonb_build_object('etapa','conferir'),
    'api.ativar_convite_familiar',nova,sessao_nova);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' or not exists(
    select 1 from identidade.convite_familiar where id=convite_novo and estado='enviado'
  ) then raise exception 'PRECHECAGEM_CONSUMIU_TENTATIVA %',r; end if;
  plano := pg_temp.convite59_transporte(entrada,'api.ativar_convite_familiar',nova,sessao_nova);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' or r->>'entrada' is distinct from 'familiar'
    or r->>'paciente_id' is distinct from outro_caso::text
    or exists (select 1 from public.usuario p where p.id=nova)
    or exists (select 1 from cadastro.acesso_paciente a where a.usuario_id=nova) then
    raise exception 'CONVITE_NOVO_INCORRETO %',r;
  end if;
  raise notice 'CONVITE59_NOVA_CONTA_SEM_PROVISIONAMENTO_OK';
end $$;
rollback;
