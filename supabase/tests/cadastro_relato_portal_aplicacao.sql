-- [TESTE] O runner usa psql -f em autocommit e o migrador postgres sem SUPERUSER.
\set ON_ERROR_STOP on
select cadastro_relato_portal_bancada.exigir_clone();
-- Introduz uma filiação SET preexistente à migration quando a referência não tem uma.
select (not pg_has_role(current_user, 'ffcmapp_auth_nativo_owner', 'SET')
  and not exists (select 1 from pg_auth_members where member = current_user::regrole
    and grantor = current_user::regrole and roleid = 'ffcmapp_auth_nativo_owner'::regrole)) as crp_seed \gset
\if :crp_seed
grant ffcmapp_auth_nativo_owner to current_user with inherit false, set true granted by current_user;
\endif
create temporary table crp_membros_antes as
select m.* from pg_auth_members m
where member = current_user::regrole and roleid in (
  'ffcmapp_auth_nativo_owner'::regrole,
  'ffcmapp_sessao_familiar_owner'::regrole,
  'ffcmapp_atestado_verificador_owner'::regrole
);

\ir ../migrations/20261219410000_cadastro_relato_portal.sql

do $$
declare
  dono regrole := 'ffcmapp_cadastro_relato_portal_owner'::regrole;
  rpc regprocedure := 'api.cadastro_relato_portal(jsonb)'::regprocedure;
  tabela regclass;
  papel text;
begin
  if (select rolsuper from pg_roles where rolname = current_user)
    or not exists (select 1 from pg_proc where oid = 'api.cadastro_relato_portal(jsonb)'::regprocedure
      and proowner = dono and prosecdef and proconfig @> array['search_path=""','row_security=on'])
    or has_schema_privilege(dono,'api','CREATE')
    or pg_has_role(current_user,dono,'SET') or pg_has_role(current_user,dono,'USAGE')
    or exists (select 1 from pg_auth_members where roleid = dono and (set_option or inherit_option
      or grantor = current_user::regrole))
    or has_table_privilege(dono,'cadastro.cadastro_relato_portal_original','UPDATE,DELETE')
    or has_table_privilege(dono,'cadastro.cadastro_relato_portal_rascunho','DELETE')
    or (select count(*) from pg_class where oid in (
      'cadastro.cadastro_relato_portal_rascunho'::regclass,'cadastro.cadastro_relato_portal_original'::regclass
    ) and relrowsecurity and relforcerowsecurity) <> 2 then
    raise exception 'CATALOGO_RELATO_PORTAL_INVALIDO';
  end if;
  if exists (
    with depois as (
      select m.* from pg_auth_members m where member = current_user::regrole
        and roleid in ('ffcmapp_auth_nativo_owner'::regrole,'ffcmapp_sessao_familiar_owner'::regrole,
          'ffcmapp_atestado_verificador_owner'::regrole)
    )
    (select * from depois except select * from crp_membros_antes)
    union all
    (select * from crp_membros_antes except select * from depois)
  ) then raise exception 'FILIAÇÕES_PREEXISTENTES_ALTERADAS'; end if;
  foreach papel in array array['anon','authenticated','service_role','ffcmapp_vault_executor'] loop
    if has_function_privilege(papel,rpc,'EXECUTE') is distinct from (papel='authenticated') then
      raise exception 'CADASTRO_RELATO_PORTAL_EXECUTE_INVALIDO: %',papel;
    end if;
    foreach tabela in array array[
      'cadastro.cadastro_relato_portal_rascunho'::regclass,'cadastro.cadastro_relato_portal_original'::regclass
    ] loop
      if has_table_privilege(papel,tabela,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        or has_any_column_privilege(papel,tabela,'SELECT,INSERT,UPDATE,REFERENCES') then
        raise exception 'CADASTRO_RELATO_PORTAL_ACL_TABELA_INVALIDA: %',papel;
      end if;
    end loop;
  end loop;
  if exists (
    select 1 from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid=rpc and a.grantee=0
  ) then raise exception 'CADASTRO_RELATO_PORTAL_EXECUTE_PUBLICO'; end if;
  raise notice 'CADASTRO_RELATO_PORTAL_CATALOGO_OK';
end $$;

\if :crp_seed
revoke ffcmapp_auth_nativo_owner from current_user granted by current_user;
\endif
