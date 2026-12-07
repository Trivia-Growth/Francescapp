-- Disparo privativo a cada minuto, quando há conexão e trabalho devido.
-- Sem URL e chave no Vault, nenhuma requisição sai do banco.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;

grant ffcmapp_agenda_espelho_owner to current_user with inherit false, set true;
grant create on schema operacao to ffcmapp_agenda_espelho_owner;
select set_config('ffcmapp.espelho_migrador', current_user, true);
set local role ffcmapp_agenda_espelho_owner;
create function operacao.agenda_espelho_tem_pendencias() returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from identidade.agenda_espelho_conta)
    and exists (select 1 from operacao.agenda_espelho_profissional p where p.pendente_em <= clock_timestamp())
$$;
revoke all on function operacao.agenda_espelho_tem_pendencias() from public, anon, authenticated, service_role;
do $$
begin
  execute format('grant execute on function operacao.agenda_espelho_tem_pendencias() to %I',
    current_setting('ffcmapp.espelho_migrador'));
end $$;
reset role;
revoke create on schema operacao from ffcmapp_agenda_espelho_owner;
revoke ffcmapp_agenda_espelho_owner from current_user granted by current_user;

create function operacao.agenda_espelho_disparar() returns void
language plpgsql set search_path = '' as $$
declare endereco text; chave text;
begin
  if not operacao.agenda_espelho_tem_pendencias() then return; end if;
  select max(s.decrypted_secret) filter (where s.name = 'ffcmapp.agenda_espelho.despacho_url'),
    max(s.decrypted_secret) filter (where s.name = 'ffcmapp.agenda_espelho.despacho_chave')
    into endereco, chave
  from vault.decrypted_secrets s
  where s.name in ('ffcmapp.agenda_espelho.despacho_url', 'ffcmapp.agenda_espelho.despacho_chave');

  if endereco is null or chave is null or length(chave) not between 32 and 128
    or endereco !~ '^https://[a-z0-9.-]+/functions/v1/agenda-google/espelho-envio$' then
    return;
  end if;
  perform net.http_post(url := endereco, body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-ffcm-despacho', chave),
    timeout_milliseconds := 35000);
end $$;
revoke all on function operacao.agenda_espelho_disparar() from public, anon, authenticated, service_role;
select cron.schedule('ffcm-agenda-google-espelho', '* * * * *', 'select operacao.agenda_espelho_disparar()');
commit;
