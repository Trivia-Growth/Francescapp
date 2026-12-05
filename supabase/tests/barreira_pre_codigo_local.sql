-- Orca 27 · preparo da prova concorrente da barreira de sessão anterior ao código
-- (scripts/testar-barreira-pre-codigo-local.sh). Conta interna fictícia pendente, com sessão
-- Auth aberta por senha ANTES do código. Dados fictícios.
\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
alter table auth.sessions add column if not exists created_at timestamptz not null default clock_timestamp();
\ir ../migrations/20261213100100_barreira_sessao_pre_codigo.sql
do $$
declare env jsonb := public.acessos_envelope_fixture(); r jsonb;
  op constant uuid := '47000000-0000-4000-8000-000000000001';
  conta constant uuid := '47000000-0000-4000-8000-000000000002';
begin
  perform public.acessos_claims_fixture('11000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000001', 'oauth');
  r := public.acessos_pedir_fixture(jsonb_build_object('request_id', gen_random_uuid(), 'operacao_id', op,
    'usuario_id', conta, 'nome_cifrado', env, 'email_cifrado', env, 'motivo_cifrado', env,
    'email_hmac', public.acessos_hmac_fixture('corrida@example.test'), 'funcao', 'familia', 'metodo', 'interno',
    'chave_idempotencia', op::text, 'digest_idempotencia', repeat('c', 43)), 'api.reservar_acesso_gerenciado');
  if r->>'ok' is distinct from 'true' then raise exception 'CORRIDA_RESERVA: %', r; end if;
  insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data)
    values (conta, 'corrida@example.test', clock_timestamp(), jsonb_build_object('ffcm_provisionamento_id', op));
  r := public.acessos_pedir_fixture(jsonb_build_object('request_id', gen_random_uuid(), 'operacao_id', op,
    'usuario_id', conta, 'resultado_auth', 'criado'), 'api.confirmar_acesso_gerenciado');
  if r#>>'{dados,estado}' is distinct from 'aguardando_confirmacao_email' then raise exception 'CORRIDA_CRIADO: %', r; end if;
  -- Sessão de senha anterior ao código (a), e a sessão do próprio código (b).
  insert into auth.sessions(id, user_id) values
    ('47000000-0000-4000-8000-00000000000a', conta), ('47000000-0000-4000-8000-00000000000b', conta);
end $$;
-- Conta sem reserva interna (Auth existe, nenhuma linha gerenciada): recusa auditada.
do $$
declare r jsonb;
begin
  insert into auth.users(id, email, email_confirmed_at) values ('47000000-0000-4000-8000-000000000003', 'sem-reserva@example.test', clock_timestamp());
  insert into auth.sessions(id, user_id) values ('47000000-0000-4000-8000-00000000000c', '47000000-0000-4000-8000-000000000003');
  perform public.acessos_claims_fixture('47000000-0000-4000-8000-000000000003', '47000000-0000-4000-8000-00000000000c', 'password');
  set local role authenticated; r := api.admitir_sessao_interna_nativa(gen_random_uuid()); reset role;
  if r is not null or not exists (select 1 from auditoria.evento x where x.ator_auth_id = '47000000-0000-4000-8000-000000000003'
      and x.acao = 'admitir_sessao_gerenciada' and x.resultado = 'negado')
  then raise exception 'BARREIRA_SEM_RESERVA_ADMITIDA: %', r; end if;
end $$;
