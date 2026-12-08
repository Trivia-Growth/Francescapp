-- Consentimento da conta institucional. A credencial é independente da agenda pessoal.
begin;
set local lock_timeout = '5s';

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (gen_random_uuid(), 'ffcm.agenda_google.espelho_ativo', 'false', 'booleano', 'Espelho no Google Agenda',
  'Permite consentir a conta institucional para espelhar a Agenda de cada profissional.', 'administracao');

create role ffcmapp_agenda_espelho_oauth_executor nologin noinherit nobypassrls;
grant usage on schema identidade to ffcmapp_agenda_espelho_oauth_executor, ffcmapp_agenda_espelho_executor;
grant ffcmapp_agenda_espelho_owner to current_user with inherit false, set true;
grant usage, create on schema identidade to ffcmapp_agenda_espelho_owner;
grant select (usuario_id, session_id, concessao_id, revogada_em, encerrada_em)
  on identidade.sessao to ffcmapp_agenda_espelho_owner;
grant update (revogada_em) on identidade.sessao to ffcmapp_agenda_espelho_owner;
grant update (ativo) on public.usuario to ffcmapp_agenda_espelho_owner;
grant update (estado) on identidade.concessao_equipe to ffcmapp_agenda_espelho_owner;
create policy agenda_espelho_sessao_lock on identidade.sessao for update to ffcmapp_agenda_espelho_owner using (true) with check (false);
create policy agenda_espelho_admin_lock on public.usuario for update to ffcmapp_agenda_espelho_owner using (true) with check (false);
create policy agenda_espelho_admin_lock on identidade.concessao_equipe for update to ffcmapp_agenda_espelho_owner using (true) with check (false);
create policy agenda_espelho_sessao on identidade.sessao for select to ffcmapp_agenda_espelho_owner using (true);
grant update (valor) on identidade.configuracao_sistema to ffcmapp_agenda_espelho_owner;
create policy agenda_espelho_config_lock on identidade.configuracao_sistema for update to ffcmapp_agenda_espelho_owner using (true) with check (false);
grant select (chave, valor, exposicao, tipo) on identidade.configuracao_sistema to ffcmapp_agenda_espelho_owner;
create policy agenda_espelho_config on identidade.configuracao_sistema for select to ffcmapp_agenda_espelho_owner using (true);

-- Helpers com nome fixo no Vault. Seu papel executor não tem grants de acesso direto ao Vault.
create function identidade.agenda_espelho_guardar_token(p_refresh text) returns void
language plpgsql security definer set search_path = '' as $$
declare segredo uuid;
begin
  select id into segredo from vault.secrets where name = 'ffcmapp.agenda_espelho.refresh';
  if segredo is null then
    perform vault.create_secret(p_refresh, 'ffcmapp.agenda_espelho.refresh', 'Credencial OAuth do espelho institucional', null);
  else
    perform vault.update_secret(segredo, p_refresh, 'ffcmapp.agenda_espelho.refresh', 'Credencial OAuth do espelho institucional', null);
  end if;
end $$;
revoke all on function identidade.agenda_espelho_guardar_token(text) from public, anon, authenticated, service_role;
grant execute on function identidade.agenda_espelho_guardar_token(text) to ffcmapp_agenda_espelho_owner;

select set_config('ffcmapp.espelho_oauth_migrador', current_user, true);
set local role ffcmapp_agenda_espelho_owner;
create table identidade.agenda_espelho_state (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  geracao bigint generated always as identity unique,
  usuario_id uuid not null,
  sessao_id uuid not null,
  selado text not null check (length(selado) between 1 and 2048),
  expira_em timestamptz not null default (clock_timestamp() + interval '10 minutes'),
  consumido boolean not null default false
);
create index agenda_espelho_state_expira_idx on identidade.agenda_espelho_state (expira_em);
create table identidade.agenda_espelho_conta (
  unica boolean primary key default true check (unica),
  subject text not null check (length(subject) between 1 and 255),
  geracao bigint not null,
  email text not null check (email ~ '^agenda@[a-z0-9.-]+$' and length(email) <= 254),
  conectada_por uuid not null,
  conectada_em timestamptz not null default clock_timestamp()
);
alter table identidade.agenda_espelho_state enable row level security;
alter table identidade.agenda_espelho_state force row level security;
alter table identidade.agenda_espelho_conta enable row level security;
alter table identidade.agenda_espelho_conta force row level security;
create policy agenda_espelho_dono on identidade.agenda_espelho_state to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_dono on identidade.agenda_espelho_conta to ffcmapp_agenda_espelho_owner using (true);
revoke all on identidade.agenda_espelho_state, identidade.agenda_espelho_conta from public, anon, authenticated, service_role;
revoke all on sequence identidade.agenda_espelho_state_geracao_seq from public, anon, authenticated, service_role;

create function identidade.agenda_espelho_autorizar_admin(p_usuario uuid, p_sessao uuid, p_exigir_ativo boolean default true) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from identidade.sessao s join public.usuario u on u.id = s.usuario_id
    join identidade.concessao_equipe c on c.id = s.concessao_id and c.usuario_id = u.id
    where s.session_id = p_sessao and s.usuario_id = p_usuario and s.revogada_em is null and s.encerrada_em is null
      and u.ativo and u.perfil = 'administrador' and c.perfil = u.perfil and c.estado = 'vinculada'
      and not exists (select 1 from identidade.acesso_gerenciado a where a.usuario_id = u.id and a.estado = 'revogado')
    for share of s, u, c;
  if not found then
    raise exception using errcode = '42501', message = 'CONSENTIMENTO_ESPELHO_RECUSADO';
  end if;
  if not p_exigir_ativo then return; end if;
  perform 1 from identidade.configuracao_sistema c
    where c.chave = 'ffcm.agenda_google.espelho_ativo' and c.exposicao = 'administracao'
      and c.tipo = 'booleano' and c.valor = 'true'::jsonb for share;
  if not found then
    raise exception using errcode = '42501', message = 'CONSENTIMENTO_ESPELHO_RECUSADO';
  end if;
end $$;

create function identidade.agenda_espelho_status(p_usuario uuid, p_sessao uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare resumo jsonb;
begin
  perform identidade.agenda_espelho_autorizar_admin(p_usuario, p_sessao, false);
  with pendencias as (
    select p.ultimo_resultado,
      least(p.revogacao_desde, m.preparada_em, r.iniciada_em) desde
    from operacao.agenda_espelho_profissional p left join operacao.agenda_espelho_mutacao m using (usuario_id)
    left join operacao.agenda_espelho_retirada_acl r using (usuario_id)
    where p.revogacao_desde is not null or m.tentativa is not null or r.tentativa is not null
  ), contagens as (
    select ultimo_resultado, count(*) quantidade, min(desde) desde from pendencias group by ultimo_resultado
  )
  select jsonb_build_object(
    'pendentes', coalesce(sum(quantidade), 0),
    'mais_antiga_em', min(desde),
    'resultados', coalesce(jsonb_object_agg(ultimo_resultado, quantidade), '{}'::jsonb))
  into resumo from contagens;
  return resumo || jsonb_build_object(
    'conectada', exists (select 1 from identidade.agenda_espelho_conta),
    'despacho', (select d.resultado from operacao.agenda_espelho_despacho d),
    'despacho_em', (select d.resultado_em from operacao.agenda_espelho_despacho d));
end $$;

create function identidade.agenda_espelho_registrar_state(p_usuario uuid, p_sessao uuid, p_hash text, p_selado text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform identidade.agenda_espelho_autorizar_admin(p_usuario, p_sessao);
  delete from identidade.agenda_espelho_state where expira_em <= clock_timestamp();
  insert into identidade.agenda_espelho_state (usuario_id, sessao_id, hash, selado)
    values (p_usuario, p_sessao, p_hash, p_selado);
end $$;

create function identidade.agenda_espelho_consumir_state(p_usuario uuid, p_sessao uuid, p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare resultado jsonb;
begin
  perform identidade.agenda_espelho_autorizar_admin(p_usuario, p_sessao);
  update identidade.agenda_espelho_state s set consumido = true
    where s.usuario_id = p_usuario and s.sessao_id = p_sessao and s.hash = p_hash
      and not s.consumido and s.expira_em > clock_timestamp()
  returning jsonb_build_object('selado', s.selado, 'geracao', s.geracao::text) into resultado;
  return resultado;
end $$;

create function identidade.agenda_espelho_salvar_conta(p_usuario uuid, p_sessao uuid, p_geracao bigint, p_subject text, p_email text, p_refresh text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ffcmapp.agenda_espelho_conta', 0));
  perform identidade.agenda_espelho_autorizar_admin(p_usuario, p_sessao);
  if p_refresh is null or length(p_refresh) not between 1 and 4096 then
    raise exception using errcode = '22023', message = 'CONSENTIMENTO_ESPELHO_RECUSADO';
  end if;
  delete from identidade.agenda_espelho_state s
    where s.usuario_id = p_usuario and s.sessao_id = p_sessao and s.geracao = p_geracao
      and s.consumido and s.expira_em > clock_timestamp();
  if not found then raise exception using errcode = '42501', message = 'CONSENTIMENTO_ESPELHO_RECUSADO'; end if;
  insert into identidade.agenda_espelho_conta as a (subject, geracao, email, conectada_por)
    values (p_subject, p_geracao, p_email, p_usuario)
  on conflict (unica) do update set geracao = excluded.geracao, email = excluded.email,
    conectada_por = excluded.conectada_por, conectada_em = clock_timestamp()
    where a.subject = excluded.subject and a.geracao < excluded.geracao;
  if not found then raise exception using errcode = '42501', message = 'CONSENTIMENTO_ESPELHO_RECUSADO'; end if;
  perform identidade.agenda_espelho_guardar_token(p_refresh);
  perform operacao.agenda_espelho_iniciar();
end $$;

revoke all on function identidade.agenda_espelho_autorizar_admin(uuid,uuid,boolean), identidade.agenda_espelho_status(uuid,uuid),
  identidade.agenda_espelho_registrar_state(uuid,uuid,text,text), identidade.agenda_espelho_consumir_state(uuid,uuid,text),
  identidade.agenda_espelho_salvar_conta(uuid,uuid,bigint,text,text,text) from public, anon, authenticated, service_role;
grant execute on function identidade.agenda_espelho_status(uuid,uuid), identidade.agenda_espelho_registrar_state(uuid,uuid,text,text),
  identidade.agenda_espelho_consumir_state(uuid,uuid,text),
  identidade.agenda_espelho_salvar_conta(uuid,uuid,bigint,text,text,text) to ffcmapp_agenda_espelho_oauth_executor;
do $$
begin
  execute format('grant select (email) on identidade.agenda_espelho_conta to %I', current_setting('ffcmapp.espelho_oauth_migrador'));
  execute format('create policy agenda_espelho_leitor_token on identidade.agenda_espelho_conta for select to %I using (true)', current_setting('ffcmapp.espelho_oauth_migrador'));
end $$;
reset role;

create function identidade.agenda_espelho_ler_token() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('refresh', s.decrypted_secret, 'proprietario', a.email)
  from vault.decrypted_secrets s cross join identidade.agenda_espelho_conta a
  where s.name = 'ffcmapp.agenda_espelho.refresh'
$$;
revoke all on function identidade.agenda_espelho_ler_token() from public, anon, authenticated, service_role;
grant execute on function identidade.agenda_espelho_ler_token() to ffcmapp_agenda_espelho_executor;

revoke create on schema identidade from ffcmapp_agenda_espelho_owner;
revoke ffcmapp_agenda_espelho_owner from current_user granted by current_user;
commit;
