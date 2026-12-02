-- Complemento do lote 4, aplicado DEPOIS de `fixture sessao` (pessoas 1-5 fictícias). Só zera o
-- estado de barreiras e reservas das pessoas fictícias (10000000-*), para que cada execução comece
-- com as barreiras vazias; pacientes, acessos e contatos das execuções anteriores ficam (ids da
-- semente de cada execução, sem colisão). Pilha local descartável: gatilhos desligados só nesta
-- sessão, como a limpeza da fixture comum faz.
set session_replication_role = replica;
do $$
declare tabela regclass;
begin
  for tabela in
    select c.oid::regclass from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'ator_usuario_id' and not a.attisdropped
    where n.nspname = 'operacao' and c.relkind = 'r'
  loop
    execute format('delete from %s where ator_usuario_id::text like %L', tabela, '10000000-%');
  end loop;
end $$;
-- Criar paciente exige um lote de teste aberto e configurado (gatilho
-- operacao.marcar_paciente_teste_preparado: LOTE_TESTE_NAO_CONFIGURADO). Lote fictício da pilha
-- local, responsável a pessoa 1; mantido entre execuções.
insert into operacao.lote_teste (id, identificacao, responsavel_usuario_id)
values ('40000000-0000-4000-8000-000000000004', 'paridade-edge-lote4', '10000000-0000-4000-8000-000000000001')
on conflict do nothing;
insert into operacao.configuracao_lote_teste (singleton, lote_teste_id)
values (true, '40000000-0000-4000-8000-000000000004') on conflict do nothing;
-- Pessoa 9: profissional exclusiva do lote 4. Fixtures de outros lotes concedem à pessoa 2 acesso
-- a pacientes com cifra fictícia, e a carteira dela falha fechada; a 9 só vê o que este lote
-- concede, e a carteira dela é a prova de concessão e de revogação imediata.
insert into auth.users (instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
  confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,phone_change,phone_change_token,reauthentication_token)
values ('00000000-0000-0000-0000-000000000000','10000000-0000-4000-8000-000000000009','authenticated','authenticated',
  'pessoa-ficticia-9@example.test', now(), '{"provider":"google","providers":["google"]}', '{}', now(), now(),'','','','','','','','')
on conflict do nothing;
insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
select 'google-'||id, id, jsonb_build_object('sub','google-'||id,'email_verified',true,'email',email,
  'custom_claims',jsonb_build_object('hd','example.test')), 'google', now(), now(), now()
from auth.users where id = '10000000-0000-4000-8000-000000000009' on conflict do nothing;
insert into auth.sessions (id,user_id,created_at,updated_at,aal)
values ('20000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009', now(), now(), 'aal1') on conflict do nothing;
insert into public.usuario (id, perfil, ativo) values ('10000000-0000-4000-8000-000000000009','profissional',true) on conflict do nothing;
insert into identidade.concessao_equipe (id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
values ('30000000-0000-4000-8000-000000000009',
 '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb,
 'hmac-ficticio-10000000-0000-4000-8000-000000000009','profissional','google_workspace','vinculada',
 '10000000-0000-4000-8000-000000000009','google-10000000-0000-4000-8000-000000000009',
 '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'::jsonb, now()-interval '1 day', now())
on conflict do nothing;
insert into identidade.sessao (session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
select '20000000-0000-4000-8000-000000000009','10000000-0000-4000-8000-000000000009', c.id, c.versao, 'google_workspace'
from identidade.concessao_equipe c where c.id = '30000000-0000-4000-8000-000000000009' on conflict do nothing;

-- Idempotência da criação de concessão de equipe: referência fictícia no Vault, citada por
-- FFCM_VAULT_IDEMPOTENCIA_EQUIPE_* no ambiente do roteiro. Mantida entre execuções.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'ffcmapp.cifra.fixture-idem', 'cofre local fictício')
where not exists (select 1 from vault.secrets where name = 'ffcmapp.cifra.fixture-idem');
