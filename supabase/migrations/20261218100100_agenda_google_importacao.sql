-- Item 42: calendário pessoal primário, sob consentimento de leitura separado.
begin;
set local lock_timeout = '5s';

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
    ('ffcmapp.integracao.google_importacao_client_id', true, 'token'),
    ('ffcmapp.integracao.google_importacao_client_secret', true, 'token')
  on conflict (referencia) do nothing;

  execute format('set local role %I', migrador);
  if precisa_set then
    execute format('revoke ffcmapp_segredo_integracao_owner from %I granted by %I', migrador, migrador);
  end if;
end
$$;

create role ffcmapp_agenda_importacao_owner nologin noinherit nobypassrls;
create role ffcmapp_agenda_importacao_executor nologin noinherit nobypassrls;
grant ffcmapp_agenda_importacao_owner to current_user with inherit false, set true;
grant usage, create on schema identidade to ffcmapp_agenda_importacao_owner;
grant usage on schema public, auth_privado to ffcmapp_agenda_importacao_owner;
grant execute on function auth_privado.sessoes() to ffcmapp_agenda_importacao_owner;
grant usage on schema identidade to ffcmapp_agenda_importacao_executor;

grant select (id, ativo, perfil), update (ativo) on public.usuario to ffcmapp_agenda_importacao_owner;
grant select (usuario_id, session_id, concessao_id, revogada_em, encerrada_em), update (revogada_em)
  on identidade.sessao to ffcmapp_agenda_importacao_owner;
grant select (id, estado, usuario_id, perfil), update (estado)
  on identidade.concessao_equipe to ffcmapp_agenda_importacao_owner;
grant select (usuario_id, estado) on identidade.acesso_gerenciado to ffcmapp_agenda_importacao_owner;
create policy agenda_importacao_usuario on public.usuario for select to ffcmapp_agenda_importacao_owner using (true);
create policy agenda_importacao_sessao on identidade.sessao for select to ffcmapp_agenda_importacao_owner using (true);
create policy agenda_importacao_concessao on identidade.concessao_equipe for select to ffcmapp_agenda_importacao_owner using (true);
create policy agenda_importacao_acesso on identidade.acesso_gerenciado for select to ffcmapp_agenda_importacao_owner using (true);
do $$
declare
  migrador name := current_user;
  precisa_set boolean := not pg_has_role(current_user, 'ffcmapp_agenda_google_owner', 'SET');
begin
  if precisa_set then
    execute format('grant ffcmapp_agenda_google_owner to %I with inherit false, set true granted by %I',
      migrador, migrador);
  end if;
  set local role ffcmapp_agenda_google_owner;
  grant select (usuario_id, subject_google, evento_id, acao, estado)
    on identidade.agenda_google_escrita to ffcmapp_agenda_importacao_owner;
  create policy agenda_importacao_escrita on identidade.agenda_google_escrita
    for select to ffcmapp_agenda_importacao_owner using (acao = 'criar');
  execute format('set local role %I', migrador);
  if precisa_set then
    execute format('revoke ffcmapp_agenda_google_owner from %I granted by %I', migrador, migrador);
  end if;
end $$;
create policy agenda_importacao_usuario_lock on public.usuario for update to ffcmapp_agenda_importacao_owner using (true) with check (false);
create policy agenda_importacao_sessao_lock on identidade.sessao for update to ffcmapp_agenda_importacao_owner using (true) with check (false);
create policy agenda_importacao_concessao_lock on identidade.concessao_equipe for update to ffcmapp_agenda_importacao_owner using (true) with check (false);

create function identidade.agenda_importacao_token(p_usuario uuid, p_acao text, p_token text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  nome text := 'ffcmapp.agenda_importacao.refresh.' || p_usuario::text;
  segredo uuid;
begin
  if p_acao = 'ler' then
    return (select s.decrypted_secret from vault.decrypted_secrets s where s.name = nome);
  end if;
  select s.id into segredo from vault.secrets s where s.name = nome;
  if p_acao = 'apagar' then
    delete from vault.secrets where id = segredo;
  elsif p_acao = 'gravar' and length(p_token) between 1 and 4096 then
    if segredo is null then
      perform vault.create_secret(p_token, nome, 'OAuth de leitura da agenda pessoal', null);
    else
      perform vault.update_secret(segredo, p_token, nome, 'OAuth de leitura da agenda pessoal', null);
    end if;
  else
    raise exception using errcode = '22023', message = 'AGENDA_IMPORTACAO_RECUSADA';
  end if;
  return null;
end $$;
revoke all on function identidade.agenda_importacao_token(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function identidade.agenda_importacao_token(uuid,text,text) to ffcmapp_agenda_importacao_owner;

set local role ffcmapp_agenda_importacao_owner;

create table identidade.agenda_importacao_state (
  usuario_id uuid primary key,
  sessao_id uuid not null,
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  selado text not null check (length(selado) between 1 and 2048),
  geracao bigint generated always as identity unique,
  expira_em timestamptz not null default (clock_timestamp() + interval '10 minutes'),
  consumido boolean not null default false
);
create table identidade.agenda_importacao_conta (
  usuario_id uuid primary key,
  subject text not null check (length(subject) between 1 and 255),
  geracao bigint not null
);
create table identidade.agenda_importacao_compromisso (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null,
  subject text not null check (length(subject) between 1 and 255),
  evento_id text not null check (evento_id ~ '^[A-Za-z0-9_-]+$' and length(evento_id) <= 1024),
  revisao text not null check (length(revisao) between 1 and 256),
  titulo_cifrado jsonb check (jsonb_typeof(titulo_cifrado) = 'object'),
  inicio timestamptz,
  fim timestamptz,
  check ((cancelado and titulo_cifrado is null and inicio is null and fim is null) or
    (not cancelado and titulo_cifrado is not null and inicio is not null and fim is not null
      and fim > inicio and isfinite(fim) and isfinite(inicio))),
  cancelado boolean not null default false,
  atualizado_em timestamptz not null default clock_timestamp(),
  unique (usuario_id, subject, evento_id)
);
create index agenda_importacao_compromisso_periodo on identidade.agenda_importacao_compromisso (usuario_id, inicio)
  where not cancelado;

alter table identidade.agenda_importacao_state enable row level security;
alter table identidade.agenda_importacao_state force row level security;
alter table identidade.agenda_importacao_conta enable row level security;
alter table identidade.agenda_importacao_conta force row level security;
alter table identidade.agenda_importacao_compromisso enable row level security;
alter table identidade.agenda_importacao_compromisso force row level security;
create policy agenda_importacao_owner on identidade.agenda_importacao_state to ffcmapp_agenda_importacao_owner using (true);
create policy agenda_importacao_owner on identidade.agenda_importacao_conta to ffcmapp_agenda_importacao_owner using (true);
create policy agenda_importacao_owner on identidade.agenda_importacao_compromisso to ffcmapp_agenda_importacao_owner using (true);
revoke all on identidade.agenda_importacao_state, identidade.agenda_importacao_conta,
  identidade.agenda_importacao_compromisso from public, anon, authenticated, service_role;
revoke all on sequence identidade.agenda_importacao_state_geracao_seq from public, anon, authenticated, service_role;

-- Evita disputar revogação ou reabertura com uma confirmação baseada em geração anterior.
-- A aplicação chama este comando em transações curtas, sem rede externa sob lock.
create function identidade.agenda_importacao_comando(p_usuario uuid, p_sessao uuid, p_acao text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  resultado jsonb;
  conta identidade.agenda_importacao_conta%rowtype;
  item identidade.agenda_importacao_compromisso%rowtype;
  evento text := p_dados->>'evento';
  revisao_origem text := p_dados->>'revisao';
begin
  perform pg_advisory_xact_lock(hashtextextended('ffcmapp.agenda_importacao.' || p_usuario::text, 0));
  -- O executor D8 só recebe a identidade da sessão verificada pela Edge, sem JWT PostgREST.
  perform set_config('request.jwt.claims', jsonb_build_object('sub',p_usuario,'session_id',p_sessao)::text, true);
  perform 1 from identidade.sessao s
    join public.usuario u on u.id = s.usuario_id
    join identidade.concessao_equipe c on c.id = s.concessao_id and c.usuario_id = u.id
    where s.session_id = p_sessao and s.usuario_id = p_usuario
      and s.revogada_em is null and s.encerrada_em is null
      and u.ativo and c.perfil = u.perfil and c.estado = 'vinculada'
      and not exists (select 1 from identidade.acesso_gerenciado a where a.usuario_id = u.id and a.estado = 'revogado')
    for share of s, u, c;
  if not found or not exists (
    select 1 from auth_privado.sessoes() a where a.id = p_sessao and a.user_id = p_usuario
      and (a.not_after is null or a.not_after > clock_timestamp())
  ) then raise exception using errcode = '28000', message = 'AGENDA_IMPORTACAO_SESSAO_ENCERRADA'; end if;
  if not exists (select 1 from public.usuario u where u.id = p_usuario and u.perfil = 'profissional')
    then raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA'; end if;

  if p_acao = 'registrar' then
    delete from identidade.agenda_importacao_state where usuario_id = p_usuario;
    insert into identidade.agenda_importacao_state (usuario_id,sessao_id,hash,selado)
      values (p_usuario,p_sessao,p_dados->>'hash',p_dados->>'selado');
    return null;
  elsif p_acao = 'consumir' then
    update identidade.agenda_importacao_state s set consumido = true
      where s.usuario_id = p_usuario and s.sessao_id = p_sessao and s.hash = p_dados->>'hash'
        and not s.consumido and s.expira_em > clock_timestamp()
      returning jsonb_build_object('selado',s.selado,'geracao',s.geracao::text) into resultado;
    return resultado;
  elsif p_acao = 'conectar' then
    delete from identidade.agenda_importacao_state s
      where s.usuario_id = p_usuario and s.sessao_id = p_sessao
        and s.geracao = (p_dados->>'geracao')::bigint and s.consumido and s.expira_em > clock_timestamp();
    if not found then raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA'; end if;
    insert into identidade.agenda_importacao_conta (usuario_id,subject,geracao)
      values (p_usuario,p_dados->>'subject',(p_dados->>'geracao')::bigint)
      on conflict (usuario_id) do update set subject = excluded.subject, geracao = excluded.geracao;
    perform identidade.agenda_importacao_token(p_usuario,'gravar',p_dados->>'refresh');
    return null;
  elsif p_acao = 'desconectar' then
    delete from identidade.agenda_importacao_state where usuario_id = p_usuario;
    delete from identidade.agenda_importacao_conta where usuario_id = p_usuario;
    perform identidade.agenda_importacao_token(p_usuario,'apagar',null);
    return null;
  end if;

  if p_acao = 'retirar' then
    update identidade.agenda_importacao_compromisso i set cancelado = true, titulo_cifrado = null, inicio = null, fim = null, atualizado_em = clock_timestamp()
      where i.usuario_id = p_usuario and i.id = (p_dados->>'id')::uuid and not i.cancelado;
    if not found then raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA'; end if;
    return null;
  end if;
  select * into conta from identidade.agenda_importacao_conta c where c.usuario_id = p_usuario;
  if p_acao = 'listar' then
    return jsonb_build_object('conectada',conta.usuario_id is not null,'itens',coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id,'tituloCifrado',i.titulo_cifrado,'inicio',i.inicio,
        'fim',i.fim,'atualizadoEm',i.atualizado_em,'conferivel',i.subject = conta.subject) order by i.inicio,i.id)
      from identidade.agenda_importacao_compromisso i where i.usuario_id = p_usuario and not i.cancelado
        and i.fim > (p_dados->>'inicio')::timestamptz and i.inicio < (p_dados->>'fim')::timestamptz
    ),'[]'::jsonb));
  end if;
  if conta.usuario_id is null then raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA'; end if;
  if p_acao = 'credencial' then
    if p_dados ? 'id' then
      select * into item from identidade.agenda_importacao_compromisso i
        where i.usuario_id = p_usuario and i.subject = conta.subject and i.id = (p_dados->>'id')::uuid and not i.cancelado;
      if not found then raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA'; end if;
    end if;
    return jsonb_build_object('geracao',conta.geracao::text,
      'refresh',identidade.agenda_importacao_token(p_usuario,'ler',null),
      'evento',item.evento_id,'id',item.id,'revisaoLocal',item.revisao);
  end if;
  if conta.geracao::text is distinct from p_dados->>'geracao' then
    raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA';
  end if;
  if p_acao = 'filtrar' then
    return coalesce((select jsonb_agg(e.valor) from jsonb_array_elements_text(p_dados->'eventos') e(valor)
      where not exists (select 1 from identidade.agenda_importacao_compromisso i where i.usuario_id = p_usuario
        and i.subject = conta.subject and i.evento_id = e.valor)
        and not exists (select 1 from identidade.agenda_google_escrita w where w.usuario_id = p_usuario
          and w.subject_google = conta.subject and w.evento_id = e.valor and w.acao = 'criar' and w.estado <> 'nao_realizada')
    ),'[]'::jsonb);
  end if;
  if p_acao in ('importar','atualizar','cancelar')
    and (p_dados->>'expira' is null or to_timestamp((p_dados->>'expira')::double precision / 1000) <= clock_timestamp())
    then raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA'; end if;
  if p_acao = 'importar' then
    insert into identidade.agenda_importacao_compromisso (id,usuario_id,subject,evento_id,revisao,titulo_cifrado,inicio,fim)
      select (p_dados->>'id')::uuid,p_usuario,conta.subject,evento,revisao_origem,p_dados->'tituloCifrado',
        (p_dados->>'inicio')::timestamptz,(p_dados->>'fim')::timestamptz
      where not exists (select 1 from identidade.agenda_google_escrita w where w.usuario_id = p_usuario
        and w.subject_google = conta.subject and w.evento_id = evento and w.acao = 'criar' and w.estado <> 'nao_realizada')
      on conflict (usuario_id,subject,evento_id) do nothing;
  elsif p_acao = 'atualizar' then
    update identidade.agenda_importacao_compromisso i set titulo_cifrado = p_dados->'tituloCifrado', revisao = revisao_origem,
      inicio = (p_dados->>'inicio')::timestamptz, fim = (p_dados->>'fim')::timestamptz, atualizado_em = clock_timestamp()
      where i.usuario_id = p_usuario and i.subject = conta.subject and i.evento_id = evento
        and i.id = (p_dados->>'id')::uuid and i.revisao = p_dados->>'revisaoLocal' and not i.cancelado;
    if not found then raise exception using errcode = '40001', message = 'AGENDA_IMPORTACAO_DESATUALIZADA'; end if;
  elsif p_acao = 'cancelar' then
    update identidade.agenda_importacao_compromisso i set cancelado = true, titulo_cifrado = null, inicio = null, fim = null, atualizado_em = clock_timestamp()
      where i.usuario_id = p_usuario and i.subject = conta.subject and i.evento_id = evento
        and i.id = (p_dados->>'id')::uuid and i.revisao = p_dados->>'revisaoLocal' and not i.cancelado;
    if not found then raise exception using errcode = '40001', message = 'AGENDA_IMPORTACAO_DESATUALIZADA'; end if;
  else
    raise exception using errcode = '22023', message = 'AGENDA_IMPORTACAO_RECUSADA';
  end if;
  return null;
end $$;
revoke all on function identidade.agenda_importacao_comando(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function identidade.agenda_importacao_comando(uuid,uuid,text,jsonb) to ffcmapp_agenda_importacao_executor;

reset role;
revoke create on schema identidade from ffcmapp_agenda_importacao_owner;
revoke ffcmapp_agenda_importacao_owner from current_user granted by current_user;
commit;
