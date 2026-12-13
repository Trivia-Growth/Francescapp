\set ON_ERROR_STOP on
-- Reversão de 20261219200000_nome_equipe (transação própria, begin/commit no arquivo), como `postgres`, e conferência contra a fotografia de antes
-- (nome_equipe_antes_ensaio.sql): corpos, ACL, SECURITY, configuração e donos idênticos; colunas,
-- papel, funções e policies novas ausentes.
\ir ../drafts/rollback_20261219200000_nome_equipe.sql
-- Rodar de novo não falha nem muda nada (reversão interrompida pode ser repetida).
\ir ../drafts/rollback_20261219200000_nome_equipe.sql
\c - supabase_admin
do $$
declare diferenca text;
begin
 select string_agg(format('%s fonte=%s acl=%s/%s sec=%s cfg=%s/%s dono=%s/%s', a.assinatura, md5(p.prosrc) = a.fonte,
   p.proacl::text, a.acl, p.prosecdef = a.seguranca, p.proconfig::text, a.config, p.proowner::regrole::text, a.dono), '; ')
  into diferenca
  from public.nm_ensaio_antes a join pg_proc p on p.oid = a.assinatura::regprocedure
  where md5(p.prosrc) is distinct from a.fonte or p.proacl::text is distinct from a.acl or p.prosecdef is distinct from a.seguranca
   or p.proconfig::text is distinct from a.config or p.proowner::regrole::text is distinct from a.dono;
 if diferenca is not null then raise exception 'NM_REVERSAO_FUNCOES %', diferenca; end if;
 select string_agg(format('%s: antes=%s depois=%s', a.relname, a.acl, d.acl), '; ') into diferenca
  from public.nm_ensaio_antes_acl a
  join (select c.oid::regclass::text relname, c.relacl::text acl from pg_class c
  where c.oid::regclass::text in ('identidade.concessao_equipe','identidade.acesso_gerenciado','public.usuario','identidade.configuracao_auth_nativo','identidade.excecao_tecnica','identidade.sessao','operacao.requisicao','auditoria.evento')
 union all
 select 'policies', string_agg(pol.polname, ',' order by pol.polname) from pg_policy pol
  where pol.polrelid::regclass::text in ('identidade.concessao_equipe','identidade.acesso_gerenciado','public.usuario','identidade.configuracao_auth_nativo','identidade.excecao_tecnica','identidade.sessao','operacao.requisicao','auditoria.evento')) d
   on d.relname = a.relname
  where d.acl is distinct from a.acl;
 if diferenca is not null then raise exception 'NM_REVERSAO_TABELAS %', diferenca; end if;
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
