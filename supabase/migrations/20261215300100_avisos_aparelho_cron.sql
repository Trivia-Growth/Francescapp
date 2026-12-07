-- Item 36: agenda a varredura, o resumo diário e o disparo do envio pela Edge.
-- pg_cron e pg_net são nativos do Supabase; ausência de extensão bloqueia a aplicação, nunca
-- vira job silencioso. O disparo lê do Vault o endereço da função de envio e a chave que ela
-- confere (`ffcmapp.push.despacho_url`, `ffcmapp.push.despacho_chave`); sem os dois, não chama nada.
-- O corpo do pedido é vazio: a Edge busca a fila com o próprio papel executor.
-- Reversão: cron.unschedule dos três jobs e drop de `operacao.avisos_aparelho_disparar()`.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Dona: o migrador (o mesmo usuário dos jobs). Nenhum papel da aplicação recebe EXECUTE.
create function operacao.avisos_aparelho_disparar() returns void
language plpgsql set search_path = '' as $$
declare endereco text; chave text;
begin
  if not exists (select 1 from operacao.aviso_aparelho_fila f where f.enviado_em is null
    and f.criado_em > clock_timestamp() - interval '1 day') then
    return;
  end if;
  select max(s.decrypted_secret) filter (where s.name = 'ffcmapp.push.despacho_url'),
    max(s.decrypted_secret) filter (where s.name = 'ffcmapp.push.despacho_chave')
    into endereco, chave
  from vault.decrypted_secrets s
  where s.name in ('ffcmapp.push.despacho_url', 'ffcmapp.push.despacho_chave');
  if endereco is null or chave is null or endereco !~ '^https://[a-z0-9.-]+/functions/v1/avisos-aparelho-envio$' then
    return;
  end if;
  perform net.http_post(url := endereco, body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-ffcm-despacho', chave),
    timeout_milliseconds := 30000);
end $$;
revoke all on function operacao.avisos_aparelho_disparar() from public, anon, authenticated, service_role;

select cron.schedule('ffcm-avisos-aparelho-envio', '* * * * *', 'select operacao.avisos_aparelho_disparar()');
select cron.schedule('ffcm-avisos-aparelho-varredura', '*/15 * * * *', 'select operacao.avisos_aparelho_varrer()');
-- 11h UTC = 8h em São Paulo (sem horário de verão desde 2019).
select cron.schedule('ffcm-avisos-aparelho-resumo', '0 11 * * *', 'select operacao.avisos_aparelho_resumo_diario()');
