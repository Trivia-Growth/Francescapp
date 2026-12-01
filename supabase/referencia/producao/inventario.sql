-- Confere que a base local reproduz o que foi lido de produção em 01/12/2026. Falha com a
-- lista do que divergir.
do $$
declare divergencias text[] := '{}';
begin
  if current_setting('server_version') not like '17.12%' then
    divergencias := divergencias || ('versao ' || current_setting('server_version'));
  end if;
  divergencias := divergencias || array(
    select 'extensao ' || e.nome || ' ' || coalesce(x.extversion, 'ausente')
    from (values ('btree_gist','1.7'),('pg_cron','1.6.4'),('pg_stat_statements','1.11'),('pgcrypto','1.3'),
                 ('supabase_vault','0.3.2'),('uuid-ossp','1.1')) e(nome, versao)
    left join pg_extension x on x.extname = e.nome
    where x.extversion is distinct from e.versao);
  divergencias := divergencias || array(
    select 'esquema ausente ' || s from unnest(array['api','auditoria','auth','auth_privado','bloqueios_auth','cadastro',
      'cron','extensions','financeiro','identidade','operacao','storage','vault']) s
    where not exists (select 1 from pg_namespace where nspname = s));
  divergencias := divergencias || array(
    select 'papel ausente ' || r from unnest(array['ffcmapp_acesso_barreira_owner','ffcmapp_acessos_owner',
      'ffcmapp_agenda_google_executor','ffcmapp_agenda_google_owner','ffcmapp_vault_login','ffcmapp_vault_owner']) r
    where not exists (select 1 from pg_roles where rolname = r));
  divergencias := divergencias || array(
    select 'configuracao ' || c.papel || ' sem ' || c.ajuste
    from (values ('anon','statement_timeout=3s'),('authenticated','statement_timeout=8s'),
                 ('authenticator','statement_timeout=8s'),('authenticator','lock_timeout=8s')) c(papel, ajuste)
    where not exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
                      where r.rolname = c.papel and c.ajuste = any(s.setconfig)));
  if (select count(*) from storage.buckets where id in ('financeiro-comprovantes','turno-ocorrencias') and not public) <> 2 then
    divergencias := divergencias || 'buckets'::text;
  end if;
  if (select count(*) from cron.job where jobname like 'ffcm-%' and not active) <> 2
     or exists (select 1 from cron.job where active) then
    divergencias := divergencias || 'cron (2 jobs ffcm-*, todos desligados)'::text;
  end if;
  if cardinality(divergencias) > 0 then
    raise exception 'BASE_DIVERGE_DE_PRODUCAO: %', array_to_string(divergencias, '; ');
  end if;
  raise notice 'INVENTARIO_DE_PRODUCAO_OK';
end $$;
