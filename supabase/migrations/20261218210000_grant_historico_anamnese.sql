-- Entrada atestada da Anamnese para PostgREST. A RPC legada também é referenciada
-- pelo exportador de PDF e permanece fechada aos papéis de aplicação.
-- Reversão: desligar o interruptor de histórico e revogar este EXECUTE de authenticated.
do $$
declare
 migrador text := current_user;
 assinatura regprocedure := 'api.historico_anamnese_privada(jsonb)'::regprocedure;
 proprietario constant text := 'ffcmapp_anamnese_owner';
 tinha_set boolean;
begin
 if not exists (
  select 1 from pg_proc p join pg_roles r on r.oid = p.proowner
   where p.oid = assinatura and r.rolname = proprietario
    and not r.rolcanlogin and not r.rolsuper and not r.rolbypassrls
    and not r.rolcreaterole and not r.rolcreatedb
    and not exists (select 1 from pg_auth_members m where m.member = r.oid)
    and p.prosecdef and 'row_security=on' = any(p.proconfig)
    and 'search_path=""' = any(p.proconfig)
 ) then
  raise exception 'WRAPPER_HISTORICO_INESPERADO';
 end if;
 if to_regprocedure('api.consultar_historico_anamnese_privado(jsonb)') is not null or exists (
  select 1 from unnest(array['anon','authenticated','service_role']) papel
   where has_function_privilege(papel, assinatura, 'EXECUTE')
    or has_function_privilege(papel, 'api.historico_anamnese_operacao_privada(jsonb)', 'EXECUTE')
    or has_any_column_privilege(papel, 'cadastro.anamnese_versao', 'SELECT')
 ) then
  raise exception 'ACL_HISTORICO_INICIAL_INESPERADA';
 end if;
 if has_schema_privilege(proprietario, 'api', 'CREATE') then
  raise exception 'PROPRIETARIO_COM_CREATE_NO_SCHEMA_API';
 end if;

 tinha_set := pg_has_role(migrador, proprietario, 'SET');
 if not tinha_set then
  if exists (
   select 1 from pg_auth_members m
    where m.roleid = to_regrole(proprietario)
     and m.member = to_regrole(migrador) and m.grantor = to_regrole(migrador)
  ) then
   raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
  end if;
  execute format('grant %I to %I with inherit false, set true granted by %I',
   proprietario, migrador, migrador);
 end if;
 grant create on schema api to ffcmapp_anamnese_owner;
 set local role ffcmapp_anamnese_owner;
 create function api.consultar_historico_anamnese_privado(p_transporte jsonb) returns jsonb
 language sql security definer set search_path='' set row_security=on as $funcao$
  select api.historico_anamnese_privada(p_transporte)
 $funcao$;
 revoke all on function api.consultar_historico_anamnese_privado(jsonb)
  from public, anon, authenticated, service_role;
 grant execute on function api.consultar_historico_anamnese_privado(jsonb) to authenticated;
 perform set_config('role', migrador, true);
 revoke create on schema api from ffcmapp_anamnese_owner;
 if not tinha_set then
  execute format('revoke %I from %I granted by %I', proprietario, migrador, migrador);
 end if;
end $$;

notify pgrst, 'reload schema';
