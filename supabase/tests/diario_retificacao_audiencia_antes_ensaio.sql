\set ON_ERROR_STOP on
-- Fotografia do que 20261219950000_diario_retificacao_mantem_audiencia toca, tirada antes dela no
-- ensaio descartável (scripts/testar-diario-retificacao-audiencia-producao-local.sh). A prova de
-- reversão (diario_retificacao_audiencia_reversao_ensaio.sql) compara com ela e apaga a tabela.
\c - supabase_admin
create table public.dr_ensaio_antes as
 select p.oid::regprocedure::text assinatura, md5(p.prosrc) fonte, p.proacl::text acl, p.prosecdef seguranca,
   p.proconfig::text config, p.proowner::regrole::text dono
  from pg_proc p where p.oid in ('api.diario_operacao_privada(jsonb)'::regprocedure, 'api.diario_privado(jsonb)'::regprocedure)
 union all
 select 'acl:' || c.oid::regclass::text, null, c.relacl::text, null, null, null from pg_class c
  where c.oid in ('cadastro.diario_registro'::regclass, 'cadastro.diario_registro_versao'::regclass, 'cadastro.diario_consulta'::regclass)
 union all
 select 'policies', null, string_agg(pol.polname || ':' || md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '')), ',' order by pol.polname), null, null, null
  from pg_policy pol where pol.polrelid in ('cadastro.diario_registro'::regclass, 'cadastro.diario_registro_versao'::regclass, 'cadastro.diario_consulta'::regclass)
 union all
 select 'membros:ffcmapp_diario_owner', null, coalesce(string_agg(m.member::regrole::text || '/' || m.set_option, ',' order by m.member::regrole::text), ''), null, null, null
  from pg_auth_members m where m.roleid = 'ffcmapp_diario_owner'::regrole
 union all
 select 'create:api:ffcmapp_diario_owner', null, has_schema_privilege('ffcmapp_diario_owner', 'api', 'CREATE')::text, null, null, null;
do $$ begin
 if (select fonte from public.dr_ensaio_antes where assinatura = 'api.diario_operacao_privada(jsonb)') <> '8c00005ac10203a5bc71d24e3c80fc06' then
  raise exception 'DR_ANTES_FONTE_INESPERADA';
 end if;
 raise notice 'DR_ANTES_OK';
end $$;
