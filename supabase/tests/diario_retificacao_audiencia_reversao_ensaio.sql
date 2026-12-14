\set ON_ERROR_STOP on
-- Reversão de 20261219950000_diario_retificacao_mantem_audiencia (transação própria, begin/commit no
-- arquivo), como `postgres`, e conferência contra a fotografia de antes
-- (diario_retificacao_audiencia_antes_ensaio.sql): corpos, ACL, SECURITY, configuração, donos,
-- policies, memberships e CREATE em `api` idênticos.
\ir ../drafts/rollback_20261219950000_diario_retificacao_mantem_audiencia.sql
-- Rodar de novo não falha nem muda nada (reversão interrompida pode ser repetida).
\ir ../drafts/rollback_20261219950000_diario_retificacao_mantem_audiencia.sql
\c - supabase_admin
do $$
declare diferenca text;
begin
 select string_agg(a.assinatura, '; ') into diferenca
  from (select * from public.dr_ensaio_antes where assinatura like '%(%)') a
  left join pg_proc p on p.oid = to_regprocedure(a.assinatura)
  where md5(p.prosrc) is distinct from a.fonte or p.proacl::text is distinct from a.acl
   or p.prosecdef is distinct from a.seguranca or p.proconfig::text is distinct from a.config
   or p.proowner::regrole::text is distinct from a.dono;
 if diferenca is not null then raise exception 'DR_REVERSAO_FUNCOES %', diferenca; end if;
 select string_agg(a.assinatura, '; ') into diferenca from public.dr_ensaio_antes a
  where (a.assinatura like 'acl:%' and a.acl is distinct from (select c.relacl::text from pg_class c where c.oid = to_regclass(substr(a.assinatura, 5))))
   or (a.assinatura = 'policies' and a.acl is distinct from (select string_agg(pol.polname || ':' || md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '')), ',' order by pol.polname)
     from pg_policy pol where pol.polrelid in ('cadastro.diario_registro'::regclass, 'cadastro.diario_registro_versao'::regclass, 'cadastro.diario_consulta'::regclass)))
   or (a.assinatura = 'membros:ffcmapp_diario_owner' and a.acl is distinct from (select coalesce(string_agg(m.member::regrole::text || '/' || m.set_option, ',' order by m.member::regrole::text), '')
     from pg_auth_members m where m.roleid = 'ffcmapp_diario_owner'::regrole))
   or (a.assinatura = 'create:api:ffcmapp_diario_owner' and a.acl is distinct from has_schema_privilege('ffcmapp_diario_owner', 'api', 'CREATE')::text);
 if diferenca is not null then raise exception 'DR_REVERSAO_RESTOS %', diferenca; end if;
 drop table public.dr_ensaio_antes;
 raise notice 'DR_REVERSAO_OK';
end $$;
