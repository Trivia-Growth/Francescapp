-- Confere o catálogo sobre o esquema de produção e reaplica como o migrador real.
\set ON_ERROR_STOP on
\c - supabase_admin
select md5(jsonb_agg(jsonb_build_array(referencia, ativa, formato, xmin::text)
                    order by referencia)::text) as assinatura
from identidade.referencias_integracao_vault
where referencia in ('ffcmapp.integracao.google_calendar_client_id',
                     'ffcmapp.integracao.google_calendar_client_secret')
having count(*) filter (where ativa and formato = 'token') = 2
\gset antes_

\c - postgres
\ir ../migrations/20261202190000_agenda_google_referencias_vault.sql

\c - supabase_admin
select coalesce(md5(jsonb_agg(jsonb_build_array(referencia, ativa, formato, xmin::text)
                             order by referencia)::text) = :'antes_assinatura', false) as idempotente
from identidade.referencias_integracao_vault
where referencia in ('ffcmapp.integracao.google_calendar_client_id',
                     'ffcmapp.integracao.google_calendar_client_secret')
\gset
\if :idempotente
\else
  do $$ begin raise exception 'AGENDA_REFERENCIAS_REPLAY_DIVERGIU'; end $$;
\endif

begin;
do $$ begin
  if pg_has_role('postgres', 'ffcmapp_segredo_integracao_owner', 'SET')
     or has_function_privilege('anon', 'identidade.ler_segredo_integracao_vault(text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'identidade.ler_segredo_integracao_vault(text)', 'EXECUTE') then
    raise exception 'AGENDA_REFERENCIAS_PRIVILEGIO_INDEVIDO';
  end if;
  perform vault.create_secret('id-ficticio', 'ffcmapp.integracao.google_calendar_client_id', 'Fixture local');
  perform vault.create_secret('token-ficticio', 'ffcmapp.integracao.google_calendar_client_secret', 'Fixture local');
end $$;
set local role ffcmapp_segredo_integracao_executor;
do $$ begin
  if identidade.ler_segredo_integracao_vault('ffcmapp.integracao.google_calendar_client_id') is distinct from 'id-ficticio'
     or identidade.ler_segredo_integracao_vault('ffcmapp.integracao.google_calendar_client_secret') is distinct from 'token-ficticio' then
    raise exception 'AGENDA_REFERENCIAS_LEITOR_DIVERGIU';
  end if;
  raise notice 'AGENDA_REFERENCIAS_VAULT_OK';
end $$;
rollback;
