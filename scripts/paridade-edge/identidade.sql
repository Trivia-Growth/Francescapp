-- Complemento da fixture sessao, exclusivamente no Supabase descartável do lote 7.
begin;
insert into auth.users
  (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
   confirmation_token, recovery_token, email_change_token_new, email_change,
   email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', conta.id::uuid, 'authenticated',
  'authenticated', conta.email, extensions.crypt('senha-ficticia-lote-7!', extensions.gen_salt('bf')),
  now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', '', '', '', '', ''
from (values
  ('10000000-0000-4000-8000-000000000010', 'tecnica-lote7@example.test'),
  ('10000000-0000-4000-8000-000000000011', 'sem-acesso-lote7@example.test'),
  ('10000000-0000-4000-8000-000000000012', 'familia-lote7@example.test')
) conta(id, email);

insert into public.usuario(id, perfil)
values ('10000000-0000-4000-8000-000000000010', 'administrador'),
       ('10000000-0000-4000-8000-000000000012', 'familia');

insert into identidade.concessao_equipe
  (id, email_cifrado, email_hmac, perfil, metodo, estado, usuario_id, motivo_cifrado, criada_em, vinculada_em)
values ('30000000-0000-4000-8000-000000000010',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}',
  'hmac-ficticio-lote7', 'administrador', 'tecnica', 'vinculada', '10000000-0000-4000-8000-000000000010',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}', now() - interval '1 minute', now());

insert into identidade.excecao_tecnica(usuario_id, concessao_id, motivo_cifrado)
values ('10000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000010',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}');
-- Família já vinculada a um caso fictício, sem criar convite nem repetir a prova de ativação.
set local session_replication_role = replica;
insert into cadastro.paciente (id, nome_cifrado, criado_por_usuario_id)
values ('41000000-0000-4000-8000-000000000071',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}',
  '10000000-0000-4000-8000-000000000001');
insert into cadastro.acesso_paciente
  (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
values ('51000000-0000-4000-8000-000000000071', '41000000-0000-4000-8000-000000000071',
  '10000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000001',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}');
commit;
