-- Apenas no ensaio descartável da Agenda. A base automática aplica a migration diretamente.
\set ON_ERROR_STOP on
\c - supabase_admin
select pg_backend_pid() as backend_agenda,
  'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)'::regprocedure::oid as oid_agenda \gset
set role ffcmapp_agenda_importacao_executor;
prepare piloto_anterior as select identidade.agenda_importacao_piloto(
  '7f000000-0000-4000-8000-0000000000eb','7f100000-0000-4000-8000-0000000000eb','evidencias','{}');
do $$ begin
  execute 'execute piloto_anterior';
  raise exception 'AGENDA_PLANO_ACEITOU_SESSAO_AUSENTE';
exception when invalid_authorization_specification then
  if sqlerrm <> 'AGENDA_IMPORTACAO_SESSAO_ENCERRADA' then raise; end if;
end $$;
reset role;
set session authorization postgres;
\ir ../migrations/20261223203000_agenda_importacao_administrada.sql
reset session authorization;
select set_config('agenda.oid_anterior', :'oid_agenda',false),
       set_config('agenda.backend', :'backend_agenda',false);
set role ffcmapp_agenda_importacao_executor;
do $$
declare
  antigo oid := current_setting('agenda.oid_anterior')::oid;
  novo oid := 'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)'::regprocedure;
begin
  if pg_backend_pid() <> current_setting('agenda.backend')::int
    or antigo <> 'identidade.agenda_importacao_piloto_interno(uuid,uuid,text,jsonb)'::regprocedure::oid
    or antigo=novo or has_function_privilege(antigo,'EXECUTE') or not has_function_privilege(novo,'EXECUTE')
    or not exists (select from pg_prepared_statements where name='piloto_anterior' and generic_plans>0)
    then raise exception 'AGENDA_CORTE_OID'; end if;
  -- O replanejamento pelo nome pode resolver a nova entrada. Testar o OID original à parte.
  begin
    execute 'execute piloto_anterior';
    raise exception 'AGENDA_PLANO_ACEITOU_SESSAO_AUSENTE';
  exception when insufficient_privilege then null;
    when invalid_authorization_specification then
      if sqlerrm <> 'AGENDA_IMPORTACAO_SESSAO_ENCERRADA' then raise; end if;
  end;
  begin
    execute format('select %s(null,null,''evidencias'',''{}'')',antigo::regproc);
    raise exception 'AGENDA_OID_ANTIGO_EXECUTAVEL';
  exception when insufficient_privilege then null; end;
  raise notice 'AGENDA_IMPORTACAO_CORTE_OID_OK antigo=% novo=%',antigo,novo;
end $$;
deallocate piloto_anterior;
reset role;
