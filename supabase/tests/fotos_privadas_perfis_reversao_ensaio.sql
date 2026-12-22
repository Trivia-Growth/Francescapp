\set ON_ERROR_STOP on
-- Reversão de 20261219600000_fotos_privadas_perfis (supabase/drafts/rollback_...), como `postgres`,
-- conferida contra a fotografia de fotos_privadas_perfis_antes_ensaio.sql.
-- 1. Com uma foto vigente (fictícia, sem imagem) a reversão aborta e não toca em nada.
-- 2. Com o descarte declarado na sessão ela passa; repetida, não falha.
-- 3. O catálogo inteiro volta a ser o de antes da migration.

\c - supabase_admin
-- Linha fictícia direto na tabela: a chave estrangeira fica de fora (réplica) porque o ensaio não
-- tem usuários; o conteúdo é um objeto qualquer, sem bytes de imagem.
set session_replication_role = replica;
insert into identidade.foto_perfil(usuario_id, revisao, conteudo)
  values ('b4800000-0000-4000-8000-00000000f070', 'b4800000-0000-4000-8000-00000000f071', '{"formato":1}');
reset session_replication_role;

\c - postgres
\set ON_ERROR_STOP off
\ir ../drafts/rollback_20261219600000_fotos_privadas_perfis.sql
\set ON_ERROR_STOP on
\c - supabase_admin
do $$ begin
  if to_regclass('identidade.foto_perfil') is null
    or not exists(select 1 from identidade.foto_perfil where conteudo is not null)
    or to_regprocedure('api.foto_perfil_privada(jsonb)') is null
    or not exists(select 1 from pg_roles where rolname = 'ffcmapp_foto_perfil_owner')
    or not exists(select 1 from pg_policy where polname = 'foto_perfil_usuario')
    or pg_has_role('postgres', 'ffcmapp_foto_perfil_owner', 'SET') then
    raise exception 'FOTO_REVERSAO_GUARDA_FALHOU';
  end if;
  raise notice 'FOTO_REVERSAO_GUARDA_OK';
end $$;

\c - postgres
set ffcm.reversao_fotos_perfis = 'descartar_fotos';
\ir ../drafts/rollback_20261219600000_fotos_privadas_perfis.sql
reset ffcm.reversao_fotos_perfis;
-- Repetir (reversão interrompida pode ser rodada de novo) não falha nem muda nada.
\ir ../drafts/rollback_20261219600000_fotos_privadas_perfis.sql

\c - supabase_admin
do $$
declare diferenca text;
begin
  select string_agg(lado || ' ' || item, E'\n' order by item, lado) into diferenca from (
    (select 'so_antes' lado, item from ensaio_foto.antes except select 'so_antes', item from ensaio_foto.impressao())
    union all
    (select 'so_depois', item from ensaio_foto.impressao() except select 'so_depois', item from ensaio_foto.antes)
  ) d;
  if diferenca is not null then raise exception E'FOTO_REVERSAO_CATALOGO_DIFERENTE\n%', diferenca; end if;
  drop schema ensaio_foto cascade;
  raise notice 'FOTO_REVERSAO_OK';
end $$;
