begin;

do $$
declare
  migrador name := current_user;
  precisa_set boolean := not pg_has_role(current_user, 'ffcmapp_segredo_integracao_owner', 'SET');
begin
  if precisa_set then
    execute format(
      'grant ffcmapp_segredo_integracao_owner to %I with inherit false, set true granted by %I',
      migrador, migrador
    );
  end if;

  set local role ffcmapp_segredo_integracao_owner;
  insert into identidade.referencias_integracao_vault (referencia, ativa, formato)
  values
    ('ffcmapp.integracao.google_calendar_client_id', true, 'token'),
    ('ffcmapp.integracao.google_calendar_client_secret', true, 'token')
  on conflict (referencia) do nothing;

  execute format('set local role %I', migrador);
  if precisa_set then
    execute format('revoke ffcmapp_segredo_integracao_owner from %I granted by %I', migrador, migrador);
  end if;
end
$$;

commit;
