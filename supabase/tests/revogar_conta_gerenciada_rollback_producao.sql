\set ON_ERROR_STOP on
-- O rascunho de rollback de 20261212500000 roda como `postgres` (sem ser dono das funções de
-- `ffcmapp_acessos_owner`) e deixa o esquema como antes; depois a migration é reaplicada para as
-- provas seguintes. Antes da correção, o DROP direto falhava por falta de propriedade.
-- Roda depois de revogar_conta_gerenciada_concorrencia_producao.sql, que deixa uma conta
-- revogada gravada: primeiro a recusa, depois a reativação fictícia e o rollback.
\c - postgres
\set ON_ERROR_STOP off
\i /repo/supabase/drafts/20261212500000_revogar_conta_gerenciada_rollback.sql
rollback;
\set ON_ERROR_STOP on
do $$ begin
 if exists (select 1 from identidade.acesso_gerenciado where estado = 'revogado')
  and to_regclass('identidade.revogacao_acesso_gerenciado') is null then
  raise exception 'ROLLBACK_SEM_RECUSA';
 end if;
end $$;
\c - supabase_admin
update identidade.acesso_gerenciado set estado = 'ativo' where estado = 'revogado';
\c - postgres
\i /repo/supabase/drafts/20261212500000_revogar_conta_gerenciada_rollback.sql
do $$ begin
 if to_regclass('identidade.revogacao_acesso_gerenciado') is not null
  or to_regprocedure('api.revogacao_acesso_gerenciado_privado(jsonb)') is not null
  or to_regprocedure('identidade.estado_conta_gerenciada(uuid)') is not null
  or to_regprocedure('auth_privado.aplicar_estado_conta_gerenciada(uuid)') is not null
  or position('revogado' in (select pg_get_constraintdef(oid) from pg_constraint where conname = 'acesso_gerenciado_estado_check')) > 0
  or exists (select 1 from pg_policy where polname like 'acessos\_%revoga%' escape '\' or polname = 'acessos_excecao_tecnica')
  or has_column_privilege('ffcmapp_acessos_owner', 'public.usuario', 'ativo', 'UPDATE')
  or not has_column_privilege('ffcmapp_acessos_owner', 'public.usuario', 'versao', 'UPDATE')
  or pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET') then
  raise exception 'ROLLBACK_INCOMPLETO';
 end if;
 raise notice 'RV_ROLLBACK_DESFAZ_OK';
end $$;
\i /repo/supabase/migrations/20261212500000_revogar_conta_gerenciada.sql
do $$ begin
 if to_regprocedure('api.revogacao_acesso_gerenciado_privado(jsonb)') is null then raise exception 'REAPLICACAO_FALHOU'; end if;
 raise notice 'RV_ROLLBACK_REAPLICA_OK';
end $$;
