-- Prova sobre a base de produção (scripts/local/base-producao.sh: esquema real restaurado na
-- imagem 17.12.0.002, com o supabase_vault 0.3.2 de produção). Roda depois das migrations
-- pendentes. Vermelha na main de 02/12/2026 (agenda_google_vault grava com descrição nula);
-- verde com 20261202150000_agenda_google_vault_descricao.sql.
\set ON_ERROR_STOP on
do $$
declare
  ofensoras text;
  f record;
begin
  -- 1. O Vault desta base é o de produção e recusa descrição nula.
  if (select extversion from pg_extension where extname = 'supabase_vault') is distinct from '0.3.2' then
    raise exception 'VAULT_DIFERENTE_DE_PRODUCAO';
  end if;
  begin
    perform vault.create_secret('valor-ficticio', null, null, null);
    raise exception 'VAULT_ACEITOU_DESCRICAO_NULA';
  exception when not_null_violation then null;
  end;

  -- 2. Nenhuma função da aplicação chama o Vault com descrição nula (3º argumento).
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into ofensoras
  from pg_proc p
  where p.pronamespace::regnamespace::text in
      ('api', 'auditoria', 'auth_privado', 'cadastro', 'financeiro', 'identidade', 'operacao')
    and p.prosrc ~* 'vault\.(create|update)_secret\(\s*[^,()]+,\s*[^,()]+,\s*null\s*[,)]';
  if ofensoras is not null then
    raise exception 'VAULT_COM_DESCRICAO_NULA: %', ofensoras;
  end if;

  -- 3. A função corrigida conserva dono, contexto de execução e permissões.
  select p.proowner::regrole::text as dono, p.prosecdef, p.proconfig,
         (select string_agg(a.grantee::regrole::text || ':' || a.privilege_type, ',' order by 1)
            from aclexplode(p.proacl) a where a.grantee <> p.proowner) as acl
    into f
  from pg_proc p where p.oid = 'identidade.agenda_google_vault(jsonb,text,text)'::regprocedure;
  if f.dono <> 'ffcmapp_agenda_vault_owner' or not f.prosecdef
     or f.proconfig is distinct from array['search_path=""']
     or f.acl is distinct from 'ffcmapp_agenda_google_owner:EXECUTE' then
    raise exception 'AGENDA_VAULT_ALTERADA: dono=% secdef=% config=% acl=%',
      f.dono, f.prosecdef, f.proconfig, f.acl;
  end if;
  -- 4. A substituição não deixa adesão SET ao dono nem CREATE no schema pendurados.
  if pg_has_role('postgres', 'ffcmapp_agenda_vault_owner', 'SET')
     or has_schema_privilege('ffcmapp_agenda_vault_owner', 'identidade', 'CREATE') then
    raise exception 'AGENDA_VAULT_PRIVILEGIO_TEMPORARIO_RESTANTE';
  end if;
  raise notice 'VAULT_DESCRICAO_OK';
end $$;
