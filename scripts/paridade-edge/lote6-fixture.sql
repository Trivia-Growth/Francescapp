-- Complemento fictício da fixture plano.sql e da agenda do #157, na pilha descartável.
begin;
update identidade.configuracao_sistema set valor = 'true'
  where chave in ('ffcm.transcricao.ativa', 'ffcm.exportacao.ativa');
insert into identidade.referencias_integracao_vault (referencia, formato)
  values ('ffcmapp.integracao.openrouter', 'token')
  on conflict (referencia) do update set ativa = true;
select vault.create_secret(
  'chave-ficticia-local-openrouter', 'ffcmapp.integracao.openrouter', 'fixture local fictícia'
)
where not exists (select from vault.secrets where name = 'ffcmapp.integracao.openrouter');

-- Os papéis privilegiados tampouco ganham acesso direto sem a identidade/atestado da operação.
do $$
declare papel text;
begin
  foreach papel in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(papel, 'identidade.agenda_google_operacao_privada(jsonb,text)', 'execute')
       or has_function_privilege(papel, 'identidade.ler_segredo_integracao_vault(text)', 'execute') then
      raise exception 'RPC privada de integração acessível pelo papel %', papel;
    end if;
  end loop;
  -- A pilha Supabase administra sua própria service_role. A aplicação não a usa no
  -- pooler, e os papéis de cliente jamais podem ler a view do Vault.
  if has_table_privilege('anon', 'vault.decrypted_secrets', 'select')
     or has_table_privilege('authenticated', 'vault.decrypted_secrets', 'select') then
    raise exception 'Vault acessível por papel de cliente';
  end if;
  if not has_function_privilege('ffcmapp_agenda_google_executor',
      'identidade.agenda_google_operacao_privada(jsonb,text)', 'execute') then
    raise exception 'Executor local da agenda sem grant';
  end if;
end $$;
commit;
