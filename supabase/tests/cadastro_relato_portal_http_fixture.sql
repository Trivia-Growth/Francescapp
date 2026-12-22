-- [TESTE] Complemento da tela_ficha_fixture.sql. Mesmo psql e transação,
-- exclusivamente no slot descartável identificado pelo runner HTTP da 2A.
\set ON_ERROR_STOP on
\if :{?cadastro_relato_portal_http}
\else
do $$ begin raise exception '[TESTE] Use o runner HTTP da 2A.'; end $$;
\endif

insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
values (gen_random_uuid(),'ffcm.anamnese.ativa','true','booleano','[TESTE] Anamnese','servidor')
on conflict (chave) do update set valor='true';
-- A retenção destrava a família; o job fica parado para a prova controlar quando o expurgo roda.
update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
do $$ begin
  if not exists (select 1 from identidade.configuracao_sistema
    where chave='ffcm.cadastro_relato_portal.retencao_ativa' and valor='true'::jsonb) then
    raise exception '[TESTE] Retenção da 2A ausente: aplique a migration da 2A no slot.';
  end if;
end $$;
update cron.job set active=false where jobname='ffcm-cadastro-relato-portal-rascunho';

insert into tf_ator values
 ('M2','7f000000-0000-4000-8000-0000000000e2','7f100000-0000-4000-8000-0000000000e2','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
 select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo='M2';

-- A fixture compartilhada simula claims dentro do banco. O GoTrue da prova HTTP
-- também lê auth.users por id e pelo UUID zero em instance_id (como em sessao.sql).
update auth.users u set instance_id='00000000-0000-0000-0000-000000000000',
  created_at=coalesce(u.created_at, now()), updated_at=coalesce(u.updated_at, now()),
  raw_app_meta_data=coalesce(u.raw_app_meta_data, '{}'::jsonb),
  raw_user_meta_data=coalesce(u.raw_user_meta_data, '{}'::jsonb),
  confirmation_token='', recovery_token='', email_change_token_new='', email_change='',
  email_change_token_current='', phone_change='', phone_change_token='', reauthentication_token=''
  from tf_ator t where u.id=t.id;

-- O GoTrue lê as datas da identidade Google ao admitir a equipe fictícia.
update auth.identities i
  set created_at=coalesce(i.created_at, now()),
      updated_at=coalesce(i.updated_at, now()),
      last_sign_in_at=coalesce(i.last_sign_in_at, now())
  from tf_ator t
  where i.user_id=t.id and i.provider='google'
    and (i.created_at is null or i.updated_at is null or i.last_sign_in_at is null);

insert into auth.sessions(id,user_id,aal,created_at,updated_at)
 select sid,id,'aal1',now(),now() from tf_ator where rotulo='M2';
update auth.sessions s set created_at=coalesce(s.created_at,now()),
  updated_at=coalesce(s.updated_at,now()), aal=coalesce(s.aal,'aal1')
  from tf_ator t where s.id=t.sid and s.user_id=t.id;
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo='M2';
insert into identidade.sessao(session_id,usuario_id,metodo)
 select sid,id,'familia' from tf_ator where rotulo='M2';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',id,
   '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo='M2';

-- O segundo cookie usa esta sessão da mesma conta após encerrar a primeira.
insert into auth.sessions(id,user_id,aal,created_at,updated_at)
values ('7f100000-0000-4000-8000-0000000000e3','7f000000-0000-4000-8000-0000000000e1','aal1',now(),now());
insert into identidade.sessao(session_id,usuario_id,metodo)
values ('7f100000-0000-4000-8000-0000000000e3','7f000000-0000-4000-8000-0000000000e1','familia');
