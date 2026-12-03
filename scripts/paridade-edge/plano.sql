-- Fixture fictícia do lote 3 (plano e coordenação), só na pilha local. Base igual à da sessão:
-- U1 administrador e U2 profissional vigentes; U3 sem concessão; U4 sessão encerrada; U5 inativo.
-- Pacientes P31/P32. Profissional U2 e família U6 têm acesso a P31. Família U7 tem acesso
-- somente a P32. Familiares dedicados U8 e U9 têm acesso a P31, e U8 também a P32.
-- Os conteúdos cifrados são carregados por plano-dados.ts.
begin;
set local session_replication_role = replica;
delete from identidade.acesso_gerenciado where usuario_id in ('10000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000007');
delete from cadastro.objetivo_cuidado_aprovacao where registro_id::text like '61000000-0000-4000-8000-00000000003%';
delete from cadastro.objetivo_cuidado_versao where objetivo_id::text like '60000000-0000-4000-8000-00000000003%';
delete from cadastro.objetivo_cuidado where id::text like '60000000-0000-4000-8000-00000000003%';
-- Limpa as escritas geradas pelos dois runtimes, limitadas aos pacientes e atores da fixture.
create temporary table pacientes_paridade (id uuid primary key) on commit drop;
insert into pacientes_paridade values
 ('40000000-0000-4000-8000-000000000031'),('40000000-0000-4000-8000-000000000032');
delete from cadastro.orientacao_versao where orientacao_id in
 (select o.id from cadastro.orientacao o join pacientes_paridade p on p.id=o.paciente_id);
delete from cadastro.orientacao where paciente_id in (select id from pacientes_paridade);
delete from cadastro.encaminhamento_versao where encaminhamento_id in
 (select e.id from cadastro.encaminhamento e join pacientes_paridade p on p.id=e.paciente_id);
delete from cadastro.encaminhamento where paciente_id in (select id from pacientes_paridade);
delete from cadastro.plano_crise_aprovacao where paciente_id in (select id from pacientes_paridade);
delete from cadastro.plano_crise_versao where paciente_id in (select id from pacientes_paridade);
delete from cadastro.tarefa_cuidado_versao where tarefa_id in
 (select t.id from cadastro.tarefa_cuidado t join pacientes_paridade p on p.id=t.paciente_id);
delete from cadastro.tarefa_cuidado where paciente_id in (select id from pacientes_paridade);
delete from identidade.aprovador_plano_cuidado where usuario_id in
 ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004');
delete from cadastro.campo_extra_plano_catalogo where id in
 ('64000000-0000-4000-8000-000000000031','64000000-0000-4000-8000-000000000032');
delete from operacao.requisicao where ator_usuario_id in
 ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002')
 and starts_with(chave_idempotencia,'paridade_l3_');
delete from operacao.recibo_barreira_tarefa_cuidado where ator_usuario_id='10000000-0000-4000-8000-000000000002';
delete from operacao.barreira_tarefa_cuidado where ator_usuario_id='10000000-0000-4000-8000-000000000002';
delete from operacao.reserva_tarefa_cuidado where ator_usuario_id='10000000-0000-4000-8000-000000000002';
set local session_replication_role = origin;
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
from public.usuario
where id in ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',
             '10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000005');
insert into identidade.sessao (session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo,admitida_em,encerrada_em)
select replace(c.usuario_id::text,'10000000-','20000000-')::uuid, c.usuario_id, c.id, c.versao, 'google_workspace', now() - interval '1 minute',
 case when c.usuario_id='10000000-0000-4000-8000-000000000004' then clock_timestamp() end
from identidade.concessao_equipe c
where c.id in ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',
               '30000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000005');


-- Limpeza própria: a da pilha só conhece as tabelas da sessão (sem gatilhos nesta sessão).
set local session_replication_role = replica;
delete from cadastro.acesso_paciente where id::text like '50000000-0000-4000-8000-00000000003%';
delete from cadastro.paciente where id in ('40000000-0000-4000-8000-000000000031','40000000-0000-4000-8000-000000000032');
set local session_replication_role = origin;
insert into auth.users (instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000', ('10000000-0000-4000-8000-00000000000'||n)::uuid,'authenticated','authenticated',
  'pessoa-ficticia-'||n||'@example.test', now(),
 jsonb_build_object('provider','email','providers',jsonb_build_array('email'),'ffcm_provisionamento_id','31000000-0000-4000-8000-00000000000'||n),
 '{}', now(), now()
from (values (6),(7),(8),(9)) p(n);
insert into auth.sessions (id,user_id,created_at,updated_at,aal)
select replace(id::text,'10000000-','20000000-')::uuid, id, now(), now(), 'aal1' from auth.users
 where email ~ '^pessoa-ficticia-[6-9]@example[.]test$';
insert into public.usuario (id, perfil, ativo)
select id, 'familia', true from auth.users where email ~ '^pessoa-ficticia-[6-9]@example[.]test$';
insert into identidade.sessao (session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
select replace(id::text,'10000000-','20000000-')::uuid, id, null, null,
 case when email ~ '^pessoa-ficticia-[89]@example[.]test$' then 'familia' else 'interno' end
from auth.users where email ~ '^pessoa-ficticia-[6-9]@example[.]test$';

-- Paciente e acesso sem os gatilhos de produção (lote de teste e trilha): a pilha não tem lote
-- de teste configurado, e a prova é de transporte e autorização, não do cadastro.
set local session_replication_role = replica;
insert into cadastro.paciente (id, nome_cifrado, criado_por_usuario_id) values
 ('40000000-0000-4000-8000-000000000031',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}',
   '10000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000032',
  '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}',
  '10000000-0000-4000-8000-000000000002');
insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado) values
 ('50000000-0000-4000-8000-000000000036','40000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000006',
   '10000000-0000-4000-8000-000000000002','{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'),
 ('50000000-0000-4000-8000-000000000032','40000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000001','{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'),
 ('50000000-0000-4000-8000-000000000037','40000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000001','{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}');
insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
select ('50000000-0000-4000-8000-0000000000'||vinculo)::uuid,
 ('40000000-0000-4000-8000-0000000000'||caso)::uuid,
 ('10000000-0000-4000-8000-00000000000'||familiar)::uuid,
 '10000000-0000-4000-8000-000000000001',
 '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}'
from (values (38,31,8),(39,31,9),(35,32,8)) acesso(vinculo,caso,familiar);
set local session_replication_role = origin;

update auth.users set confirmation_token='', recovery_token='', email_change_token_new='', email_change='', email_change_token_current='', phone_change='', phone_change_token='', reauthentication_token=''
 where email like 'pessoa-ficticia-%';
select vault.create_secret(encode(extensions.gen_random_bytes(32),'base64'), (select referencia_hmac_email from identidade.configuracao_auth_nativo), 'fixture local fictícia');
insert into identidade.acesso_gerenciado
 (operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,
  criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
select (raw_app_meta_data->>'ffcm_provisionamento_id')::uuid, id, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb,
 identidade.email_auth_hmac_nativo(id), 'familia', 'interno', 'ativo',
 '10000000-0000-4000-8000-000000000001', 'lote3-fixture-'||id, repeat('a',43)
from auth.users where email in ('pessoa-ficticia-6@example.test','pessoa-ficticia-7@example.test');
commit;
