-- Sessão profissional válida exclusiva do clone descartável.
insert into auth.users (id,email,aud,role)
  values ('7f000000-0000-4000-8000-0000000000eb','importacao-concorrente@example.test','authenticated','authenticated');
insert into auth.sessions(id,user_id)
  values ('7f100000-0000-4000-8000-0000000000eb','7f000000-0000-4000-8000-0000000000eb');
insert into public.usuario(id,perfil)
  values ('7f000000-0000-4000-8000-0000000000eb','profissional');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
  values ('7f200000-0000-4000-8000-0000000000eb',
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}',
    md5('importacao-concorrente'),'profissional','google_workspace','vinculada','7f000000-0000-4000-8000-0000000000eb',
    'importacao-concorrente',
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}',
    now()-interval '1 minute', now());
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
  values ('7f100000-0000-4000-8000-0000000000eb','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb',1,'google_workspace');
