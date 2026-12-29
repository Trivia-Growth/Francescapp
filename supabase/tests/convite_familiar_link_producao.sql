-- [TESTE] Convite da família por link copiável (20261221100000). Roda no ensaio sobre o esquema de
-- produção, depois das migrations do convite (#348) e desta. Dados fictícios; termina em rollback.
-- Prova: grants e RLS, interruptor desligado, só Administradora, atestado, teto de 24 h, resgate
-- uniforme, regeneração invalida o anterior, revogação, expiração, cancelamento, uso único pelo
-- aceite e teto de tentativas; auditoria sem token nem digest.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
alter table auth.users
  add column if not exists banned_until timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists is_sso_user boolean not null default false,
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists encrypted_password text,
  add column if not exists raw_user_meta_data jsonb,
  add column if not exists invited_at timestamptz;
select vault.create_secret(encode(decode(repeat('6c',32),'hex'),'base64'),
  'ffcmapp.atestado.convitelink', 'fixture');
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.convitelink');
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
  select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('5a',32),'hex'),'base64'), c.referencia_hmac_email, 'fixture')
  from identidade.configuracao_auth_nativo c
  where not exists(select 1 from vault.secrets s where s.name=c.referencia_hmac_email);

create function pg_temp.link_transporte(entrada jsonb, operacao text, ator uuid, sessao uuid,
  chave text default repeat('6c',32))
returns jsonb language plpgsql as $$
declare
  canonica text := entrada::text;
  dados jsonb;
  mac text;
begin
  dados := jsonb_build_object('key_id','convitelink','usuario_id',ator,'session_id',sessao,
    'request_id',entrada->>'request_id','operacao',operacao,'emitido_em',clock_timestamp()-interval '1 second',
    'expira_em',clock_timestamp()+interval '20 seconds',
    'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(canonica,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
  mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||dados::text,'UTF8'),
    decode(chave,'hex'),'sha256'),'base64'),'+/','-_'),'=');
  return jsonb_build_object('entrada',entrada||jsonb_build_object('atestado',dados||jsonb_build_object('mac',mac)),
    'entrada_canonica',canonica,'dados_canonicos',dados::text);
end $$;

create function pg_temp.link_como(ator uuid, sessao uuid, metodo text) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated',
    'session_id',sessao,'amr',jsonb_build_array(jsonb_build_object('method',metodo)))::text,true);
$$;

create function pg_temp.link_resgatar(digest text) returns jsonb language plpgsql as $$
declare r jsonb; antes text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims','',true);
  set local role ffcmapp_vault_executor;
  r := identidade.resgatar_link_convite_familiar(digest, gen_random_uuid());
  reset role;
  perform set_config('request.jwt.claims',coalesce(antes,''),true);
  return r;
end $$;

create function pg_temp.link_digest(token text) returns text language sql as $$
  select encode(extensions.digest(convert_to(token,'UTF8'),'sha256'),'hex');
$$;

-- Exercita a mesma RPC da ficha depois do aceite, com o HMAC de concessão.
create function pg_temp.link_vincular(ator uuid, sessao uuid, caso uuid, endereco text, motivo jsonb)
returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); transporte jsonb; r jsonb; h text;
begin
  perform pg_temp.link_como(ator,sessao,'oauth');
  set local role ffcmapp_vault_executor;
  h := identidade.hmac_email_concessao_vault(endereco);
  reset role;
  transporte := pg_temp.link_transporte(jsonb_build_object('request_id',pedido,'operacao','vincular',
    'paciente_id',caso,'acesso_id',gen_random_uuid(),'motivo_cifrado',motivo,'email_hmac',h),
    'api.vinculo_familia',ator,sessao);
  set local role authenticated;
  r := api.vinculo_familia(sessao,pedido,transporte);
  reset role;
  return r;
end $$;

do $$
declare
  outro uuid := gen_random_uuid();
  admin uuid := gen_random_uuid(); familia uuid := gen_random_uuid(); cm uuid := gen_random_uuid();
  sessao_admin uuid := gen_random_uuid(); sessao_familia uuid := gen_random_uuid(); sessao_cm uuid := gen_random_uuid();
  concessao uuid := gen_random_uuid(); concessao_cm uuid := gen_random_uuid();
  caso uuid := gen_random_uuid(); convite uuid := gen_random_uuid(); acesso uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); t3 uuid := gen_random_uuid();
  lote uuid := gen_random_uuid();
  email text := 'familia-link-ficticia@example.test'; hmac text := repeat('l',43);
  env jsonb := '{"formato":1,"key_id":"fixture","nonce":"n","ciphertext":"c","tag":"t"}';
  -- Envelope fictício: a Edge cifra o ticket com chave derivada do token; o banco só o guarda.
  selo jsonb := '{"formato":1,"nonce":"nnnnnnnnnnnnnnnn","ciphertext":"cccccccccccccccccccccccc"}';
  d1 text := pg_temp.link_digest('token-ficticio-um'); d2 text := pg_temp.link_digest('token-ficticio-dois');
  d3 text := pg_temp.link_digest('token-ficticio-tres');
  r jsonb; plano jsonb; vincular jsonb; vigente boolean; i integer;
begin
  -- Grants: só o executor do cofre resgata; ninguém lê a tabela do link diretamente.
  if has_function_privilege('anon','identidade.resgatar_link_convite_familiar(text,uuid)','execute')
    or has_function_privilege('authenticated','identidade.resgatar_link_convite_familiar(text,uuid)','execute')
    or has_function_privilege('service_role','identidade.resgatar_link_convite_familiar(text,uuid)','execute')
    or not has_function_privilege('ffcmapp_vault_executor','identidade.resgatar_link_convite_familiar(text,uuid)','execute')
    or has_function_privilege('anon','api.convite_familiar_link_privado(jsonb)','execute')
    or not has_function_privilege('authenticated','api.convite_familiar_link_privado(jsonb)','execute')
    or has_table_privilege('authenticated','identidade.convite_familiar_link','select')
    or has_table_privilege('anon','identidade.convite_familiar_link','select')
    or has_table_privilege('service_role','identidade.convite_familiar_link','select')
    or has_table_privilege('ffcmapp_vault_executor','identidade.convite_familiar_link','select')
    or has_table_privilege('authenticated','operacao.convite_familiar_link_limite','select')
    or has_column_privilege('ffcmapp_convite_link_owner','identidade.convite_familiar','email_cifrado','select') then
    raise exception 'LINK_GRANTS_INCORRETOS';
  end if;

  insert into auth.users(id,email,email_confirmed_at,aud,role,encrypted_password)
    values(admin,'gestora-link@example.test',clock_timestamp(),'authenticated','authenticated','fixture'),
      (familia,email,clock_timestamp(),'authenticated','authenticated','senha-existente-fixture'),
      (cm,'cm-link@example.test',clock_timestamp(),'authenticated','authenticated','fixture');
  insert into auth.sessions(id,user_id) values(sessao_admin,admin),(sessao_familia,familia),(sessao_cm,cm);
  insert into public.usuario(id,perfil) values(admin,'administrador'),(familia,'familia'),(cm,'profissional');
  insert into auth.identities(provider_id,user_id,identity_data,provider) values
    ('fixturelink-a',admin,'{"sub":"fixturelink-a","email":"gestora-link@example.test","email_verified":true,"custom_claims":{"hd":"example.test"}}','google'),
    ('fixturelink-c',cm,'{"sub":"fixturelink-c","email":"cm-link@example.test","email_verified":true,"custom_claims":{"hd":"example.test"}}','google');
  insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
    values(concessao,env,repeat('a',43),'administrador','google_workspace','vinculada',admin,'fixturelink-a',env,
        clock_timestamp()-interval '1 minute',clock_timestamp()),
      (concessao_cm,env,repeat('c',43),'profissional','google_workspace','vinculada',cm,'fixturelink-c',env,
        clock_timestamp()-interval '1 minute',clock_timestamp());
  insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
    values(sessao_admin,admin,concessao,1,'google_workspace'),(sessao_cm,cm,concessao_cm,1,'google_workspace');
  insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values(lote,'fixture-convite-link',admin);
  insert into operacao.configuracao_lote_teste(singleton,lote_teste_id) values(true,lote)
    on conflict(singleton) do update set lote_teste_id=excluded.lote_teste_id;
  insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values(caso,env,admin);
  insert into identidade.convite_familiar(id,paciente_id,email_hmac,digest_entrada,email_cifrado,motivo_cifrado,
    criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,acesso_autorizado_em,motivo_acesso_cifrado,
    digest_autorizacao)
    values (convite,caso,hmac,'fixture-link',env,env,admin,acesso,admin,clock_timestamp(),env,'fixture');

  -- Reserva da tentativa 1 pelo fluxo existente.
  perform pg_temp.link_como(admin,sessao_admin,'oauth');
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
    'tentativa_id',t1,'acao','reservar'),'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' then raise exception 'RESERVA_T1 %',r; end if;

  vincular := jsonb_build_object('acao','vincular','convite_id',convite,'tentativa_id',t1,
    'email',email,'email_hmac',hmac,'usuario_id',familia,'modo','existente',
    'expira_em',clock_timestamp()+interval '23 hours','digest',d1,
    'prova',selo);

  -- Interruptor desligado: nada é gerado nem resgatado.
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid()),
    'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'link_desligado'
    or exists (select 1 from identidade.convite_familiar_link) then
    raise exception 'LINK_COM_INTERRUPTOR_DESLIGADO %',r;
  end if;
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.convite_familiar.link_ativo';

  -- Negativos de autorização: profissional (CM), atestado com chave errada, operação trocada.
  perform pg_temp.link_como(cm,sessao_cm,'oauth');
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid()),
    'api.convite_familiar_link',cm,sessao_cm);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'sem_permissao' then raise exception 'CM_GEROU_LINK %',r; end if;
  perform pg_temp.link_como(admin,sessao_admin,'oauth');
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid()),
    'api.convite_familiar_link',admin,sessao_admin,repeat('00',32));
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'sem_permissao' then raise exception 'ATESTADO_FALSO_ACEITO %',r; end if;
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid()),
    'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'sem_permissao' then raise exception 'OPERACAO_TROCADA_ACEITA %',r; end if;
  -- Teto de 24 h e tentativa não reservada.
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid(),
    'expira_em',clock_timestamp()+interval '25 hours'),'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'tentativa_indisponivel' then raise exception 'VALIDADE_ACIMA_DE_24H %',r; end if;
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid(),
    'tentativa_id',t2),'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'tentativa_indisponivel' then raise exception 'TENTATIVA_NAO_RESERVADA %',r; end if;
  -- Pessoa esperada: outro usuário para o mesmo e-mail não entra.
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid(),
    'usuario_id',cm),'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'tentativa_indisponivel' then raise exception 'PESSOA_TROCADA %',r; end if;
  -- O banco não aceita o ticket em claro: só o envelope cifrado com o token.
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid(),
    'prova',jsonb_build_object('convite_id',convite,'modo','existente','selo',selo)),
    'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'codigo' is distinct from 'sem_permissao' or exists (select 1 from identidade.convite_familiar_link) then
    raise exception 'TICKET_EM_CLARO_ACEITO %',r;
  end if;

  -- Geração válida.
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid()),
    'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' then raise exception 'GERAR_LINK %',r; end if;
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
    'tentativa_id',t1,'acao','concluir','enviado',true),'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' then raise exception 'CONCLUIR_T1 %',r; end if;
  if exists (select 1 from identidade.convite_familiar_link where token_digest <> d1) then
    raise exception 'DIGEST_ALTERADO';
  end if;
  r := pg_temp.link_resgatar(d1);
  if r ->> 'convite_id' is distinct from convite::text or r -> 'prova' is distinct from selo then
    raise exception 'RESGATE_VALIDO %',r;
  end if;
  if pg_temp.link_resgatar(d2) is not null or pg_temp.link_resgatar('nao-hex') is not null
    or pg_temp.link_resgatar(null) is not null then
    raise exception 'RESGATE_INVALIDO_ACEITO';
  end if;
  set local role ffcmapp_vault_executor;
  vigente := identidade.prova_convite_familiar_vigente(convite,t1,familia,'existente');
  reset role;
  if vigente is distinct from true then raise exception 'PROVA_DO_LINK_NAO_VIGENTE'; end if;
  -- Leitura direta da tabela pelo autenticado falha.
  begin
    set local role authenticated;
    perform 1 from identidade.convite_familiar_link;
    reset role;
    raise exception 'LEITURA_DIRETA_ACEITA';
  exception when insufficient_privilege then reset role;
  end;
  perform pg_temp.link_como(admin,sessao_admin,'oauth');
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'acao','listar',
    'paciente_id',caso),'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if jsonb_array_length(r->'itens') <> 1 or r #>> '{itens,0,convite_id}' is distinct from convite::text then
    raise exception 'LISTAR_LINKS %',r;
  end if;
  raise notice 'CONVITE_LINK_GERACAO_RESGATE_AUTORIZACAO_OK';

  -- Regenerar: nova tentativa sem esperar e o link anterior deixa de abrir na hora.
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
    'tentativa_id',t2,'acao','reservar'),'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' then raise exception 'RESERVA_T2 %',r; end if;
  if pg_temp.link_resgatar(d1) is not null then raise exception 'LINK_ANTERIOR_ABRE_DURANTE_REGENERACAO'; end if;
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid(),
    'tentativa_id',t2,'digest',d2),'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' then raise exception 'GERAR_LINK_T2 %',r; end if;
  if pg_temp.link_resgatar(d1) is not null or pg_temp.link_resgatar(d2) is null then
    raise exception 'REGENERACAO_NAO_INVALIDOU';
  end if;
  set local role ffcmapp_vault_executor;
  vigente := identidade.prova_convite_familiar_vigente(convite,t1,familia,'existente');
  reset role;
  if vigente then raise exception 'TENTATIVA_ANTERIOR_AINDA_VIGENTE'; end if;

  -- Revogar: o link e a tentativa saem, mesmo com a geração ainda sem conclusão.
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.convite_familiar.link_ativo';
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'acao','revogar',
    'convite_id',convite),'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.convite_familiar.link_ativo';
  if r->>'revogado' is distinct from 'true' or pg_temp.link_resgatar(d2) is not null
    or exists (select 1 from identidade.convite_familiar where id=convite
      and (prova_tentativa_id is not null or tentativa_envio_id is not null)) then
    raise exception 'REVOGAR_LINK %',r;
  end if;
  raise notice 'CONVITE_LINK_REGENERACAO_REVOGACAO_OK';

  -- Expiração.
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
    'tentativa_id',t3,'acao','reservar'),'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  plano := pg_temp.link_transporte(vincular||jsonb_build_object('request_id',gen_random_uuid(),
    'tentativa_id',t3,'digest',d3),'api.convite_familiar_link',admin,sessao_admin);
  set local role authenticated;
  r := api.convite_familiar_link_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' or pg_temp.link_resgatar(d3) is null then
    raise exception 'GERAR_LINK_T3 %',r;
  end if;
  update identidade.convite_familiar set prova_expira_em=clock_timestamp()-interval '1 second' where id=convite;
  if pg_temp.link_resgatar(d3) is not null then raise exception 'LINK_VENCIDO_ABRE'; end if;
  update identidade.convite_familiar set prova_expira_em=clock_timestamp()+interval '1 hour' where id=convite;
  -- Cancelamento da pré-autorização também fecha.
  update identidade.convite_familiar set acesso_revogado_em=clock_timestamp(), acesso_revogado_por=admin
    where id=convite;
  if pg_temp.link_resgatar(d3) is not null then raise exception 'LINK_CANCELADO_ABRE'; end if;
  update identidade.convite_familiar set acesso_revogado_em=null, acesso_revogado_por=null where id=convite;
  if pg_temp.link_resgatar(d3) is null then raise exception 'LINK_T3_DEVERIA_ABRIR'; end if;
  -- Chave do banco desligada fecha também o aceite do ticket que veio deste link (só ele).
  set local role ffcmapp_vault_executor;
  vigente := identidade.link_convite_familiar_fechado(convite,t3);
  reset role;
  if vigente then raise exception 'LINK_LIGADO_FECHADO'; end if;
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.convite_familiar.link_ativo';
  set local role ffcmapp_vault_executor;
  vigente := identidade.link_convite_familiar_fechado(convite,t3)
    and not identidade.link_convite_familiar_fechado(convite,t1);
  reset role;
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.convite_familiar.link_ativo';
  if not vigente then raise exception 'CHAVE_DESLIGADA_NAO_FECHOU_ACEITE'; end if;
  if has_function_privilege('authenticated','identidade.link_convite_familiar_fechado(uuid,uuid)','execute') then
    raise exception 'FECHADO_EXPOSTO';
  end if;

  -- Uso único: o aceite pela conta da família ativa o convite e o link não abre mais.
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
    'tentativa_id',t3,'acao','concluir','enviado',true),'api.reenvio_familiar',admin,sessao_admin);
  set local role authenticated;
  r := api.reenvio_familiar_privado(plano);
  reset role;
  perform pg_temp.link_como(familia,sessao_familia,'password');
  plano := pg_temp.link_transporte(jsonb_build_object('request_id',gen_random_uuid(),'convite_id',convite,
    'tentativa_id',t3,'email_hmac',hmac,'tipo','password'),'api.ativar_convite_familiar',familia,sessao_familia);
  set local role authenticated;
  r := api.ativar_convite_familiar_privado(plano);
  reset role;
  if r->>'ok' is distinct from 'true' then raise exception 'ACEITE_PELO_LINK %',r; end if;
  if pg_temp.link_resgatar(d3) is not null then raise exception 'LINK_USADO_ABRE'; end if;
  raise notice 'CONVITE_LINK_EXPIRACAO_CANCELAMENTO_USO_UNICO_OK';

  -- A prova do convite não dá acesso a outro caso. O vínculo exige decisão da equipe.
  insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values(outro,env,admin);
  if pg_temp.link_vincular(cm,sessao_cm,outro,email,env)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'VF_CM_SEM_ALCADA'; end if;
  set local role ffcmapp_vault_executor;
  hmac := identidade.hmac_email_concessao_vault(email);
  reset role;
  update identidade.concessao_equipe set email_hmac=hmac where id=concessao_cm;
  if pg_temp.link_vincular(admin,sessao_admin,outro,email,env)#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    then raise exception 'VF_EMAIL_EQUIPE'; end if;
  update identidade.concessao_equipe set email_hmac=repeat('c',43), usuario_id=familia where id=concessao_cm;
  if pg_temp.link_vincular(admin,sessao_admin,outro,email,env)#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    then raise exception 'VF_USUARIO_EQUIPE'; end if;
  update identidade.concessao_equipe set usuario_id=cm where id=concessao_cm;
  update auth.users set email_confirmed_at=null where id=familia;
  if pg_temp.link_vincular(admin,sessao_admin,outro,email,env)#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    then raise exception 'VF_NAO_CONFIRMADA'; end if;
  update auth.users set email_confirmed_at=now(), banned_until=now()+interval '1 day' where id=familia;
  if pg_temp.link_vincular(admin,sessao_admin,outro,email,env)#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    then raise exception 'VF_BLOQUEADA'; end if;
  update auth.users set banned_until=null, email='novo-endereco@example.test' where id=familia;
  if pg_temp.link_vincular(admin,sessao_admin,outro,email,env)#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    or exists(select 1 from cadastro.acesso_paciente where paciente_id=outro)
    then raise exception 'VF_ENDERECO_ANTIGO'; end if;
  r := pg_temp.link_vincular(admin,sessao_admin,outro,' NOVO-ENDERECO@example.test ',env);
  if r->>'repeticao' is distinct from 'false' then raise exception 'VF_CONVITE_ACEITO %',r; end if;
  if pg_temp.link_vincular(admin,sessao_admin,outro,'novo-endereco@example.test',env)#>>'{erro,codigo}'
      is distinct from 'acesso_ja_existente'
    or (select count(*) from cadastro.acesso_paciente where paciente_id=outro and usuario_id=familia
      and revogada_em is null) <> 1 then raise exception 'VF_CONVITE_DUPLICADO'; end if;
  raise notice 'VINCULO_POR_EMAIL_APOS_ACEITE_OK';

  -- Auditoria: geração, revogação e resgate registrados, sem token nem digest em lugar algum.
  if (select count(*) from auditoria.evento where tipo_objeto='convite_familiar'
      and acao in ('convite_familiar.gerar_link','convite_familiar.revogar_link','convite_familiar.resgatar_link')
      and resultado='permitido') < 5
    or not exists (select 1 from auditoria.evento where acao='convite_familiar.resgatar_link' and resultado='negado'
      and operador_restrito='convite_familiar.link' and objeto_id is null)
    or exists (select 1 from auditoria.evento e where e::text like '%'||d1||'%' or e::text like '%'||d2||'%'
      or e::text like '%token-ficticio%') then
    raise exception 'AUDITORIA_DO_LINK';
  end if;

  -- Teto de tentativas: a janela do minuto esgota e responde limite, sem dizer se o token existe.
  update operacao.convite_familiar_link_limite set janela=date_trunc('minute',clock_timestamp()), tentativas=59;
  if pg_temp.link_resgatar(d2) is not null then raise exception 'ULTIMA_DA_JANELA'; end if;
  if pg_temp.link_resgatar(d2) is distinct from '{"limite":true}'::jsonb then raise exception 'TETO_NAO_APLICADO'; end if;
  raise notice 'CONVITE_LINK_AUDITORIA_TETO_OK';
end $$;
rollback;
