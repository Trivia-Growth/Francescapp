-- Ensaio descartável. A sessão D8 do clone não recebe os privilégios automáticos de pilha-edge-local.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir agenda_importacao_sessao.sql

-- Origem do espelho desligada e piloto fechado antes de qualquer filiação.
do $$
begin
  if current_setting('server_version_num')::int < 170000
     or not exists (select 1 from pg_roles where rolname='ffcmapp_vault_login' and rolcanlogin
       and not (rolsuper or rolcreaterole or rolcreatedb or rolbypassrls or rolinherit))
     or exists (select 1 from identidade.agenda_importacao_inscricao where revogada_em is null)
     or not exists (select 1 from identidade.configuracao_sistema
       where chave='ffcm.agenda_google.espelho_ativo' and valor='false')
     or exists (select 1 from pg_auth_members where member='ffcmapp_vault_login'::regrole
       and roleid in ('ffcmapp_agenda_espelho_executor'::regrole,
         'ffcmapp_agenda_importacao_executor'::regrole,'ffcmapp_agenda_espelho_oauth_executor'::regrole))
  then raise exception 'AGENDA_BASE_D8_DIVERGENTE'; end if;
end $$;
set local session authorization ffcmapp_vault_login;
do $$
begin
  begin
    set local role ffcmapp_agenda_espelho_executor;
    raise exception 'AGENDA_ESPELHO_LIBERADO_ANTES_DA_CORRECAO';
  exception when insufficient_privilege then null; end;
  begin
    set local role ffcmapp_agenda_importacao_executor;
    raise exception 'AGENDA_IMPORTACAO_LIBERADA_ANTES_DA_CORRECAO';
  exception when insufficient_privilege then null; end;
end $$;
reset session authorization;

-- Só o despacho e a manutenção local. OAuth institucional fica fora dessa etapa.
set local role postgres;
grant ffcmapp_agenda_espelho_executor, ffcmapp_agenda_importacao_executor
  to ffcmapp_vault_login with admin false, inherit false, set true;
reset role;
do $$
begin
  if has_function_privilege('ffcmapp_vault_login','identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)','EXECUTE')
     or has_function_privilege('ffcmapp_vault_login','identidade.agenda_espelho_ler_token()','EXECUTE')
    then raise exception 'AGENDA_PRIVILEGIO_DIRETO'; end if;
end $$;
set local session authorization ffcmapp_vault_login;
do $$
declare
  titular constant uuid := '7f000000-0000-4000-8000-0000000000eb';
  sessao constant uuid := '7f100000-0000-4000-8000-0000000000eb';
  janela constant jsonb := '{"inicio":"2026-12-11T00:00:00Z","fim":"2026-12-12T00:00:00Z"}';
  resposta jsonb;
  vedado text;
begin
  if current_user <> 'ffcmapp_vault_login'
    or exists (select 1 from pg_auth_members where member=current_user::regrole
      and roleid in ('ffcmapp_agenda_espelho_executor'::regrole,'ffcmapp_agenda_importacao_executor'::regrole)
      and (admin_option or inherit_option or not set_option))
    then raise exception 'AGENDA_HERANCA_D8'; end if;

  foreach vedado in array array['ffcmapp_agenda_importacao_owner','ffcmapp_agenda_espelho_owner',
    'ffcmapp_agenda_espelho_oauth_executor','postgres','supabase_admin'] loop
    begin
      execute format('set local role %I',vedado);
      raise exception 'AGENDA_SET_INDEVIDO: %',vedado;
    exception when insufficient_privilege then null; end;
  end loop;
  set local role ffcmapp_agenda_importacao_executor;
  if has_function_privilege(current_user,'identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege(current_user,'identidade.agenda_espelho_ler_token()','EXECUTE')
    or has_table_privilege(current_user,'identidade.agenda_importacao_inscricao','SELECT,INSERT,UPDATE,DELETE')
    then raise exception 'AGENDA_EXECUTOR_AMPLO'; end if;
  begin
    perform identidade.agenda_importacao_comando(titular,sessao,'listar',janela);
    raise exception 'AGENDA_RPC_ORIGINAL_EXECUTADA';
  exception when insufficient_privilege then null; end;
  resposta := identidade.agenda_importacao_piloto(titular,sessao,'lista_local',janela);
  if resposta is distinct from '{"lista":{"conectada":false,"itens":[]},"geracao":null}'::jsonb
    then raise exception 'AGENDA_LISTA_D8_DIVERGENTE'; end if;
  if identidade.agenda_importacao_piloto(titular,sessao,'evidencias',
       '{"origem":"https://localhost:55427"}') is not null
    then raise exception 'AGENDA_PILOTO_ABERTO'; end if;
  begin
    perform identidade.agenda_importacao_piloto(titular,sessao,'registrar','{}'::jsonb);
    raise exception 'AGENDA_REGISTRO_LIBERADO';
  exception when insufficient_privilege then null; end;
  reset role;
  set local role ffcmapp_agenda_espelho_executor;
  if identidade.agenda_espelho_ler_token() is not null
    or has_function_privilege(current_user,'identidade.agenda_espelho_status(uuid,uuid)','EXECUTE')
    or has_function_privilege(current_user,'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)','EXECUTE')
    then raise exception 'AGENDA_ESPELHO_CRUZADO'; end if;
  perform operacao.agenda_espelho_resultado_despacho('sem_credencial');
  reset role;
end $$;
reset session authorization;
set local role postgres;
revoke ffcmapp_agenda_espelho_executor, ffcmapp_agenda_importacao_executor from ffcmapp_vault_login;
reset role;
do $$
begin
  if pg_has_role('ffcmapp_vault_login','ffcmapp_agenda_espelho_executor','SET')
     or pg_has_role('ffcmapp_vault_login','ffcmapp_agenda_importacao_executor','SET')
     or pg_has_role('ffcmapp_vault_login','ffcmapp_agenda_espelho_oauth_executor','SET')
     or exists (select 1 from identidade.agenda_importacao_inscricao)
    then raise exception 'AGENDA_REVERSAO_D8'; end if;
  raise notice 'AGENDA_D8_ESPELHO_IMPORTACAO_RESTRITA_REVERSAO_OK';
end $$;
rollback;
