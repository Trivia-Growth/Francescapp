-- Aplicado após o esquema de referência e migrations, sempre em cluster descartável.
do $$
declare papel text;
begin
  foreach papel in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(papel, 'cadastro.primeiro_plano_familiar', 'SELECT, INSERT, UPDATE')
      or has_table_privilege(papel, 'cadastro.primeiro_plano_destinatario', 'SELECT, INSERT, UPDATE')
      or has_function_privilege(papel, 'operacao.validar_primeiro_plano(uuid,uuid,uuid,integer)', 'EXECUTE')
      or has_function_privilege(papel, 'operacao.registrar_primeiro_plano(uuid,uuid,uuid,uuid)', 'EXECUTE')
      or has_function_privilege(papel, 'operacao.origem_primeiro_plano(uuid)', 'EXECUTE')
    then raise exception 'PRIMEIRO_PLANO_GRANT_DIRETO %', papel; end if;
  end loop;
  if exists (select from pg_class where oid in (
    'cadastro.primeiro_plano_familiar'::regclass,'cadastro.primeiro_plano_destinatario'::regclass)
    and not (relrowsecurity and relforcerowsecurity)) then
    raise exception 'PRIMEIRO_PLANO_RLS_AUSENTE';
  end if;
  if exists (select from cadastro.primeiro_plano_familiar) then
    raise exception 'PRIMEIRO_PLANO_BACKFILL';
  end if;
end $$;

begin;
set local role authenticated;
do $$
begin
  if api.primeiro_compartilhamento_plano(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), true)
      #>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'PRIMEIRO_PLANO_SEM_SESSAO'; end if;
end $$;
rollback;
