-- A pessoa 0 não integra a fixture Plano. Conta dedicada ao ensaio, atestada
-- antes da primeira concessão. Colisão aborta a transação de inclusão.
begin isolation level read committed;
insert into auth.users (instance_id,id,aud,role,email,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,
  recovery_token,email_change_token_new,email_change,email_change_token_current,
  phone_change,phone_change_token,reauthentication_token)
values ('00000000-0000-0000-0000-000000000000','10000000-0000-4000-8000-000000000000',
  'authenticated','authenticated','pessoa-ficticia-0@example.test',now(),
  '{"provider":"google","providers":["google"]}','{}',now(),now(),'','','','','','','','');
insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
select 'google-'||id,id,jsonb_build_object('sub','google-'||id,'email_verified',true,
  'email',email,'custom_claims',jsonb_build_object('hd','example.test')),
  'google',now(),now(),now()
from auth.users where id='10000000-0000-4000-8000-000000000000';
insert into auth.sessions (id,user_id,created_at,updated_at,aal)
values ('20000000-0000-4000-8000-000000000000','10000000-0000-4000-8000-000000000000',now(),now(),'aal1');
insert into public.usuario (id,perfil,ativo)
values ('10000000-0000-4000-8000-000000000000','profissional',true);
do $$ begin
  if exists (select from identidade.concessao_equipe where usuario_id='10000000-0000-4000-8000-000000000000')
    or exists (select from cadastro.acesso_paciente where usuario_id='10000000-0000-4000-8000-000000000000')
    or exists (select from operacao.agenda_espelho_profissional where usuario_id='10000000-0000-4000-8000-000000000000')
    or not exists (select from identidade.configuracao_auth_nativo
       where dominio_workspace='example.test' and google_unico_oauth_confirmado)
    then raise exception 'AGENDA_FIXTURE_TITULAR_NAO_DEDICADO';
  end if;
end $$;
insert into identidade.concessao_equipe (id,email_cifrado,email_hmac,perfil,metodo,estado,
  usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
select '30000000-0000-4000-8000-000000000000',email_cifrado,'hmac-ficticio-'||u.id,perfil,
  metodo,'vinculada',u.id,'google-'||u.id,motivo_cifrado,now()-interval '1 minute',now()
from identidade.concessao_equipe
cross join (values ('10000000-0000-4000-8000-000000000000'::uuid)) u(id)
where identidade.concessao_equipe.id='30000000-0000-4000-8000-000000000002';
insert into identidade.sessao (session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo,admitida_em)
select '20000000-0000-4000-8000-000000000000',usuario_id,id,versao,'google_workspace',now()
from identidade.concessao_equipe where id='30000000-0000-4000-8000-000000000000';
commit;
