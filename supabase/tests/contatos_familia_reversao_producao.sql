-- [TESTE] Reversão da 2C-2. Roda no ensaio sobre o esquema de produção depois da migration
-- 20261220100000 e de `contatos_familia_producao.sql` (que termina em rollback). Duas rodadas na
-- mesma sessão: reverte → confere → reaplica; depois prova a guarda de reaplicação e o bloqueio
-- com contato da família gravado. Termina com a 2C-2 aplicada, como encontrou.
\set ON_ERROR_STOP on
\c - postgres

create or replace function pg_temp.ct_reversao_conferir(aplicada boolean) returns void language plpgsql as $$
declare
  coluna boolean := exists (select 1 from information_schema.columns where table_schema = 'cadastro'
    and table_name = 'contato_paciente' and column_name = 'familia_usuario_id');
  presente boolean := to_regprocedure('api.contato_familia(jsonb)') is not null
    and to_regclass('cadastro.alteracao_contato_familia') is not null
    and exists (select 1 from pg_roles where rolname = 'ffcmapp_contato_familia_owner')
    and coluna
    and position('contato_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) > 0;
  vestigio boolean := to_regprocedure('api.contato_familia(jsonb)') is not null
    or to_regclass('cadastro.alteracao_contato_familia') is not null
    or to_regprocedure('cadastro.impedir_alteracao_contato_familia()') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_contato_familia_owner')
    or exists (select 1 from pg_policies where policyname like 'contato_familia%')
    or coluna
    or exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.contatos_familia_ativa')
    or position('contato_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) > 0;
begin
  if aplicada and not presente then
    raise exception 'CONTATOS_FAMILIA_REVERSAO: reaplicação incompleta';
  end if;
  if not aplicada and vestigio then
    raise exception 'CONTATOS_FAMILIA_REVERSAO: reversão deixou vestígio';
  end if;
  -- A 2C-1 continua intacta nas duas direções.
  if to_regprocedure('api.cadastro_familia(jsonb)') is null
    or position('cadastro_familia:' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) = 0 then
    raise exception 'CONTATOS_FAMILIA_REVERSAO: a 2C-1 foi alterada';
  end if;
end $$;

select pg_temp.ct_reversao_conferir(true);
\ir ../drafts/20261220100000_contatos_familia_rollback.sql
select pg_temp.ct_reversao_conferir(false);
\ir ../migrations/20261220100000_contatos_familia.sql
select pg_temp.ct_reversao_conferir(true);
\ir ../drafts/20261220100000_contatos_familia_rollback.sql
select pg_temp.ct_reversao_conferir(false);
\ir ../migrations/20261220100000_contatos_familia.sql
select pg_temp.ct_reversao_conferir(true);

-- Reaplicar sobre a aplicação existente aborta sem mudar nada.
\set ON_ERROR_STOP off
\ir ../migrations/20261220100000_contatos_familia.sql
\set ON_ERROR_STOP on
select pg_temp.ct_reversao_conferir(true);

-- Com contato da família gravado, a reversão recusa e não remove nada.
\c - supabase_admin
create or replace function pg_temp.ct_reversao_conferir_presente() returns void language plpgsql as $$
begin
  if to_regclass('cadastro.alteracao_contato_familia') is null
    or to_regprocedure('api.contato_familia(jsonb)') is null
    or not exists (select 1 from information_schema.columns where table_schema = 'cadastro'
      and table_name = 'contato_paciente' and column_name = 'familia_usuario_id') then
    raise exception 'CONTATOS_FAMILIA_REVERSAO: o bloqueio não segurou a reversão';
  end if;
end $$;
\set ON_ERROR_STOP off
begin;
set local session_replication_role = replica;
insert into cadastro.alteracao_contato_familia(id, paciente_id, contato_id, contato_tipo, tipo, autor_id, vinculo_id,
    comando_id, valor_novo, envelope_contato)
  values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'email', 'inclusao', gen_random_uuid(), gen_random_uuid(),
    gen_random_uuid(),
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}',
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}');
set local session_replication_role = origin;
\ir ../drafts/20261220100000_contatos_familia_rollback.sql
rollback;
\set ON_ERROR_STOP on
select pg_temp.ct_reversao_conferir_presente();

do $$ begin raise notice 'CONTATOS_FAMILIA_REVERSAO_OK'; end $$;
