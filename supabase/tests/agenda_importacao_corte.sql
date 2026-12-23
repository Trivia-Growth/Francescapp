-- Apenas no ensaio descartável da Agenda. A base automática aplica a migration diretamente.
\set ON_ERROR_STOP on
\c - supabase_admin
\ir agenda_importacao_sessao.sql
select pg_backend_pid() as backend_agenda,
  'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)'::regprocedure::oid as oid_agenda \gset
set role ffcmapp_agenda_importacao_executor;
prepare piloto_anterior as select identidade.agenda_importacao_piloto(
  '7f000000-0000-4000-8000-0000000000eb','7f100000-0000-4000-8000-0000000000eb','lista_local',
  '{"inicio":"2026-12-11T00:00:00Z","fim":"2026-12-12T00:00:00Z"}');
do $$
declare resposta jsonb;
begin
  execute 'execute piloto_anterior' into strict resposta;
  if resposta is distinct from '{"lista":{"conectada":false,"itens":[]},"geracao":null}'::jsonb
    then raise exception 'AGENDA_LISTA_ANTES_DO_CORTE'; end if;
end $$;
select set_config('agenda.plano_antes',prepare_time::text,false),
       set_config('agenda.usos_antes',generic_plans::text,false)
  from pg_prepared_statements where name='piloto_anterior';
reset role;
set session authorization postgres;
\ir ../migrations/20261223203000_agenda_importacao_administrada.sql
reset session authorization;
select set_config('agenda.oid_anterior', :'oid_agenda',false),
       set_config('agenda.backend', :'backend_agenda',false);
set role ffcmapp_agenda_importacao_executor;
do $$
declare
  resposta jsonb;
  titular constant uuid := '7f000000-0000-4000-8000-0000000000eb';
  sessao constant uuid := '7f100000-0000-4000-8000-0000000000eb';
  janela constant jsonb := '{"inicio":"2026-12-11T00:00:00Z","fim":"2026-12-12T00:00:00Z"}';
  antigo oid := current_setting('agenda.oid_anterior')::oid;
  novo oid := 'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)'::regprocedure;
begin
  if pg_backend_pid() <> current_setting('agenda.backend')::int
    or antigo <> 'identidade.agenda_importacao_piloto_interno(uuid,uuid,text,jsonb)'::regprocedure::oid
    or antigo=novo or has_function_privilege(antigo,'EXECUTE') or not has_function_privilege(novo,'EXECUTE')
    or not exists (select from pg_prepared_statements where name='piloto_anterior' and generic_plans>0)
    then raise exception 'AGENDA_CORTE_OID'; end if;
  -- Mesmo PREPARE no mesmo backend, permitindo a reanálise normal após DDL.
  execute 'execute piloto_anterior' into strict resposta;
  if resposta is distinct from '{"lista":{"conectada":false,"itens":[]},"geracao":null}'::jsonb
    or identidade.agenda_importacao_piloto(titular,sessao,'lista_local',janela) is distinct from resposta
    or not exists (select from pg_prepared_statements where name='piloto_anterior'
      and prepare_time=current_setting('agenda.plano_antes')::timestamptz
      and generic_plans>current_setting('agenda.usos_antes')::bigint)
    then raise exception 'AGENDA_LISTA_APOS_CORTE'; end if;
  begin
    execute format('select %s($1,$2,$3,$4)',antigo::regproc)
      using titular,sessao,'lista_local'::text,janela;
    raise exception 'AGENDA_OID_ANTIGO_EXECUTAVEL';
  exception when insufficient_privilege then null; end;
  raise notice 'AGENDA_IMPORTACAO_CORTE_OID_OK antigo=% novo=%',antigo,novo;
end $$;
deallocate piloto_anterior;
reset role;
\ir agenda_importacao_baixar_sessao.sql
