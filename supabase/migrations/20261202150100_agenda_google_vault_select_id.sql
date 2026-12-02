-- O dono do cofre da agenda apaga o segredo anterior ao reconectar e ao desconectar
-- (`delete from vault.secrets where id = ...` em identidade.agenda_google_vault). DELETE com
-- WHERE precisa ler a coluna: sem SELECT (id), "permission denied for table secrets". A
-- 20261125050000 já concedia `select (id), delete on vault.secrets`; a referência de
-- privilégios de produção (supabase/referencia/producao/privilegios-externos.sql) só tinha o
-- DELETE. Não se sabe se produção tem o SELECT (id): a concessão é idempotente (repetir GRANT
-- não muda nada) e é conferida logo depois, porque GRANT sem a opção de concessão só avisa.
-- Rollback: revoke select (id) on vault.secrets from ffcmapp_agenda_vault_owner;
begin;
grant select (id) on vault.secrets to ffcmapp_agenda_vault_owner;
do $$ begin
  if not has_column_privilege('ffcmapp_agenda_vault_owner', 'vault.secrets', 'id', 'SELECT') then
    raise exception 'AGENDA_VAULT_SELECT_ID_NAO_CONCEDIDO';
  end if;
end $$;
commit;
