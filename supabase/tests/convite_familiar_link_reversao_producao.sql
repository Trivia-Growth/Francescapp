-- [TESTE] Reversão do convite por link (20261221100000). Roda no ensaio sobre o esquema de produção
-- depois da migration e de `convite_familiar_link_producao.sql` (que termina em rollback). Duas
-- rodadas: reverte → confere → reaplica; prova a guarda de reaplicação e o bloqueio com link
-- gravado. Termina com a migration aplicada, como encontrou.
\set ON_ERROR_STOP on
\c - postgres

create or replace function pg_temp.cl_reversao_conferir(aplicada boolean) returns void language plpgsql as $$
declare
  presente boolean := to_regclass('identidade.convite_familiar_link') is not null
    and to_regclass('operacao.convite_familiar_link_limite') is not null
    and to_regprocedure('api.convite_familiar_link_privado(jsonb)') is not null
    and to_regprocedure('identidade.resgatar_link_convite_familiar(text,uuid)') is not null
    and to_regprocedure('identidade.link_convite_familiar_fechado(uuid,uuid)') is not null
    and exists (select 1 from pg_roles where rolname = 'ffcmapp_convite_link_owner')
    and exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.convite_familiar.link_ativo' and valor = 'false'::jsonb);
  vestigio boolean := to_regclass('identidade.convite_familiar_link') is not null
    or to_regclass('operacao.convite_familiar_link_limite') is not null
    or to_regprocedure('api.convite_familiar_link_privado(jsonb)') is not null
    or to_regprocedure('identidade.resgatar_link_convite_familiar(text,uuid)') is not null
    or to_regprocedure('identidade.link_convite_familiar_fechado(uuid,uuid)') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_convite_link_owner')
    or exists (select 1 from pg_policies where policyname like 'convite_link%')
    or exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.convite_familiar.link_ativo');
begin
  if aplicada and not presente then
    raise exception 'CONVITE_LINK_REVERSAO: reaplicação incompleta';
  end if;
  if not aplicada and vestigio then
    raise exception 'CONVITE_LINK_REVERSAO: reversão deixou vestígio';
  end if;
  -- O convite do #348 continua intacto nas duas direções.
  if to_regprocedure('api.reenvio_familiar_privado(jsonb)') is null
    or to_regprocedure('api.ativar_convite_familiar_privado(jsonb)') is null
    or to_regprocedure('identidade.prova_convite_familiar_vigente(uuid,uuid,uuid,text)') is null
    or not exists (select 1 from pg_policies where tablename = 'convite_familiar'
      and policyname = 'convite_familiar_update') then
    raise exception 'CONVITE_LINK_REVERSAO: o convite do #348 foi alterado';
  end if;
end $$;

select pg_temp.cl_reversao_conferir(true);
\ir ../drafts/20261221100000_convite_familiar_link_rollback.sql
select pg_temp.cl_reversao_conferir(false);
\ir ../migrations/20261221100000_convite_familiar_link.sql
select pg_temp.cl_reversao_conferir(true);
\ir ../drafts/20261221100000_convite_familiar_link_rollback.sql
select pg_temp.cl_reversao_conferir(false);
\ir ../migrations/20261221100000_convite_familiar_link.sql
select pg_temp.cl_reversao_conferir(true);

-- Reaplicar sobre a aplicação existente aborta sem mudar nada.
\set ON_ERROR_STOP off
\ir ../migrations/20261221100000_convite_familiar_link.sql
\set ON_ERROR_STOP on
select pg_temp.cl_reversao_conferir(true);

-- Com link gravado, a reversão recusa e não remove nada.
\c - supabase_admin
create or replace function pg_temp.cl_reversao_presente() returns void language plpgsql as $$
begin
  if to_regclass('identidade.convite_familiar_link') is null
    or to_regprocedure('api.convite_familiar_link_privado(jsonb)') is null
    or to_regprocedure('identidade.resgatar_link_convite_familiar(text,uuid)') is null
    or not exists (select 1 from pg_roles where rolname = 'ffcmapp_convite_link_owner')
    or not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.convite_familiar.link_ativo' and valor = 'false'::jsonb) then
    raise exception 'CONVITE_LINK_REVERSAO: o bloqueio não segurou a reversão';
  end if;
end $$;
\set ON_ERROR_STOP off
begin;
set local session_replication_role = replica;
insert into identidade.convite_familiar_link(convite_id, tentativa_id, token_digest, prova_cifrada, expira_em, gerado_por)
  values (gen_random_uuid(), gen_random_uuid(), repeat('a', 64),
    '{"formato":1,"nonce":"nnnnnnnnnnnnnnnn","ciphertext":"cccccccccccccccc"}', clock_timestamp() + interval '1 hour', gen_random_uuid());
set local session_replication_role = origin;
\ir ../drafts/20261221100000_convite_familiar_link_rollback.sql
rollback;
\set ON_ERROR_STOP on
select pg_temp.cl_reversao_presente();
