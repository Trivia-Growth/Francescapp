-- Restaura em produção os grants em vault.* que a cadeia de migrations concedia e o projeto de SP
-- não recebeu (o dump de esquema não traz grants em objetos do Vault). Achado: a tela de
-- Credenciais das integrações dava 503, porque ffcmapp_segredos_integracoes_owner não tem
-- SELECT (id, name) em vault.secrets (RPC com 42501); é o mesmo padrão do SELECT (id) da agenda
-- (20261202150100).
--
-- A lista é a mesma de supabase/referencia/producao/conferir-grants-vault.sql (consulta só de
-- leitura que compara o esperado com o atual). Só concede o que falta: o que já existe fica
-- como está, sem concessão duplicada por outro concedente. Nada além do que a cadeia concedia;
-- `update (name) on vault.secrets` fica de fora (não concedível pelo papel do projeto, e
-- substituído por vault.update_secret em 20261124160000). Ao fim, confere tudo.
-- Reversão: revogar, como postgres, só o que esta migration concedeu (ver a saída NOTICE).
begin;
do $$
declare
  g record;
  falta boolean;
begin
  for g in select * from (values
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
) esperado(tipo, objeto, privilegio, papel, origem) loop
    falta := not case g.tipo
      when 'schema' then has_schema_privilege(g.papel, g.objeto, g.privilegio)
      when 'tabela' then has_table_privilege(g.papel, g.objeto, g.privilegio)
      when 'coluna' then has_column_privilege(g.papel, split_part(g.objeto, '#', 1), split_part(g.objeto, '#', 2), g.privilegio)
      when 'funcao' then has_function_privilege(g.papel, g.objeto, g.privilegio)
    end;
    if falta then
      execute case g.tipo
        when 'schema' then format('grant %s on schema %s to %I', g.privilegio, g.objeto, g.papel)
        when 'tabela' then format('grant %s on table %s to %I', g.privilegio, g.objeto, g.papel)
        when 'coluna' then format('grant %s (%I) on table %s to %I', g.privilegio,
          split_part(g.objeto, '#', 2), split_part(g.objeto, '#', 1), g.papel)
        when 'funcao' then format('grant %s on function %s to %I', g.privilegio, g.objeto, g.papel)
      end;
      raise notice 'VAULT_GRANT_RESTAURADO: % % %', g.privilegio, g.objeto, g.papel;
    end if;
  end loop;
  -- GRANT sem opção de concessão só avisa: confere que tudo ficou concedido.
  for g in select * from (values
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
) esperado(tipo, objeto, privilegio, papel, origem) loop
    falta := not case g.tipo
      when 'schema' then has_schema_privilege(g.papel, g.objeto, g.privilegio)
      when 'tabela' then has_table_privilege(g.papel, g.objeto, g.privilegio)
      when 'coluna' then has_column_privilege(g.papel, split_part(g.objeto, '#', 1), split_part(g.objeto, '#', 2), g.privilegio)
      when 'funcao' then has_function_privilege(g.papel, g.objeto, g.privilegio)
    end;
    if falta then
      raise exception 'VAULT_GRANT_NAO_CONCEDIDO: % % %', g.privilegio, g.objeto, g.papel;
    end if;
  end loop;
end $$;
commit;
