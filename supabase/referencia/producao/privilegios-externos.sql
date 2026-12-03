-- Grants em objetos de vault/auth/storage para papéis ffcmapp_* que o dump de esquema não traz.
-- Extraídos em 01/12/2026 do complemento usado para criar o projeto de produção a partir do
-- anterior (mesmo esquema). Só ACL: nenhum dado, senha ou segredo. Aplicado por
-- scripts/local/pilha-edge-local.sh.
-- Fontes: ajustes e complementos da criação do projeto (grants em extensions, vault, auth e storage).
grant DELETE on table vault.secrets to ffcmapp_agenda_vault_owner;
-- SELECT (id): o DELETE com WHERE precisa ler a coluna (20261125050000, 20261202150100).
grant SELECT (id) on table vault.secrets to ffcmapp_agenda_vault_owner;
grant execute on function extensions.digest(bytea,text) to ffcmapp_agenda_google_owner;
grant execute on function extensions.digest(bytea,text) to ffcmapp_agenda_vault_owner;
grant execute on function extensions.digest(bytea,text) to ffcmapp_atestado_verificador_owner;
grant execute on function extensions.hmac(bytea,bytea,text) to ffcmapp_atestado_verificador_owner;
grant execute on function extensions.hmac(bytea,bytea,text) to ffcmapp_email_hmac_owner;
grant execute on function vault.create_secret(text,text,text,uuid) to ffcmapp_agenda_vault_owner;
grant execute on function vault.create_secret(text,text,text,uuid) to ffcmapp_segredos_integracoes_owner;
-- SELECT (id, name): a tela de Credenciais lista os segredos (20261125020000, 20261202180000).
grant SELECT (id, name) on table vault.secrets to ffcmapp_segredos_integracoes_owner;
grant execute on function vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea) to ffcmapp_agenda_vault_owner;
grant execute on function vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea) to ffcmapp_atestado_vault_owner;
grant execute on function vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea) to ffcmapp_email_hmac_owner;
grant execute on function vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea) to ffcmapp_segredo_integracao_owner;
grant execute on function vault._crypto_aead_det_decrypt(bytea,bytea,bigint,bytea,bytea) to ffcmapp_vault_owner;
grant execute on function vault.update_secret(uuid,text,text,text,uuid) to ffcmapp_segredos_integracoes_owner;
grant SELECT on table vault.decrypted_secrets to ffcmapp_agenda_vault_owner;
grant SELECT on table vault.decrypted_secrets to ffcmapp_atestado_vault_owner;
grant SELECT on table vault.decrypted_secrets to ffcmapp_email_hmac_owner;
grant SELECT on table vault.decrypted_secrets to ffcmapp_segredo_integracao_owner;
grant SELECT on table vault.decrypted_secrets to ffcmapp_vault_owner;
grant usage on schema extensions to ffcmapp_agenda_google_owner;
grant usage on schema extensions to ffcmapp_agenda_vault_owner;
grant usage on schema extensions to ffcmapp_atestado_verificador_owner;
grant usage on schema extensions to ffcmapp_email_hmac_owner;
grant usage on schema storage to ffcmapp_financeiro_owner;
grant usage on schema storage to ffcmapp_turno_execucao_owner;
grant usage on schema vault to ffcmapp_agenda_google_owner;
grant usage on schema vault to ffcmapp_agenda_vault_owner;
grant usage on schema vault to ffcmapp_atestado_vault_owner;
grant usage on schema vault to ffcmapp_email_hmac_owner;
grant usage on schema vault to ffcmapp_segredo_integracao_owner;
grant usage on schema vault to ffcmapp_segredos_integracoes_owner;
grant usage on schema vault to ffcmapp_vault_owner;
