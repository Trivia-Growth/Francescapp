-- [TESTE] Reversão da 2C-1 (revisão do #368, 14/12/2026). Roda no ensaio sobre o esquema de
-- produção depois da migration 20261219980000 e de `cadastro_familia_producao.sql` (que termina em
-- rollback, então não há histórico). Duas rodadas na mesma sessão: reverte → confere → reaplica.
-- Por fim prova o bloqueio: com histórico gravado, a reversão recusa e não muda nada. Termina com
-- a 2C-1 aplicada, como encontrou.
\set ON_ERROR_STOP on
-- Uma marca de leitura do tipo (a tabela é imutável): a reversão passa, a marca fica e a constraint
-- restaurada fica `not valid`; a reaplicação volta a validá-la.
\c - supabase_admin
begin;
set local session_replication_role = replica;
insert into cadastro.aviso_leitura(usuario_id, tipo, chave_origem, paciente_id)
  values (gen_random_uuid(), 'cadastro_familia', 'cadastro_familia:' || gen_random_uuid(), gen_random_uuid());
commit;
\c - postgres
-- Com a 2C-2 aplicada, a reversão da 2C-1 recusa (dependência) e a prova a reverte antes, na
-- ordem inversa da aplicação; no fim, reaplica a 2C-2.
select to_regprocedure('api.contato_familia(jsonb)') is not null as tem_contatos_familia \gset
\if :tem_contatos_familia
\set ON_ERROR_STOP off
\ir ../drafts/20261219980000_cadastro_familia_edicao_rollback.sql
\set ON_ERROR_STOP on
do $$
begin
  if to_regprocedure('api.cadastro_familia(jsonb)') is null then
    raise exception 'CADASTRO_FAMILIA_REVERSAO: a dependência da 2C-2 não segurou a reversão';
  end if;
end $$;
\ir ../drafts/20261220100000_contatos_familia_rollback.sql
\endif

create or replace function pg_temp.cf_reversao_conferir(aplicada boolean) returns void language plpgsql as $$
declare
  presente boolean := to_regprocedure('api.cadastro_familia(jsonb)') is not null
    and to_regclass('cadastro.alteracao_cadastro_familia') is not null
    and exists (select 1 from pg_roles where rolname = 'ffcmapp_cadastro_familia_owner')
    and exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.portal_familia.edicao_cadastro_ativa' and valor = 'false'::jsonb);
  vestigio boolean := to_regprocedure('api.cadastro_familia(jsonb)') is not null
    or to_regclass('cadastro.alteracao_cadastro_familia') is not null
    or to_regprocedure('cadastro.impedir_alteracao_cadastro_familia()') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_cadastro_familia_owner')
    or exists (select 1 from pg_policies where policyname like 'cadastro_familia%')
    or exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.edicao_cadastro_ativa');
  avisos boolean := position('cadastro_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) > 0
    or position('cadastro_familia' in pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure)) > 0
    or position('cadastro_familia' in (select pg_get_constraintdef(c.oid) from pg_constraint c
      where c.conrelid = 'cadastro.aviso_leitura'::regclass and c.conname = 'aviso_leitura_tipo_check')) > 0;
begin
  if aplicada and not (presente and avisos) then
    raise exception 'CADASTRO_FAMILIA_REVERSAO: reaplicação incompleta';
  end if;
  if not aplicada and (vestigio or avisos) then
    raise exception 'CADASTRO_FAMILIA_REVERSAO: reversão deixou vestígio';
  end if;
  -- O tipo de aviso da 3A continua intacto nas duas direções.
  if position('vinculo_profissional' in pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure)) = 0
    or ((select convalidated from pg_constraint c where c.conrelid = 'cadastro.aviso_leitura'::regclass
      and c.conname = 'aviso_leitura_tipo_check') is not true
      and not exists (select 1 from cadastro.aviso_leitura where tipo = 'cadastro_familia')) then
    raise exception 'CADASTRO_FAMILIA_REVERSAO: avisos anteriores alterados';
  end if;
end $$;

select pg_temp.cf_reversao_conferir(true);
-- Rodada 1.
\ir ../drafts/20261219980000_cadastro_familia_edicao_rollback.sql
select pg_temp.cf_reversao_conferir(false);
do $$
begin
  if not exists (select 1 from cadastro.aviso_leitura where tipo = 'cadastro_familia')
    or (select convalidated from pg_constraint c where c.conrelid = 'cadastro.aviso_leitura'::regclass
      and c.conname = 'aviso_leitura_tipo_check') is not false then
    raise exception 'CADASTRO_FAMILIA_REVERSAO: marca de leitura ou constraint fora do esperado';
  end if;
end $$;
\ir ../migrations/20261219980000_cadastro_familia_edicao.sql
select pg_temp.cf_reversao_conferir(true);
-- Rodada 2, na mesma sessão.
\ir ../drafts/20261219980000_cadastro_familia_edicao_rollback.sql
select pg_temp.cf_reversao_conferir(false);
\ir ../migrations/20261219980000_cadastro_familia_edicao.sql
select pg_temp.cf_reversao_conferir(true);

-- Reaplicar sobre a aplicação existente aborta sem mudar nada.
\set ON_ERROR_STOP off
\ir ../migrations/20261219980000_cadastro_familia_edicao.sql
\set ON_ERROR_STOP on
select pg_temp.cf_reversao_conferir(true);

-- Com histórico gravado, a reversão recusa e não remove nada. A alteração fictícia entra com as
-- verificações de chave estrangeira desligadas e sai junto com a transação recusada.
\c - supabase_admin
create or replace function pg_temp.cf_reversao_conferir_presente() returns void language plpgsql as $$
begin
  if to_regclass('cadastro.alteracao_cadastro_familia') is null
    or to_regprocedure('api.cadastro_familia(jsonb)') is null
    or not exists (select 1 from pg_roles where rolname = 'ffcmapp_cadastro_familia_owner')
    or exists (select 1 from cadastro.alteracao_cadastro_familia) then
    raise exception 'CADASTRO_FAMILIA_REVERSAO: o bloqueio do histórico não segurou a reversão';
  end if;
end $$;
\set ON_ERROR_STOP off
begin;
set local session_replication_role = replica;
insert into cadastro.alteracao_cadastro_familia(id, paciente_id, campo, tipo, autor_id, vinculo_id, comando_id,
    versao_resultado, valor_novo, envelope_cadastro)
  values (gen_random_uuid(), gen_random_uuid(), 'nome_preferencia', 'familia', gen_random_uuid(), gen_random_uuid(),
    gen_random_uuid(), 2,
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}',
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}');
set local session_replication_role = origin;
\ir ../drafts/20261219980000_cadastro_familia_edicao_rollback.sql
rollback;
\set ON_ERROR_STOP on
select pg_temp.cf_reversao_conferir_presente();

\c - postgres
\if :tem_contatos_familia
\ir ../migrations/20261220100000_contatos_familia.sql
\endif

do $$ begin raise notice 'CADASTRO_FAMILIA_REVERSAO_OK'; end $$;
