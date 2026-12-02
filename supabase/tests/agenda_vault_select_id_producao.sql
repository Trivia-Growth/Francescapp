-- Prova sobre a base de produção: depois das migrations pendentes, o dono do cofre da agenda lê
-- a coluna id de vault.secrets, que o DELETE do segredo anterior exige (reconectar e
-- desconectar). Vermelha sem 20261202150100 (a referência de produção só tinha DELETE).
\set ON_ERROR_STOP on
do $$ begin
  if not has_column_privilege('ffcmapp_agenda_vault_owner', 'vault.secrets', 'id', 'SELECT')
     or not has_table_privilege('ffcmapp_agenda_vault_owner', 'vault.secrets', 'DELETE') then
    raise exception 'AGENDA_VAULT_SEM_SELECT_ID';
  end if;
  -- Nada além do previsto: sem SELECT na tabela inteira (o segredo cifrado fica fora).
  if has_table_privilege('ffcmapp_agenda_vault_owner', 'vault.secrets', 'SELECT')
     or has_column_privilege('ffcmapp_agenda_vault_owner', 'vault.secrets', 'secret', 'SELECT') then
    raise exception 'AGENDA_VAULT_SELECT_ALEM_DO_ID';
  end if;
  raise notice 'AGENDA_VAULT_SELECT_ID_OK';
end $$;
