-- [TESTE] Reversão da 2B (revisão do #370, 14/12/2026). Roda no ensaio sobre o esquema de produção
-- depois da migration 20261219990000 e de `relato_portal_incorporacao_producao.sql` (que termina
-- em rollback, então não há marca). Duas rodadas na mesma sessão: reverte → confere → reaplica.
-- Por fim prova o bloqueio: com incorporação gravada, a reversão recusa e não muda nada. Termina
-- com a 2B aplicada, como encontrou.
\set ON_ERROR_STOP on
\c - postgres

create or replace function pg_temp.ri_reversao_conferir(aplicada boolean) returns void language plpgsql as $$
declare
  presente boolean := to_regprocedure('api.relato_portal_cm(jsonb)') is not null
    and to_regclass('cadastro.relato_portal_incorporacao') is not null
    and exists (select 1 from pg_roles where rolname = 'ffcmapp_relato_portal_cm_owner')
    and exists (select 1 from pg_trigger where tgrelid = 'cadastro.cadastro_relato_portal_original'::regclass
      and tgname = 'cadastro_relato_portal_original_imutavel');
  vestigio boolean := to_regprocedure('api.relato_portal_cm(jsonb)') is not null
    or to_regclass('cadastro.relato_portal_incorporacao') is not null
    or to_regprocedure('cadastro.impedir_alteracao_relato_portal_original()') is not null
    or to_regprocedure('cadastro.impedir_alteracao_relato_portal_incorporacao()') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_relato_portal_cm_owner')
    or exists (select 1 from pg_policies where policyname like 'relato_portal_cm%')
    or exists (select 1 from pg_trigger where tgrelid = 'cadastro.cadastro_relato_portal_original'::regclass
      and tgname = 'cadastro_relato_portal_original_imutavel');
begin
  if aplicada and not presente then
    raise exception 'RELATO_PORTAL_REVERSAO: reaplicação incompleta';
  end if;
  if not aplicada and vestigio then
    raise exception 'RELATO_PORTAL_REVERSAO: reversão deixou vestígio';
  end if;
  -- A 2A continua intacta nas duas direções.
  if to_regprocedure('api.cadastro_relato_portal(jsonb)') is null
    or to_regclass('cadastro.cadastro_relato_portal_original') is null then
    raise exception 'RELATO_PORTAL_REVERSAO: a 2A foi alterada';
  end if;
end $$;

select pg_temp.ri_reversao_conferir(true);
-- Rodada 1.
\ir ../drafts/20261219990000_relato_portal_incorporacao_rollback.sql
select pg_temp.ri_reversao_conferir(false);
\ir ../migrations/20261219990000_relato_portal_incorporacao.sql
select pg_temp.ri_reversao_conferir(true);
-- Rodada 2, na mesma sessão.
\ir ../drafts/20261219990000_relato_portal_incorporacao_rollback.sql
select pg_temp.ri_reversao_conferir(false);
\ir ../migrations/20261219990000_relato_portal_incorporacao.sql
select pg_temp.ri_reversao_conferir(true);

-- Reaplicar sobre a aplicação existente aborta sem mudar nada.
\set ON_ERROR_STOP off
\ir ../migrations/20261219990000_relato_portal_incorporacao.sql
\set ON_ERROR_STOP on
select pg_temp.ri_reversao_conferir(true);

-- Com incorporação gravada, a reversão recusa e não remove nada. A marca fictícia entra com as
-- verificações de chave estrangeira desligadas e sai junto com a transação recusada.
\c - supabase_admin
create or replace function pg_temp.ri_reversao_conferir_presente() returns void language plpgsql as $$
begin
  if to_regclass('cadastro.relato_portal_incorporacao') is null
    or to_regprocedure('api.relato_portal_cm(jsonb)') is null
    or not exists (select 1 from pg_roles where rolname = 'ffcmapp_relato_portal_cm_owner')
    or exists (select 1 from cadastro.relato_portal_incorporacao) then
    raise exception 'RELATO_PORTAL_REVERSAO: o bloqueio da incorporação não segurou a reversão';
  end if;
end $$;
\set ON_ERROR_STOP off
begin;
set local session_replication_role = replica;
insert into cadastro.relato_portal_incorporacao(relato_id, paciente_id, anamnese_versao, incorporado_por, request_id)
  values (gen_random_uuid(), gen_random_uuid(), 1, gen_random_uuid(), gen_random_uuid());
set local session_replication_role = origin;
\ir ../drafts/20261219990000_relato_portal_incorporacao_rollback.sql
rollback;
\set ON_ERROR_STOP on
select pg_temp.ri_reversao_conferir_presente();

do $$ begin raise notice 'RELATO_PORTAL_REVERSAO_OK'; end $$;
