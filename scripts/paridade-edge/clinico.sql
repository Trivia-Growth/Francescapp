-- Fixture fictícia do lote 5 (conteúdo clínico), só na pilha local. Pessoas como em sessao.sql:
-- U1 administrador e U2 profissional vigentes; U3 sem concessão; U4 com sessão encerrada; U5
-- inativo. Pacientes P1 e P2 (60000000-...) sem conteúdo: o que existir é escrito pela prova.
-- Audiência (7.3): U2 profissional com acesso só a P1; P2 é 'outro caso', sem vínculo individual de
-- ninguém. P3 e P4 recebem as escritas da Edge e do Node, ambos com acesso vigente de U2.
-- Família por acesso gerenciado Google: U6 com fundamento em P1, U7 com fundamento revogado, U8 sem fundamento.
-- Recarregar zera o que a prova anterior escreveu nos pacientes fictícios (filhos diretos de
-- cadastro.paciente), com gatilhos desligados só nesta sessão da pilha descartável.
set session_replication_role = replica;
do $$ declare r record; begin
  delete from cadastro.diario_registro_versao
   where diario_registro_id in (select id from cadastro.diario_registro where paciente_id::text like '60000000-%');
  for r in select c.conrelid::regclass tabela, a.attname coluna from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'cadastro.paciente'::regclass loop
    execute format('delete from %s where %I::text like %L', r.tabela, r.coluna, '60000000-%');
  end loop;
  delete from cadastro.paciente where id::text like '60000000-%';
  delete from operacao.requisicao where ator_usuario_id::text like '10000000-%';
  delete from identidade.acesso_gerenciado where usuario_id::text like '10000000-%';
end $$;
set session_replication_role = origin;
begin;
insert into identidade.configuracao_auth_nativo (dominio_workspace, google_unico_oauth_confirmado)
values ('example.test', true) on conflict do nothing;
with p(n, perfil) as (values (1,'administrador'),(2,'profissional'),(3,null),(4,'profissional'),(5,'profissional'))
insert into auth.users (instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000', ('10000000-0000-4000-8000-00000000000'||n)::uuid,'authenticated','authenticated',
 'pessoa-ficticia-'||n||'@example.test', now(), '{"provider":"google","providers":["google"]}', '{}', now(), now() from p;
insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
select 'google-'||id, id, jsonb_build_object('sub','google-'||id,'email_verified',true,'email',email,
  'custom_claims',jsonb_build_object('hd','example.test')), 'google', now(), now(), now() from auth.users where email like 'pessoa-ficticia-%';
insert into auth.sessions (id,user_id,created_at,updated_at,aal)
select replace(id::text,'10000000-','20000000-')::uuid, id, now(), now(), 'aal1' from auth.users where email like 'pessoa-ficticia-%';
insert into public.usuario (id, perfil, ativo) values
 ('10000000-0000-4000-8000-000000000001','administrador',true),('10000000-0000-4000-8000-000000000002','profissional',true),
 ('10000000-0000-4000-8000-000000000004','profissional',true),('10000000-0000-4000-8000-000000000005','profissional',false);
insert into identidade.concessao_equipe (id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
select replace(id::text,'10000000-','30000000-')::uuid,
 '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb,
 'hmac-ficticio-'||id, perfil, 'google_workspace','vinculada', id, 'google-'||id,
 '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb, now()-interval '1 day', now()
from public.usuario;
insert into identidade.sessao (session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo,admitida_em,encerrada_em)
select replace(c.usuario_id::text,'10000000-','20000000-')::uuid, c.usuario_id, c.id, c.versao, 'google_workspace',
 statement_timestamp(), case when c.usuario_id='10000000-0000-4000-8000-000000000004' then statement_timestamp() end
from identidade.concessao_equipe c
where c.usuario_id in (
 '10000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000002',
 '10000000-0000-4000-8000-000000000004',
 '10000000-0000-4000-8000-000000000005'
);

-- Família (acesso gerenciado, Google Workspace). Fora dos inserts acima: família não tem
-- concessão de equipe. O HMAC do e-mail segue a fórmula de identidade.email_google_hmac_nativo.
insert into auth.users (instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000', ('10000000-0000-4000-8000-00000000000'||n)::uuid,'authenticated','authenticated',
 'pessoa-ficticia-'||n||'@example.test', now(), '{"provider":"google","providers":["google"]}', '{}', now(), now() from generate_series(6,8) n;
insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
select 'google-'||id, id, jsonb_build_object('sub','google-'||id,'email_verified',true,'email',email,
  'custom_claims',jsonb_build_object('hd','example.test')), 'google', now(), now(), now()
from auth.users where email in ('pessoa-ficticia-6@example.test','pessoa-ficticia-7@example.test','pessoa-ficticia-8@example.test');
insert into auth.sessions (id,user_id,created_at,updated_at,aal)
select replace(id::text,'10000000-','20000000-')::uuid, id, now(), now(), 'aal1'
from auth.users where email in ('pessoa-ficticia-6@example.test','pessoa-ficticia-7@example.test','pessoa-ficticia-8@example.test');
insert into public.usuario (id, perfil, ativo)
select ('10000000-0000-4000-8000-00000000000'||n)::uuid, 'familia', true from generate_series(6,8) n;
insert into identidade.sessao (session_id,usuario_id,metodo)
select ('20000000-0000-4000-8000-00000000000'||n)::uuid, ('10000000-0000-4000-8000-00000000000'||n)::uuid, 'google_workspace'
from generate_series(6,8) n;

update auth.users set confirmation_token='', recovery_token='', email_change_token_new='', email_change='', email_change_token_current='', phone_change='', phone_change_token='', reauthentication_token=''
 where email like 'pessoa-ficticia-%';
-- O gatilho de lote de teste exige configuração operacional que a pilha não tem; o paciente
-- fictício entra sem ele (só nesta sessão).
set local session_replication_role = replica;
insert into cadastro.paciente (id, nome_cifrado, criado_por_usuario_id)
select ('60000000-0000-4000-8000-00000000000'||n)::uuid,
 '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb,
 '10000000-0000-4000-8000-000000000001' from generate_series(1,4) n;
set local session_replication_role = origin;
select vault.create_secret(encode(extensions.gen_random_bytes(32),'base64'), (select referencia_hmac_email from identidade.configuracao_auth_nativo), 'fixture local fictícia');

-- Depois da chave HMAC do e-mail (acima): acesso gerenciado da família e fundamentos de acesso.
insert into identidade.acesso_gerenciado (operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,subject_google,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
select gen_random_uuid(), u.id, e.env, e.env, e.env,
 rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:hmac:v1:email-concessao:'||u.email,'UTF8'),
   decode((select decrypted_secret from vault.decrypted_secrets where name=(select referencia_hmac_email from identidade.configuracao_auth_nativo)),'base64'),'sha256'),'base64'),'+/','-_'),'='),
 'familia','google_workspace','ativo','google-'||u.id,'10000000-0000-4000-8000-000000000001','fixture-'||u.id,repeat('a',43)
from auth.users u, (select '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb env) e
where u.email in ('pessoa-ficticia-6@example.test','pessoa-ficticia-7@example.test','pessoa-ficticia-8@example.test');
insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,concedido_em,motivo_concessao_cifrado,revogado_por_usuario_id,revogada_em,motivo_revogacao_cifrado)
select gen_random_uuid(), '60000000-0000-4000-8000-000000000001', a.u::uuid, '10000000-0000-4000-8000-000000000001', now()-interval '1 day', e.env,
 case when a.revogado then '10000000-0000-4000-8000-000000000001'::uuid end, case when a.revogado then now() end, case when a.revogado then e.env end
from (values ('10000000-0000-4000-8000-000000000001',false),('10000000-0000-4000-8000-000000000002',false),('10000000-0000-4000-8000-000000000006',false),('10000000-0000-4000-8000-000000000007',true)) a(u,revogado),
 (select '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb env) e;
insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,concedido_em,motivo_concessao_cifrado)
select gen_random_uuid(), ('60000000-0000-4000-8000-00000000000'||n)::uuid, '10000000-0000-4000-8000-000000000002',
 '10000000-0000-4000-8000-000000000001', now()-interval '1 day',
 '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb
from generate_series(3,4) n;
commit;
