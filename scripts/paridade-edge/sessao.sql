-- Fixture fictícia, só na pilha local: cinco pessoas, cada uma provando um ramo da sessão.
-- U1 administrador e U2 profissional vigentes; U3 sem concessão; U4 com sessão encerrada; U5 inativo.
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
-- admitida_em explícita: com o padrão (clock_timestamp na inserção), encerrada_em calculada antes
-- saía microssegundos menor e a checagem encerrada_em >= admitida_em reprovava às vezes.
insert into identidade.sessao (session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo,admitida_em,encerrada_em)
select replace(c.usuario_id::text,'10000000-','20000000-')::uuid, c.usuario_id, c.id, c.versao, 'google_workspace',
 now() - interval '1 hour',
 case when c.usuario_id='10000000-0000-4000-8000-000000000004' then now() end
from identidade.concessao_equipe c;

update auth.users set confirmation_token='', recovery_token='', email_change_token_new='', email_change='', email_change_token_current='', phone_change='', phone_change_token='', reauthentication_token=''
 where email like 'pessoa-ficticia-%';
select vault.create_secret(encode(extensions.gen_random_bytes(32),'base64'), (select referencia_hmac_email from identidade.configuracao_auth_nativo), 'fixture local fictícia');
commit;
