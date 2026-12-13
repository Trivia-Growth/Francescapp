\set ON_ERROR_STOP on
-- Fotografia das funções e privilégios que 20261219200000_nome_equipe altera, tirada antes dela
-- no ensaio descartável (scripts/testar-nome-equipe-producao-local.sh). A prova de reversão
-- (nome_equipe_reversao_producao.sql) compara com esta fotografia e apaga a tabela.
\c - supabase_admin
create table public.nm_ensaio_antes as
 select p.oid::regprocedure::text assinatura, md5(p.prosrc) fonte, p.proacl::text acl, p.prosecdef seguranca,
   p.proconfig::text config, p.proowner::regrole::text dono
  from pg_proc p where p.oid in ('operacao.listar_concessoes_equipe_privado(jsonb)'::regprocedure,
   'operacao.habilitacao_plano_crise_privada(jsonb)'::regprocedure, 'operacao.financeiro_concessao_privada(jsonb)'::regprocedure,
   'operacao.criar_concessao_equipe_privado(jsonb)'::regprocedure);
create table public.nm_ensaio_antes_acl as
 select c.relname, c.relacl::text acl from pg_class c
  where c.oid in ('identidade.concessao_equipe'::regclass, 'identidade.acesso_gerenciado'::regclass)
 union all
 select 'policies', string_agg(pol.polname, ',' order by pol.polname) from pg_policy pol
  where pol.polrelid in ('identidade.concessao_equipe'::regclass, 'identidade.acesso_gerenciado'::regclass);
do $$ begin
 if (select count(*) from public.nm_ensaio_antes)<>4 then raise exception 'NM_ANTES_INCOMPLETO'; end if;
 raise notice 'NM_ANTES_OK';
end $$;
