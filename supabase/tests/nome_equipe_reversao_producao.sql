\set ON_ERROR_STOP on
-- Reversão de 20261219200000_nome_equipe numa transação única, como `postgres` (como faria o dono
-- com psql --single-transaction), e conferência contra a fotografia de antes
-- (nome_equipe_antes_producao.sql): corpos, ACL, SECURITY, configuração e donos idênticos; colunas,
-- papel, funções e policies novas ausentes.
begin;
\ir ../drafts/rollback_20261219200000_nome_equipe.sql
commit;
\c - supabase_admin
do $$ begin
 if exists(select 1 from public.nm_ensaio_antes a join pg_proc p on p.oid = a.assinatura::regprocedure
   where md5(p.prosrc) is distinct from a.fonte or p.proacl::text is distinct from a.acl or p.prosecdef is distinct from a.seguranca
    or p.proconfig::text is distinct from a.config or p.proowner::regrole::text is distinct from a.dono) then
  raise exception 'NM_REVERSAO_FUNCOES';
 end if;
 if exists(select 1 from public.nm_ensaio_antes_acl a where a.relname <> 'policies' and a.acl is distinct from
   (select c.relacl::text from pg_class c where c.relname = a.relname and c.relnamespace = 'identidade'::regnamespace))
  or (select acl from public.nm_ensaio_antes_acl where relname = 'policies') is distinct from
   (select string_agg(pol.polname, ',' order by pol.polname) from pg_policy pol
     where pol.polrelid in ('identidade.concessao_equipe'::regclass, 'identidade.acesso_gerenciado'::regclass)) then
  raise exception 'NM_REVERSAO_TABELAS';
 end if;
 if exists(select 1 from pg_attribute where attrelid = 'identidade.concessao_equipe'::regclass and attname in ('nome_cifrado', 'nome_versao') and not attisdropped)
  or exists(select 1 from pg_roles where rolname = 'ffcmapp_nome_equipe_owner')
  or to_regprocedure('api.nome_concessao_equipe_privado(jsonb)') is not null
  or to_regprocedure('operacao.gravar_nome_concessao_equipe_privada(jsonb)') is not null
  or to_regprocedure('identidade.nome_equipe_cifrado(uuid,jsonb)') is not null
  or exists(select 1 from pg_policy where polname like 'nome\_equipe\_%') then
  raise exception 'NM_REVERSAO_RESTOS';
 end if;
 drop table public.nm_ensaio_antes, public.nm_ensaio_antes_acl;
 raise notice 'NM_REVERSAO_OK';
end $$;
