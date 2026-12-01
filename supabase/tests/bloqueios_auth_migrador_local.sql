\set ON_ERROR_STOP on

-- Exercita o executor real da migration sem privilégios de superuser.
do $$ begin
  if current_setting('server_version_num')::integer / 10000 <> 17 then
    raise exception 'Este teste requer PostgreSQL 17';
  end if;
end $$;
create role migrador_fixture login nosuperuser createrole;
grant create on database postgres to migrador_fixture;
set role migrador_fixture;
create schema auth;
create table auth.users (id uuid primary key);
create table auth.sessions (id uuid primary key, user_id uuid references auth.users(id));
create table auth.identities (id uuid primary key, user_id uuid references auth.users(id));
-- auth.uid()/auth.jwt() mínimos, no padrão das demais fixtures: leem parâmetros da sessão.
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('ffcm_fixture.usuario', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('session_id', current_setting('ffcm_fixture.sessao', true)) $$;

\ir ../migrations/20261106180000_bloqueios_auth.sql
reset role;

do $$ begin
  -- A migration vigente não cria papel proprietário próprio: a função fica com o executor da
  -- migration (sem superusuário), em security definer, e nenhum papel recebe membership.
  if exists (select 1 from pg_auth_members where member = 'migrador_fixture'::regrole) then
    raise exception 'Membership inesperada para o executor da migration';
  end if;
  if has_schema_privilege('public', 'bloqueios_auth', 'usage')
    or has_function_privilege('public', 'bloqueios_auth.travar(uuid,uuid)', 'execute') then
    raise exception 'PUBLIC recebeu acesso ao bloqueio';
  end if;
  if (select proowner from pg_proc
      where oid = 'bloqueios_auth.travar(uuid,uuid)'::regprocedure)
      <> 'migrador_fixture'::regrole
    or not (select prosecdef from pg_proc where oid = 'bloqueios_auth.travar(uuid,uuid)'::regprocedure)
    or (select proconfig from pg_proc where oid = 'bloqueios_auth.travar(uuid,uuid)'::regprocedure)
      is distinct from array['search_path=""'] then
    raise exception 'Proprietário ou contexto de execução da função incorreto';
  end if;
end $$;
