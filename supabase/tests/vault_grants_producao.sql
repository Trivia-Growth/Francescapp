-- Prova sobre a base de produção: todo grant em vault.* que a cadeia de migrations concede existe
-- (supabase/referencia/producao/conferir-grants-vault.sql). Vermelha no estado atual de produção
-- (falta SELECT (id, name) em vault.secrets para ffcmapp_segredos_integracoes_owner); verde depois
-- de 20261202170000.
\set ON_ERROR_STOP on
-- A consulta de conferência é a mesma que a coordenação roda em produção (só leitura); aqui ela
-- vira tabela temporária para a asserção. O ensaio monta o repositório em /repo.
\set conferencia `cat /repo/supabase/referencia/producao/conferir-grants-vault.sql`
create temporary table vault_grants_conferencia as :conferencia
do $$
declare faltam text;
begin
  select string_agg(privilegio || ' ' || objeto || ' → ' || papel, '; ') into faltam
  from vault_grants_conferencia where not concedido;
  if faltam is not null then raise exception 'VAULT_GRANTS_FALTANDO: %', faltam; end if;
  raise notice 'VAULT_GRANTS_OK';
end $$;
