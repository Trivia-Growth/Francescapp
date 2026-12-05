-- As cadeias reduzidas destas provas precedem FR-062. Reproduz somente os dois
-- checks de perfil e a sessão Google, sem instalar o domínio financeiro.
alter table public.usuario drop constraint usuario_perfil_check;
alter table public.usuario add constraint usuario_perfil_check
  check (perfil in ('administrador', 'profissional', 'familia', 'financeiro'));
alter table identidade.concessao_equipe drop constraint concessao_equipe_perfil_check;
alter table identidade.concessao_equipe add constraint concessao_equipe_perfil_check
  check (perfil in ('administrador', 'profissional', 'financeiro'));

create function pg_temp.ator_financeiro(ator uuid, sid uuid, envelope jsonb)
returns void language plpgsql as $$
declare
  concessao uuid := gen_random_uuid();
  sujeito text := 'supervisao-' || ator;
  email text := 'supervisao-' || ator || '@example.test';
begin
  insert into auth.users(id) values (ator);
  insert into auth.sessions(id, user_id) values (sid, ator);
  insert into auth.identities(id, user_id, provider, provider_id, identity_data)
    values (gen_random_uuid(), ator, 'google', sujeito, jsonb_build_object('sub', sujeito,
      'email', email, 'email_verified', true, 'custom_claims', jsonb_build_object('hd', 'example.test')));
  insert into public.usuario(id, perfil) values (ator, 'financeiro');
  insert into identidade.concessao_equipe(id, email_cifrado, email_hmac, perfil, metodo, estado,
    usuario_id, subject_google, motivo_cifrado, criada_em, vinculada_em)
    values (concessao, envelope, md5(email), 'financeiro', 'google_workspace', 'vinculada',
      ator, sujeito, envelope, statement_timestamp(), statement_timestamp());
  insert into identidade.sessao(session_id, usuario_id, concessao_id, concessao_versao_admissao, metodo)
    values (sid, ator, concessao, 1, 'google_workspace');
end $$;
