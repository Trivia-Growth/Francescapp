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

-- Um recibo operacional por integração. Não guarda URL, chave ou corpo HTTP.
create table operacao.agenda_espelho_despacho (
  unico boolean primary key default true check (unico),
  resultado text not null check (resultado in ('aguardando_edge','ok','falhas_na_fila',
    'refresh_falhou','edge_falhou','cron_sem_configuracao','cron_falhou',
    'transporte_falhou','sem_credencial')),
  resultado_em timestamptz not null default clock_timestamp(),
  requisicao bigint,
  enviado_em timestamptz
);
alter table operacao.agenda_espelho_despacho enable row level security;
alter table operacao.agenda_espelho_despacho force row level security;
revoke all on operacao.agenda_espelho_despacho from public, anon, authenticated, service_role;
grant select (resultado, resultado_em) on operacao.agenda_espelho_despacho to ffcmapp_agenda_espelho_owner;
create policy agenda_espelho_status on operacao.agenda_espelho_despacho for select to ffcmapp_agenda_espelho_owner using (true);
do $$
begin
  execute format('create policy agenda_espelho_cron on operacao.agenda_espelho_despacho to %I using (true)', current_user);
end $$;

create function operacao.agenda_espelho_resultado_despacho(p_resultado text) returns void
language sql security definer set search_path = '' as $$
  insert into operacao.agenda_espelho_despacho (resultado) values (p_resultado)
  on conflict (unico) do update set resultado = excluded.resultado, resultado_em = excluded.resultado_em
$$;
revoke all on function operacao.agenda_espelho_resultado_despacho(text) from public, anon, authenticated, service_role;
grant execute on function operacao.agenda_espelho_resultado_despacho(text) to ffcmapp_agenda_espelho_executor;

create function operacao.agenda_espelho_disparar() returns void
language plpgsql set search_path = '' as $$
declare
  endereco text;
  chave text;
  envio bigint;
  anterior operacao.agenda_espelho_despacho;
  recebido boolean;
  chegou boolean;
  enviado timestamptz;
begin
  select * into anterior from operacao.agenda_espelho_despacho where unico for update;
  if anterior.requisicao is not null then
    select coalesce(not r.timed_out and r.status_code between 200 and 299, false)
      into recebido from net._http_response r where r.id = anterior.requisicao;
    chegou := found;
    if not chegou and anterior.enviado_em > clock_timestamp() - interval '1 minute' then return; end if;
    if anterior.resultado_em <= anterior.enviado_em then
      perform operacao.agenda_espelho_resultado_despacho(case when recebido then 'ok' else 'transporte_falhou' end);
    end if;
    update operacao.agenda_espelho_despacho set requisicao = null where unico;
  end if;
  if not operacao.agenda_espelho_tem_pendencias() then return; end if;
  select max(s.decrypted_secret) filter (where s.name = 'ffcmapp.agenda_espelho.despacho_url'),
    max(s.decrypted_secret) filter (where s.name = 'ffcmapp.agenda_espelho.despacho_chave')
    into endereco, chave
  from vault.decrypted_secrets s
  where s.name in ('ffcmapp.agenda_espelho.despacho_url', 'ffcmapp.agenda_espelho.despacho_chave');

  if endereco is null or chave is null or length(chave) not between 32 and 128
    or endereco !~ '^https://[a-z0-9.-]+/functions/v1/agenda-google/espelho-envio$' then
    perform operacao.agenda_espelho_resultado_despacho('cron_sem_configuracao');
    return;
  end if;
  envio := net.http_post(url := endereco, body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-ffcm-despacho', chave),
    timeout_milliseconds := 35000);
  enviado := clock_timestamp();
  insert into operacao.agenda_espelho_despacho (resultado, resultado_em, requisicao, enviado_em)
    values ('aguardando_edge', enviado, envio, enviado)
  on conflict (unico) do update set requisicao = excluded.requisicao, enviado_em = excluded.enviado_em;
exception when others then
  perform operacao.agenda_espelho_resultado_despacho('cron_falhou');
end $$;
revoke all on function operacao.agenda_espelho_disparar() from public, anon, authenticated, service_role;
select cron.schedule('ffcm-agenda-google-espelho', '* * * * *', 'select operacao.agenda_espelho_disparar()');
commit;
