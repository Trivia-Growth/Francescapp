\set ON_ERROR_STOP on
-- Fotografia do catálogo tirada antes de 20261219210000_fotos_privadas_perfis no ensaio descartável
-- (scripts/testar-fotos-privadas-perfis-producao-local.sh). A prova de reversão
-- (fotos_privadas_perfis_reversao_ensaio.sql) compara o catálogo inteiro com ela e apaga o esquema
-- `ensaio_foto`, que fica fora da própria fotografia.
\c - supabase_admin
create schema ensaio_foto;
create function ensaio_foto.impressao() returns table(item text) language sql stable as $f$
  with ns as (
    select oid, nspname from pg_namespace
     where nspname not in ('pg_catalog', 'information_schema', 'ensaio_foto') and nspname !~ '^pg_(toast|temp)')
  select format('esquema %s dono=%s acl=%s', n.nspname, n.nspowner::regrole, n.nspacl)
    from pg_namespace n join ns on ns.oid = n.oid
  union all
  select format('rel %s.%s tipo=%s dono=%s acl=%s rls=%s/%s', ns.nspname, c.relname, c.relkind, c.relowner::regrole,
      c.relacl, c.relrowsecurity, c.relforcerowsecurity)
    from pg_class c join ns on ns.oid = c.relnamespace
  union all
  select format('col %s.%s.%s tipo=%s nn=%s gerada=%s acl=%s', ns.nspname, c.relname, a.attname,
      format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attgenerated, a.attacl)
    from pg_attribute a join pg_class c on c.oid = a.attrelid join ns on ns.oid = c.relnamespace
   where a.attnum > 0 and not a.attisdropped
  union all
  select format('restricao %s %s %s', k.conrelid::regclass, k.conname, pg_get_constraintdef(k.oid))
    from pg_constraint k join ns on ns.oid = k.connamespace
  union all
  select format('policy %s %s cmd=%s perm=%s papeis=%s using=%s check=%s', p.polrelid::regclass, p.polname, p.polcmd,
      p.polpermissive, p.polroles::regrole[], pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid))
    from pg_policy p
  union all
  select format('funcao %s dono=%s fonte=%s acl=%s definer=%s cfg=%s', f.oid::regprocedure, f.proowner::regrole,
      md5(f.prosrc), f.proacl, f.prosecdef, f.proconfig)
    from pg_proc f join ns on ns.oid = f.pronamespace
  union all
  select format('gatilho %s %s fn=%s', t.tgrelid::regclass, t.tgname, t.tgfoid::regprocedure)
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join ns on ns.oid = c.relnamespace
   where not t.tgisinternal
  union all
  select format('papel %s super=%s login=%s heranca=%s createrole=%s createdb=%s bypassrls=%s replicacao=%s',
      r.rolname, r.rolsuper, r.rolcanlogin, r.rolinherit, r.rolcreaterole, r.rolcreatedb, r.rolbypassrls, r.rolreplication)
    from pg_roles r
  union all
  select format('membro %s em %s por %s admin=%s heranca=%s set=%s', m.member::regrole, m.roleid::regrole,
      m.grantor::regrole, m.admin_option, m.inherit_option, m.set_option)
    from pg_auth_members m
  union all
  select format('acl_padrao %s %s %s %s', d.defaclrole::regrole, d.defaclnamespace::regnamespace, d.defaclobjtype, d.defaclacl)
    from pg_default_acl d
$f$;
create table ensaio_foto.antes as select item from ensaio_foto.impressao();
do $$ begin
  if (select count(*) from ensaio_foto.antes where item like 'policy %') = 0
    or (select count(*) from ensaio_foto.antes where item like 'membro %') = 0
    or exists(select 1 from ensaio_foto.antes where item like '%foto_perfil%') then
    raise exception 'FOTO_ANTES_INCOMPLETO';
  end if;
  raise notice 'FOTO_ANTES_OK';
end $$;
