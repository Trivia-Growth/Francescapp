-- Inventário de catálogo dos esquemas da aplicação, uma linha por objeto, para comparar a
-- cadeia de migrations com o esquema real de produção (scripts/local/comparar-esquema-producao.sh).
-- Corpos de função e expressões de policy entram por md5; ACL nula vira a padrão do dono.
-- search_path vazio: nomes sempre qualificados, iguais em qualquer papel.
set search_path = '';
with esquemas(n) as (values ('api'),('auditoria'),('auth_privado'),('bloqueios_auth'),('cadastro'),('financeiro'),('identidade'),('operacao'))
select linha from (
 select format('tabela|%s.%s|%s|rls=%s|dono=%s|acl=%s', c.relnamespace::regnamespace, c.relname, c.relkind, c.relrowsecurity, pg_get_userbyid(c.relowner),
   (select string_agg(a.grantee::regrole::text||':'||a.privilege_type, ',' order by a.grantee::regrole::text||':'||a.privilege_type) from aclexplode(coalesce(c.relacl, acldefault((case when c.relkind='S' then 's' else 'r' end)::"char", c.relowner))) a where a.grantee<>0)) linha
 from pg_class c join esquemas e on c.relnamespace::regnamespace::text=e.n where c.relkind in ('r','v','m','p','S')
 union all
 select format('coluna|%s.%s.%s|%s|notnull=%s|default=%s|acl=%s', c.relnamespace::regnamespace, c.relname, a.attname, format_type(a.atttypid,a.atttypmod), a.attnotnull,
   pg_get_expr(d.adbin,d.adrelid), (select string_agg(x.grantee::regrole::text||':'||x.privilege_type, ',' order by x.grantee::regrole::text||':'||x.privilege_type) from aclexplode(a.attacl) x))
 from pg_attribute a join pg_class c on c.oid=a.attrelid join esquemas e on c.relnamespace::regnamespace::text=e.n
 left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
 where a.attnum>0 and not a.attisdropped and c.relkind in ('r','v','p')
 union all
 select format('funcao|%s|corpo=%s|secdef=%s|config=%s|dono=%s|acl=%s', p.oid::regprocedure, md5(p.prosrc), p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner),
   (select string_agg(case when a.grantee=0 then 'PUBLIC' else a.grantee::regrole::text end||':'||a.privilege_type, ',' order by case when a.grantee=0 then 'PUBLIC' else a.grantee::regrole::text end||':'||a.privilege_type) from aclexplode(coalesce(p.proacl, acldefault('f'::"char",p.proowner))) a))
 from pg_proc p join esquemas e on p.pronamespace::regnamespace::text=e.n
 union all
 select format('policy|%s.%s.%s|%s|%s|%s|%s', schemaname, tablename, policyname, cmd, (select array_agg(r order by r) from unnest(roles) r), md5(coalesce(qual,'')), md5(coalesce(with_check,'')))
 from pg_policies join esquemas e on schemaname=e.n
 union all
 select format('indice|%s|%s', i.indexrelid::regclass, md5(pg_get_indexdef(i.indexrelid))) from pg_index i join pg_class c on c.oid=i.indrelid join esquemas e on c.relnamespace::regnamespace::text=e.n
 union all
 select format('restricao|%s.%s|%s', conrelid::regclass, conname, pg_get_constraintdef(oid)) from pg_constraint join esquemas e on connamespace::regnamespace::text=e.n where conrelid<>0
 union all
 select format('gatilho|%s.%s|%s', tgrelid::regclass, tgname, md5(pg_get_triggerdef(t.oid))) from pg_trigger t join pg_class c on c.oid=t.tgrelid join esquemas e on c.relnamespace::regnamespace::text=e.n where not tgisinternal
 union all
 select format('esquema|%s|dono=%s|acl=%s', n.nspname, pg_get_userbyid(n.nspowner), (select string_agg(case when a.grantee=0 then 'PUBLIC' else a.grantee::regrole::text end||':'||a.privilege_type, ',' order by case when a.grantee=0 then 'PUBLIC' else a.grantee::regrole::text end||':'||a.privilege_type) from aclexplode(n.nspacl) a)) from pg_namespace n join esquemas e on n.nspname=e.n
) x order by 1;
