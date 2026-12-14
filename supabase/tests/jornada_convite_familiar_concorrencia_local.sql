\set ON_ERROR_STOP on
\c - supabase_admin
-- Clusters descartáveis restaurados pelo runner. A fixture precisa de commit para
-- ser vista pelas duas conexões, com RPCs executadas como authenticated.
create extension if not exists dblink;
alter table auth.users
  add column if not exists banned_until timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists is_sso_user boolean not null default false,
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists encrypted_password text,
  add column if not exists raw_user_meta_data jsonb,
  add column if not exists invited_at timestamptz,
  add column if not exists raw_app_meta_data jsonb;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
  select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('5c',32),'hex'),'base64'), c.referencia_hmac_email, 'fixture')
  from identidade.configuracao_auth_nativo c
  where not exists(select 1 from vault.secrets s where s.name=c.referencia_hmac_email);
select vault.create_secret(encode(decode(repeat('5b',32),'hex'),'base64'),
  'ffcmapp.atestado.concorrencia59', 'fixture');
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.concorrencia59');

create function pg_temp.manual59(entrada jsonb, ator uuid, sessao uuid) returns jsonb
language plpgsql as $$
declare canonica text := entrada::text; dados jsonb; mac text;
begin
  dados := jsonb_build_object('key_id','concorrencia59','usuario_id',ator,'session_id',sessao,
    'request_id',entrada->>'request_id','operacao','api.vinculo_familia',
    'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds',
    'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(canonica,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
  mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||dados::text,'UTF8'),
    decode(repeat('5b',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
  return jsonb_build_object('entrada',entrada||jsonb_build_object('atestado',dados||jsonb_build_object('mac',mac)),
    'entrada_canonica',canonica,'dados_canonicos',dados::text);
end $$;

create temp table concorrencia59 (
  admin uuid default gen_random_uuid(), familia uuid default gen_random_uuid(),
  sessao_admin uuid default gen_random_uuid(), sessao_familia uuid default gen_random_uuid(),
  operacao uuid default gen_random_uuid(), concessao uuid default gen_random_uuid(),
  caso_primeiro uuid default '40000000-0000-4000-8999-000000000059',
  caso_segundo uuid default '40000000-0000-4000-8999-000000000060',
  caso_inelegivel uuid default '40000000-0000-4000-8999-000000000061',
  convite_primeiro uuid default '50000000-0000-4000-8999-000000000060',
  convite_segundo uuid default '50000000-0000-4000-8999-000000000059',
  convite_inelegivel uuid default gen_random_uuid(),
  manual uuid default gen_random_uuid(), acesso_primeiro uuid default gen_random_uuid(),
  acesso_segundo uuid default gen_random_uuid(), acesso_inelegivel uuid default gen_random_uuid(),
  req_manual uuid default gen_random_uuid(), req_materializar uuid default gen_random_uuid(),
  hmac text,
  env jsonb default '{"formato":1,"key_id":"fixture","nonce":"n","ciphertext":"convite","tag":"t"}',
  motivo_manual jsonb default '{"formato":1,"key_id":"fixture","nonce":"n","ciphertext":"manual","tag":"t"}'
);
insert into concorrencia59 default values;
do $$
declare f concorrencia59; lote uuid := gen_random_uuid();
begin
  select * into strict f from concorrencia59;
  insert into auth.users(id,email,email_confirmed_at,aud,role,encrypted_password,
    raw_app_meta_data,raw_user_meta_data,invited_at)
    values(f.admin,'admin-concorrencia@example.test',clock_timestamp(),'authenticated','authenticated','fixture','{}','{}',null),
      (f.familia,'familia-concorrencia@example.test',clock_timestamp(),'authenticated','authenticated',
       'fixture',jsonb_build_object('ffcm_provisionamento_id',f.operacao),
       jsonb_build_object('convite_familiar_id',f.convite_inelegivel),clock_timestamp()-interval '1 minute');
  insert into auth.sessions(id,user_id) values(f.sessao_admin,f.admin),(f.sessao_familia,f.familia);
  insert into public.usuario(id,perfil) values(f.admin,'administrador'),(f.familia,'familia');
  insert into auth.identities(provider_id,user_id,identity_data,provider) values('concorrencia59',f.admin,
    '{"sub":"concorrencia59","email":"admin-concorrencia@example.test","email_verified":true,"custom_claims":{"hd":"example.test"}}','google');
  insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
    values(f.concessao,f.env,repeat('g',43),'administrador','google_workspace','vinculada',f.admin,'concorrencia59',f.env,clock_timestamp());
  insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
    values(f.sessao_admin,f.admin,f.concessao,1,'google_workspace');
  f.hmac := identidade.email_auth_hmac_nativo(f.familia);
  update concorrencia59 set hmac=f.hmac;
  insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,
    email_hmac,funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
    values(f.operacao,f.familia,f.env,f.env,f.env,f.hmac,'familia','interno','ativo',f.admin,
      'concorrencia59-'||f.operacao,repeat('f',43));
  insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
    values(lote,'fixture-concorrencia59',f.admin);
  insert into operacao.configuracao_lote_teste(singleton,lote_teste_id) values(true,lote)
    on conflict(singleton) do update set lote_teste_id=excluded.lote_teste_id;
  insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id)
    values(f.caso_primeiro,f.env,f.admin),(f.caso_segundo,f.env,f.admin),(f.caso_inelegivel,f.env,f.admin);
  insert into identidade.convite_familiar(id,paciente_id,email_hmac,digest_entrada,email_cifrado,motivo_cifrado,
    criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,acesso_autorizado_em,motivo_acesso_cifrado,
    digest_autorizacao,estado,usuario_id,criado_em,ativado_em,ultima_tentativa_id,
    prova_tentativa_id,prova_usuario_id,prova_modo,prova_expira_em,prova_sessao_ativacao_id)
  select x.convite,x.paciente,f.hmac,x.convite::text,f.env,f.env,f.admin,x.acesso,f.admin,clock_timestamp(),f.env,
    'fixture','ativado',f.familia,transaction_timestamp(),clock_timestamp(),x.tentativa,
    x.tentativa,f.familia,x.modo,clock_timestamp()+interval '20 minutes',f.sessao_familia
  from (values
    (f.convite_primeiro, f.caso_primeiro, f.acesso_primeiro, 'existente',gen_random_uuid()),
    (f.convite_segundo, f.caso_segundo, f.acesso_segundo, 'existente',gen_random_uuid()),
    (f.convite_inelegivel, f.caso_inelegivel, f.acesso_inelegivel, 'nova',gen_random_uuid())
  ) x(convite,paciente,acesso,modo,tentativa);
  if not auth_privado.conta_elegivel_convite_familiar(f.familia,f.convite_inelegivel,f.hmac,'nova',true) then
    raise exception 'CONVITE59_FIXTURE_NAO_COMECOU_ELEGIVEL';
  end if;
  -- A conta foi autenticada antes. Apenas a tentativa de cadastro inicial perde o requisito.
  update auth.users set raw_user_meta_data='{}' where id=f.familia;
  if auth_privado.conta_elegivel_convite_familiar(f.familia,f.convite_inelegivel,f.hmac,'nova',true) then
    raise exception 'CONVITE59_FIXTURE_MANTEVE_ELEGIBILIDADE';
  end if;
end $$;

select dblink_connect(nome,
  format('host=%L port=%L dbname=%L user=%L application_name=%L', current_setting('unix_socket_directories'),
    current_setting('port'), current_database(), current_user,nome))
  from unnest(array['manual59','materializar59']) nome;
do $$
declare f concorrencia59; pid_manual integer; pid_familia integer; resultado jsonb;
  transporte jsonb; bloqueado boolean := false;
begin
  select * into strict f from concorrencia59;
  select p into strict pid_manual from dblink('manual59','select pg_backend_pid()') p(p integer);
  select p into strict pid_familia from dblink('materializar59','select pg_backend_pid()') p(p integer);
  perform dblink_exec('manual59','begin; set local statement_timeout = ''15s''');
  perform dblink_exec('materializar59','begin; set local statement_timeout = ''15s''');
  -- A usa apenas a trava inicial da concessão manual para observar B antes de
  -- executar a RPC real. Nenhuma escrita é simulada sob role privilegiado.
  perform dblink_exec('manual59',format(
    'do $trava$ begin perform 1 from cadastro.paciente where id=%L for update; end $trava$',f.caso_primeiro));
  perform dblink_exec('materializar59',format('set local request.jwt.claims = %L; set local role authenticated',
    jsonb_build_object('sub',f.familia,'role','authenticated','session_id',f.sessao_familia,
      'amr',jsonb_build_array(jsonb_build_object('method','password')))::text));
  perform dblink_send_query('materializar59',format('select api.materializar_acesso_familiar_nativa(%L)',f.req_materializar));
  for n in 1..250 loop
    bloqueado := pid_manual = any(pg_blocking_pids(pid_familia));
    exit when bloqueado;
    perform pg_sleep(0.02);
  end loop;
  if not bloqueado then raise exception 'CONVITE59_MATERIALIZACAO_NAO_ESPEROU'; end if;
  -- O segundo caso tem convite com ID menor. Deve ficar livre enquanto B aguarda o primeiro caso.
  perform dblink_exec('manual59',format(
    'do $trava$ begin perform 1 from cadastro.paciente where id=%L for update nowait; end $trava$',f.caso_segundo));

  transporte := pg_temp.manual59(jsonb_build_object('operacao','vincular','request_id',f.req_manual,
    'paciente_id',f.caso_primeiro,'acesso_id',f.manual,'email_hmac',f.hmac,'motivo_cifrado',f.motivo_manual),
    f.admin,f.sessao_admin);
  perform dblink_exec('manual59',format('set local request.jwt.claims = %L; set local role authenticated',
    jsonb_build_object('sub',f.admin,'role','authenticated','session_id',f.sessao_admin,
      'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text));
  select r into strict resultado from dblink('manual59',format('select api.vinculo_familia(%L,%L,%L)',
    f.sessao_admin,f.req_manual,transporte)) t(r jsonb);
  if resultado->>'acesso_id' is distinct from f.manual::text or resultado->>'repeticao' is distinct from 'false' then
    raise exception 'CONVITE59_CONCESSAO_MANUAL_FALHOU: %',resultado;
  end if;
  perform dblink_exec('manual59','commit');

  select r into strict resultado from dblink_get_result('materializar59') t(r jsonb);
  perform * from dblink_get_result('materializar59') t(r jsonb);
  if resultado->>'ok' is distinct from 'true' or resultado->>'materializados' is distinct from '1' then
    raise exception 'CONVITE59_MATERIALIZACAO_BLOQUEOU_OUTRO_CASO: %',resultado;
  end if;
  select r into strict resultado from dblink('materializar59','select api.admitir_sessao_interna_nativa(gen_random_uuid())') t(r jsonb);
  if resultado #>> '{usuario,id}' is distinct from f.familia::text
    or resultado #>> '{usuario,perfil}' is distinct from 'familia' then
    raise exception 'CONVITE59_ENTRADA_FAMILIAR_RECUSADA: %',resultado;
  end if;
  perform dblink_exec('materializar59','commit');

  if not exists (select 1 from cadastro.acesso_paciente a where a.id=f.manual
    and a.usuario_id=f.familia and a.paciente_id=f.caso_primeiro and a.revogada_em is null
    and a.concedido_por_usuario_id=f.admin and a.motivo_concessao_cifrado=f.motivo_manual)
    or exists (select 1 from cadastro.acesso_paciente a where a.id in (f.acesso_primeiro,f.acesso_inelegivel))
    or not exists (select 1 from cadastro.acesso_paciente a where a.id=f.acesso_segundo
      and a.usuario_id=f.familia and a.paciente_id=f.caso_segundo and a.revogada_em is null)
    or (select count(*) from cadastro.acesso_paciente a where a.usuario_id=f.familia and a.paciente_id=f.caso_primeiro) <> 1
  then raise exception 'CONVITE59_VINCULO_FINAL_DIVERGENTE'; end if;
  if not exists (select 1 from auditoria.evento e where e.request_id=f.req_manual
    and e.ator_usuario_id=f.admin and e.objeto_id=f.manual and e.resultado='permitido')
    or not exists (select 1 from auditoria.evento e where e.request_id=f.req_materializar
      and e.ator_usuario_id=f.familia and e.objeto_id=f.convite_inelegivel and e.resultado='negado')
    or not exists (select 1 from auditoria.evento e where e.request_id=f.req_materializar
      and e.ator_usuario_id=f.familia and e.objeto_id=f.convite_segundo and e.resultado='permitido')
  then raise exception 'CONVITE59_AUDITORIA_DIVERGENTE'; end if;
  raise notice 'CONVITE59_CONCESSAO_CONCORRENTE_OK';
  raise notice 'CONVITE59_TENTATIVA_INELEGIVEL_ISOLADA_OK';
end $$;
select dblink_disconnect('manual59'), dblink_disconnect('materializar59');
