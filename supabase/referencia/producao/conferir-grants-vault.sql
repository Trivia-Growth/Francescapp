-- Conferência SÓ DE LEITURA: cada grant em vault.* que a cadeia de migrations do main concede a
-- papéis ffcmapp_*, e se ele existe no banco onde a consulta roda (produção ou ensaio local).
-- Linhas com `concedido = false` são o que falta. Não escreve nada.
--
-- Fora da lista, de propósito: `update (name) on vault.secrets` para
-- ffcmapp_segredos_integracoes_owner (20261125020000). O papel administrativo do projeto
-- Supabase não pode concedê-lo (GRANT só avisa), e 20261124160000 trocou esse uso por
-- vault.update_secret, que está na lista.
select objeto, privilegio, papel,
  case tipo
    when 'schema' then has_schema_privilege(papel, objeto, privilegio)
    when 'tabela' then has_table_privilege(papel, objeto, privilegio)
    when 'coluna' then has_column_privilege(papel, split_part(objeto, '#', 1), split_part(objeto, '#', 2), privilegio)
    when 'funcao' then has_function_privilege(papel, objeto, privilegio)
  end as concedido,
  origem
from (values
  ('schema', 'vault', 'USAGE', 'ffcmapp_vault_owner', '20261027170000'),
  ('schema', 'vault', 'USAGE', 'ffcmapp_atestado_vault_owner', '20261104120000'),
  ('schema', 'vault', 'USAGE', 'ffcmapp_email_hmac_owner', '20261105130000'),
  ('schema', 'vault', 'USAGE', 'ffcmapp_segredo_integracao_owner', '20261119100000'),
  ('schema', 'vault', 'USAGE', 'ffcmapp_segredos_integracoes_owner', '20261125020000'),
  ('schema', 'vault', 'USAGE', 'ffcmapp_agenda_google_owner', '20261125050000'),
  ('schema', 'vault', 'USAGE', 'ffcmapp_agenda_vault_owner', '20261125050000'),
  ('tabela', 'vault.decrypted_secrets', 'SELECT', 'ffcmapp_vault_owner', '20261027170000'),
  ('tabela', 'vault.decrypted_secrets', 'SELECT', 'ffcmapp_atestado_vault_owner', '20261104120000'),
  ('tabela', 'vault.decrypted_secrets', 'SELECT', 'ffcmapp_email_hmac_owner', '20261105130000'),
  ('tabela', 'vault.decrypted_secrets', 'SELECT', 'ffcmapp_segredo_integracao_owner', '20261119100000'),
  ('tabela', 'vault.decrypted_secrets', 'SELECT', 'ffcmapp_agenda_vault_owner', '20261125050000'),
  ('funcao', 'vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea)', 'EXECUTE', 'ffcmapp_vault_owner', '20261027170000'),
  ('funcao', 'vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea)', 'EXECUTE', 'ffcmapp_atestado_vault_owner', '20261104120000'),
  ('funcao', 'vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea)', 'EXECUTE', 'ffcmapp_email_hmac_owner', '20261105130000'),
  ('funcao', 'vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea)', 'EXECUTE', 'ffcmapp_segredo_integracao_owner', '20261119100000'),
  ('funcao', 'vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea)', 'EXECUTE', 'ffcmapp_agenda_vault_owner', '20261125050000'),
  ('funcao', 'vault.create_secret(text,text,text,uuid)', 'EXECUTE', 'ffcmapp_segredos_integracoes_owner', '20261125020000'),
  ('funcao', 'vault.create_secret(text,text,text,uuid)', 'EXECUTE', 'ffcmapp_agenda_vault_owner', '20261125050000'),
  ('funcao', 'vault.update_secret(uuid,text,text,text,uuid)', 'EXECUTE', 'ffcmapp_segredos_integracoes_owner', '20261124160000'),
  ('coluna', 'vault.secrets#id', 'SELECT', 'ffcmapp_segredos_integracoes_owner', '20261125020000'),
  ('coluna', 'vault.secrets#name', 'SELECT', 'ffcmapp_segredos_integracoes_owner', '20261125020000'),
  ('coluna', 'vault.secrets#id', 'SELECT', 'ffcmapp_agenda_vault_owner', '20261125050000, 20261202150100'),
  ('tabela', 'vault.secrets', 'DELETE', 'ffcmapp_agenda_vault_owner', '20261125050000')
) esperado(tipo, objeto, privilegio, papel, origem)
order by concedido, objeto, papel;
