\set ON_ERROR_STOP on
-- 20261208800000_hmac_email_concessao_vault sobre o ESQUEMA DE PRODUÇÃO restaurado
-- (scripts/local/base-producao.sh). Dados fictícios, Vault com chaves fictícias, Auth com stand-ins.
--
-- Fase A (reparo): uma reserva interna presa, com `email_hmac` da chave HMAC geral e usuário Auth
--   já criado com o mesmo id de provisionamento, é recalculada ao reaplicar a migration; a reserva
--   cujo usuário Auth traz outro id de provisionamento não é tocada.
-- Fase B (privilégio): só `ffcmapp_vault_executor` executa a função; anon, authenticated e
--   service_role não. Ela devolve o HMAC da chave de e-mail, normaliza o e-mail e recusa entrada
--   inválida com 22023.
-- Fase C (ponta a ponta na RPC real): reserva com o HMAC da função + usuário Auth criado →
--   `api.confirmar_acesso_gerenciado` confirma (`aguardando_confirmacao_email`, usuário e
--   concessão interna gravados). Contraprova: reserva com o HMAC da chave geral é recusada
--   (`conflito`), que era o defeito em produção. A reserva reparada na fase A também confirma.
\c - supabase_admin
-- Fixtures persistentes mínimas num schema próprio (a migration tem a própria transação e o \c
-- troca de sessão, o que descartaria objetos temporários); removidas no fim.
create schema hm_teste;
insert into identidade.configuracao_auth_nativo(dominio_workspace, google_unico_oauth_confirmado)
  select 'example.test', true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace = 'example.test', google_unico_oauth_confirmado = true;
select vault.create_secret(encode(decode(repeat('41', 32), 'hex'), 'base64'), 'ffcmapp.hmac.email.v1', 'fixture hm')
  is not null where not exists(select 1 from vault.secrets where name = 'ffcmapp.hmac.email.v1');
select vault.create_secret(encode(decode(repeat('42', 32), 'hex'), 'base64'), 'ffcmapp.atestado.hm', 'fixture hm') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.hm') on conflict do nothing;

create function hm_teste.hm_hmac(email text, chave bytea) returns text language sql as $$
  select rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:hmac:v1:email-concessao:' || lower(btrim(email)), 'UTF8'),
    chave, 'sha256'), 'base64'), '+/', '-_'), '=') $$;
create function hm_teste.hm_chave_email() returns bytea language sql as $$
  select decode(d.decrypted_secret, 'base64') from vault.decrypted_secrets d
  where d.name = (select referencia_hmac_email from identidade.configuracao_auth_nativo) $$;
-- Chave HMAC geral fictícia (a de `FFCM_VAULT_HMAC_REFERENCIA`), distinta da de e-mail.
create function hm_teste.hm_chave_geral() returns bytea language sql as $$ select decode(repeat('43', 32), 'hex') $$;
create function hm_teste.hm_env() returns jsonb language sql as $$
  select '{"formato":1,"key_id":"hm","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function hm_teste.hm_auth(id uuid, email text, operacao uuid) returns void language sql as $$
  insert into auth.users(id, email, aud, role, raw_app_meta_data)
  values(id, email, 'authenticated', 'authenticated', jsonb_build_object('ffcm_provisionamento_id', operacao::text)) $$;

-- Administrador Google com sessão vigente (mesmo arranjo das demais provas *_producao).
create table hm_teste.hm_ids as select
  'a1000000-0000-4000-8000-000000000001'::uuid as adm, 'a1000000-0000-4000-8000-0000000000a1'::uuid as sid,
  'a1000000-0000-4000-8000-0000000000c1'::uuid as conc,
  'b1000000-0000-4000-8000-000000000001'::uuid as op_presa, 'b1000000-0000-4000-8000-000000000011'::uuid as u_presa,
  'b1000000-0000-4000-8000-000000000002'::uuid as op_alheia, 'b1000000-0000-4000-8000-000000000012'::uuid as u_alheia,
  'b1000000-0000-4000-8000-000000000005'::uuid as op_google, 'b1000000-0000-4000-8000-000000000006'::uuid as op_adiante,
  'b1000000-0000-4000-8000-000000000016'::uuid as u_adiante;
insert into auth.users(id, email, email_confirmed_at, aud, role)
  select adm, 'adm-hm@example.test', clock_timestamp(), 'authenticated', 'authenticated' from hm_teste.hm_ids;
insert into auth.sessions(id, user_id) select sid, adm from hm_teste.hm_ids;
insert into public.usuario(id, perfil) select adm, 'administrador' from hm_teste.hm_ids;
insert into auth.identities(provider_id, user_id, identity_data, provider)
  select 'g-hm', adm, jsonb_build_object('sub', 'g-hm', 'email', 'adm-hm@example.test', 'email_verified', true,
    'custom_claims', jsonb_build_object('hd', 'example.test')), 'google' from hm_teste.hm_ids;
insert into identidade.concessao_equipe(id, email_cifrado, email_hmac, perfil, metodo, estado, usuario_id, subject_google, motivo_cifrado, criada_em, vinculada_em)
  select conc, hm_teste.hm_env(), md5(adm::text), 'administrador', 'google_workspace', 'vinculada', adm, 'g-hm', hm_teste.hm_env(),
    clock_timestamp() - interval '1 minute', clock_timestamp() from hm_teste.hm_ids;
insert into identidade.sessao(session_id, usuario_id, concessao_id, concessao_versao_admissao, metodo)
  select sid, adm, conc, 1, 'google_workspace' from hm_teste.hm_ids;

-- Fase A: reservas presas gravadas com a chave geral, como em produção antes da correção.
select hm_teste.hm_auth(u_presa, 'Presa@Example.test', op_presa) from hm_teste.hm_ids;
select hm_teste.hm_auth(u_alheia, 'alheia@example.test', 'c1000000-0000-4000-8000-000000000099') from hm_teste.hm_ids;
insert into identidade.acesso_gerenciado(operacao_id, usuario_id, nome_cifrado, email_cifrado, motivo_cifrado, email_concessao_cifrado,
    motivo_concessao_cifrado, email_hmac, funcao, metodo, estado, criado_por_usuario_id, chave_idempotencia, digest_idempotencia)
  select op, u, hm_teste.hm_env(), hm_teste.hm_env(), hm_teste.hm_env(), hm_teste.hm_env(), hm_teste.hm_env(),
    hm_teste.hm_hmac(email, hm_teste.hm_chave_geral()), 'profissional', 'interno', 'reservado', adm, 'chave-hm-' || op, repeat('d', 43)
  from hm_teste.hm_ids, lateral (values (op_presa, u_presa, 'presa@example.test'), (op_alheia, u_alheia, 'alheia@example.test')) v(op, u, email);

-- Fora do recorte: Google aguardando login e interno já além de `reservado` (mesmo com id de
-- provisionamento coincidente) mantêm o HMAC gravado.
select hm_teste.hm_auth(u_adiante, 'adiante@example.test', op_adiante) from hm_teste.hm_ids;
insert into identidade.acesso_gerenciado(operacao_id, usuario_id, nome_cifrado, email_cifrado, motivo_cifrado, email_concessao_cifrado,
    motivo_concessao_cifrado, email_hmac, funcao, metodo, estado, criado_por_usuario_id, chave_idempotencia, digest_idempotencia)
  select op, u, hm_teste.hm_env(), hm_teste.hm_env(), hm_teste.hm_env(), hm_teste.hm_env(), hm_teste.hm_env(),
    hm_teste.hm_hmac(email, hm_teste.hm_chave_geral()), 'profissional', metodo, estado, adm, 'chave-hm-' || op, repeat('d', 43)
  from hm_teste.hm_ids, lateral (values (op_google, null::uuid, 'google@example.test', 'google_workspace', 'aguardando_google'),
    (op_adiante, u_adiante, 'adiante@example.test', 'interno', 'aguardando_confirmacao_email')) v(op, u, email, metodo, estado);

\c - postgres
\ir ../migrations/20261208800000_hmac_email_concessao_vault.sql
\c - supabase_admin

do $$
declare i hm_teste.hm_ids;
begin
  select * into i from hm_teste.hm_ids;
  if (select email_hmac from identidade.acesso_gerenciado where operacao_id = i.op_presa)
       is distinct from hm_teste.hm_hmac('presa@example.test', hm_teste.hm_chave_email()) then
    raise exception 'HM_RESERVA_PRESA_NAO_REPARADA';
  end if;
  if (select email_hmac from identidade.acesso_gerenciado where operacao_id = i.op_alheia)
       is distinct from hm_teste.hm_hmac('alheia@example.test', hm_teste.hm_chave_geral()) then
    raise exception 'HM_RESERVA_ALHEIA_ALTERADA';
  end if;
  if (select email_hmac from identidade.acesso_gerenciado where operacao_id = i.op_google)
       is distinct from hm_teste.hm_hmac('google@example.test', hm_teste.hm_chave_geral())
     or (select email_hmac from identidade.acesso_gerenciado where operacao_id = i.op_adiante)
       is distinct from hm_teste.hm_hmac('adiante@example.test', hm_teste.hm_chave_geral()) then
    raise exception 'HM_RESERVA_FORA_DO_RECORTE_ALTERADA';
  end if;
  raise notice 'HM_FASE_A_REPARO_OK';
end $$;

-- Fase B: privilégio e cálculo.
do $$
begin
  if has_function_privilege('anon', 'identidade.hmac_email_concessao_vault(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'identidade.hmac_email_concessao_vault(text)', 'EXECUTE')
     or has_function_privilege('service_role', 'identidade.hmac_email_concessao_vault(text)', 'EXECUTE')
     or has_function_privilege('public', 'identidade.hmac_email_concessao_vault(text)', 'EXECUTE')
     or not has_function_privilege('ffcmapp_vault_executor', 'identidade.hmac_email_concessao_vault(text)', 'EXECUTE')
     or (select r.rolname from pg_proc p join pg_roles r on r.oid = p.proowner
         where p.oid = 'identidade.hmac_email_concessao_vault(text)'::regprocedure) <> 'ffcmapp_email_hmac_owner'
     or not (select prosecdef from pg_proc where oid = 'identidade.hmac_email_concessao_vault(text)'::regprocedure) then
    raise exception 'HM_PRIVILEGIO_INDEVIDO';
  end if;
end $$;
create table hm_teste.hm_esperado as
  select hm_teste.hm_hmac('nova@example.test', hm_teste.hm_chave_email()) as email,
         hm_teste.hm_hmac('nova@example.test', hm_teste.hm_chave_geral()) as geral;
grant usage on schema hm_teste to ffcmapp_vault_executor, authenticated;
grant select on hm_teste.hm_esperado to ffcmapp_vault_executor;
begin;
set local role ffcmapp_vault_executor;
do $$
begin
  if identidade.hmac_email_concessao_vault(' Nova@Example.TEST ') is distinct from (select email from hm_teste.hm_esperado) then
    raise exception 'HM_HMAC_DIVERGIU';
  end if;
  begin
    perform identidade.hmac_email_concessao_vault('sem-arroba');
    raise exception 'HM_ENTRADA_INVALIDA_ACEITA';
  exception when sqlstate '22023' then null;
  end;
end $$;
rollback;
begin;
set local role authenticated;
do $$
begin
  perform identidade.hmac_email_concessao_vault('nova@example.test');
  raise exception 'HM_AUTHENTICATED_EXECUTOU';
exception when insufficient_privilege then null;
end $$;
rollback;
do $$ begin raise notice 'HM_FASE_B_PRIVILEGIO_OK'; end $$;

-- Fase C: RPC real, numa transação desfeita.
create function hm_teste.hm_rpc(acao text, e jsonb) returns jsonb language plpgsql as $$
declare i hm_teste.hm_ids; entrada jsonb; texto text; d jsonb; mac text; r jsonb; req uuid := gen_random_uuid();
begin
  select * into i from hm_teste.hm_ids;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', i.adm, 'role', 'authenticated', 'session_id', i.sid,
    'amr', jsonb_build_array(jsonb_build_object('method', 'oauth')))::text, true);
  entrada := jsonb_build_object('request_id', req) || e;
  d := jsonb_build_object('key_id', 'hm', 'usuario_id', i.adm, 'session_id', i.sid, 'request_id', req, 'operacao', acao,
    'emitido_em', clock_timestamp() - interval '1 second', 'expira_em', clock_timestamp() + interval '20 seconds',
    'digest_entrada', rtrim(translate(encode(extensions.digest(convert_to(entrada::text, 'UTF8'), 'sha256'), 'base64'), '+/', '-_'), '='));
  texto := d::text;
  mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:' || texto, 'UTF8'), decode(repeat('42', 32), 'hex'), 'sha256'),
    'base64'), '+/', '-_'), '=');
  set local role authenticated;
  r := api.acesso_gerenciado_privado(jsonb_build_object('entrada', entrada || jsonb_build_object('atestado', d || jsonb_build_object('mac', mac)),
    'entrada_canonica', entrada::text, 'dados_canonicos', texto));
  reset role;
  return r;
end $$;
create function hm_teste.hm_reserva(op uuid, u uuid, hmac text) returns jsonb language sql as $$
  select hm_teste.hm_rpc('api.reservar_acesso_gerenciado', jsonb_build_object('operacao_id', op, 'usuario_id', u,
    'nome_cifrado', hm_teste.hm_env(), 'email_cifrado', hm_teste.hm_env(), 'motivo_cifrado', hm_teste.hm_env(),
    'email_concessao_cifrado', hm_teste.hm_env(), 'motivo_concessao_cifrado', hm_teste.hm_env(), 'email_hmac', hmac,
    'funcao', 'profissional', 'metodo', 'interno', 'chave_idempotencia', 'chave-hm-' || op, 'digest_idempotencia', repeat('e', 43))) $$;
create function hm_teste.hm_confirmar(op uuid, u uuid) returns jsonb language sql as $$
  select hm_teste.hm_rpc('api.confirmar_acesso_gerenciado', jsonb_build_object('operacao_id', op, 'usuario_id', u, 'resultado_auth', 'criado')) $$;

begin;
-- A RPC só opera com o interruptor de acessos ligado (como em produção).
insert into identidade.configuracao_sistema(id, chave, valor, tipo, rotulo, exposicao)
  select gen_random_uuid(), 'ffcm.acessos.ativo', 'true', 'booleano', 'Fixture acessos', 'servidor'
  where not exists(select 1 from identidade.configuracao_sistema where chave = 'ffcm.acessos.ativo');
update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.acessos.ativo';
do $$
declare i hm_teste.hm_ids; r jsonb;
  op_nova uuid := 'b1000000-0000-4000-8000-000000000003'; u_nova uuid := 'b1000000-0000-4000-8000-000000000013';
  op_velha uuid := 'b1000000-0000-4000-8000-000000000004'; u_velha uuid := 'b1000000-0000-4000-8000-000000000014';
begin
  select * into i from hm_teste.hm_ids;
  -- Positivo: HMAC da chave de e-mail (o que o servidor passa a enviar).
  r := hm_teste.hm_reserva(op_nova, u_nova, (select email from hm_teste.hm_esperado));
  if r->>'ok' is distinct from 'true' then raise exception 'HM_RESERVA_FALHOU %', r; end if;
  perform hm_teste.hm_auth(u_nova, 'nova@example.test', op_nova);
  r := hm_teste.hm_confirmar(op_nova, u_nova);
  if r->>'ok' is distinct from 'true' or r->'dados'->>'estado' <> 'aguardando_confirmacao_email' then
    raise exception 'HM_CONFIRMACAO_POSITIVA_FALHOU %', r;
  end if;
  if not exists(select 1 from public.usuario where id = u_nova and perfil = 'profissional')
     or not exists(select 1 from identidade.concessao_equipe where id = op_nova and usuario_id = u_nova and metodo = 'interno' and estado = 'vinculada') then
    raise exception 'HM_CONTA_NAO_MATERIALIZADA';
  end if;
  -- Contraprova: HMAC da chave geral (o defeito) não confirma.
  r := hm_teste.hm_reserva(op_velha, u_velha, hm_teste.hm_hmac('velha@example.test', hm_teste.hm_chave_geral()));
  if r->>'ok' is distinct from 'true' then raise exception 'HM_RESERVA_VELHA_FALHOU %', r; end if;
  perform hm_teste.hm_auth(u_velha, 'velha@example.test', op_velha);
  r := hm_teste.hm_confirmar(op_velha, u_velha);
  if r->>'ok' is distinct from 'false' or r->'erro'->>'codigo' <> 'conflito'
     or exists(select 1 from public.usuario where id = u_velha) then
    raise exception 'HM_CONTRAPROVA_CONFIRMOU %', r;
  end if;
  -- A reserva reparada na fase A agora confirma pela reconciliação.
  r := hm_teste.hm_confirmar(i.op_presa, i.u_presa);
  if r->>'ok' is distinct from 'true' or r->'dados'->>'estado' <> 'aguardando_confirmacao_email' then
    raise exception 'HM_RESERVA_REPARADA_NAO_CONFIRMOU %', r;
  end if;
  raise notice 'HM_FASE_C_PONTA_A_PONTA_OK';
end $$;
rollback;

-- Limpeza das fixtures persistentes (nada da fase C sobrevive ao rollback).
delete from identidade.acesso_gerenciado where operacao_id in (select unnest(array[op_presa, op_alheia, op_google, op_adiante]) from hm_teste.hm_ids);
delete from identidade.sessao where session_id in (select sid from hm_teste.hm_ids);
delete from identidade.concessao_equipe where id in (select conc from hm_teste.hm_ids);
delete from public.usuario where id in (select adm from hm_teste.hm_ids);
delete from auth.identities where user_id in (select adm from hm_teste.hm_ids);
delete from auth.sessions where id in (select sid from hm_teste.hm_ids);
delete from auth.users where id in (select unnest(array[adm, u_presa, u_alheia, u_adiante]) from hm_teste.hm_ids);
delete from vault.secrets where description = 'fixture hm';
delete from identidade.referencias_atestado_vault where referencia = 'ffcmapp.atestado.hm';
drop schema hm_teste cascade;
do $$ begin raise notice 'HMAC_EMAIL_CONCESSAO_OK'; end $$;
