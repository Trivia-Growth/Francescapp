-- Registro voluntário do titular. Turnos anteriores não recebem registro nem opt-in.
begin;
set local lock_timeout = '5s';

create table cadastro.turno_registro (
  turno_id uuid primary key references cadastro.turno(id),
  tipo_atividade text not null check (tipo_atividade in (
    'reuniao_com_cliente', 'atendimento', 'acompanhamento_domiciliar',
    'atendimento_individual', 'analise_documentos_minuta', 'reuniao_interna'
  )),
  descricao jsonb not null check (jsonb_typeof(descricao) = 'object' and pg_column_size(descricao) <= 16384),
  compartilhar_com_familia boolean not null default false,
  versao integer not null check (versao > 0),
  digest_comando text not null check (length(digest_comando) = 43),
  comando_id uuid not null
);
alter table cadastro.turno_registro enable row level security;
revoke all on cadastro.turno_registro from public, anon, authenticated, service_role;

create role ffcmapp_turno_registro_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_turno_registro_owner to current_user with inherit false, set true granted by current_user;
grant usage on schema api, auditoria, auth_privado, bloqueios_auth, cadastro, identidade, public to ffcmapp_turno_registro_owner;
grant create on schema api, cadastro to ffcmapp_turno_registro_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(),
  bloqueios_auth.travar(uuid, uuid) to ffcmapp_turno_registro_owner;

do $$
declare
  migrador name := current_user;
  papel name;
  temporario boolean;
begin
  foreach papel in array array['ffcmapp_acessos_owner', 'ffcmapp_atestado_verificador_owner'] loop
    temporario := not pg_has_role(migrador, papel, 'SET');
    if temporario then
      if exists (select 1 from pg_auth_members where roleid = papel::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_EXISTENTE_SEM_SET: %', papel;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, migrador, migrador);
    end if;
    perform set_config('role', papel, true);
    if papel = 'ffcmapp_acessos_owner' then
      grant execute on function identidade.contexto_acesso_vigente(boolean),
        identidade.cadastro_gerenciado_proprio(boolean) to ffcmapp_turno_registro_owner;
    else
      grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
        to ffcmapp_turno_registro_owner;
    end if;
    perform set_config('role', migrador, true);
    if temporario then
      execute format('revoke %I from %I granted by %I', papel, migrador, migrador);
    end if;
  end loop;
end $$;

grant select (paciente_id, usuario_id, revogada_em), update (versao) on cadastro.acesso_paciente
  to ffcmapp_turno_registro_owner;
create policy turno_registro_vinculo on cadastro.acesso_paciente for select to ffcmapp_turno_registro_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy turno_registro_vinculo_lock on cadastro.acesso_paciente for update to ffcmapp_turno_registro_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);

grant select (id, paciente_id, profissional_usuario_id, aberto_em, situacao), update (versao)
  on cadastro.turno to ffcmapp_turno_registro_owner;
create policy turno_registro_turno on cadastro.turno for select to ffcmapp_turno_registro_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = turno.paciente_id));
create policy turno_registro_turno_lock on cadastro.turno for update to ffcmapp_turno_registro_owner
  using (profissional_usuario_id = (select auth_privado.uid())) with check (false);

grant select (id, perfil, ativo), update (versao) on public.usuario to ffcmapp_turno_registro_owner;
create policy turno_registro_usuario on public.usuario for select to ffcmapp_turno_registro_owner
  using (id = (select auth_privado.uid()));

create policy turno_registro_usuario_lock on public.usuario for update to ffcmapp_turno_registro_owner
  using (id = (select auth_privado.uid())) with check (false);

grant select (session_id, usuario_id, metodo, concessao_id, concessao_versao_admissao, revogada_em, encerrada_em),
  update (encerrada_em) on identidade.sessao to ffcmapp_turno_registro_owner;
create policy turno_registro_sessao on identidade.sessao for select to ffcmapp_turno_registro_owner
  using (usuario_id = (select auth_privado.uid()) and metodo = 'familia');
create policy turno_registro_sessao_lock on identidade.sessao for update to ffcmapp_turno_registro_owner
  using (usuario_id = (select auth_privado.uid()) and metodo = 'familia') with check (false);

grant select, insert, update on cadastro.turno_registro to ffcmapp_turno_registro_owner;
create policy turno_registro_leitura on cadastro.turno_registro for select to ffcmapp_turno_registro_owner
  using (exists (select 1 from cadastro.turno t where t.id = turno_id
    and (t.profissional_usuario_id = (select auth_privado.uid())
      or (compartilhar_com_familia and exists (select 1 from public.usuario u
        where u.id = (select auth_privado.uid()) and u.perfil = 'familia' and u.ativo)))));
create policy turno_registro_escrita on cadastro.turno_registro for all to ffcmapp_turno_registro_owner
  using (exists (select 1 from cadastro.turno t where t.id = turno_id
    and t.profissional_usuario_id = (select auth_privado.uid())))
  with check (exists (select 1 from cadastro.turno t where t.id = turno_id
    and t.profissional_usuario_id = (select auth_privado.uid()) and t.situacao = 'aberto'));

grant select (usuario_id, operacao_id, nome_cifrado) on identidade.acesso_gerenciado to ffcmapp_turno_registro_owner;
create policy turno_registro_nome on identidade.acesso_gerenciado for select to ffcmapp_turno_registro_owner
  using (exists (select 1 from cadastro.turno t join cadastro.turno_registro r on r.turno_id = t.id
    where t.profissional_usuario_id = acesso_gerenciado.usuario_id and r.compartilhar_com_familia));

grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_turno_registro_owner;
create policy turno_registro_interruptor on identidade.configuracao_sistema for select
  to ffcmapp_turno_registro_owner using (chave = 'ffcm.turno.ativo');

grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_turno_registro_owner;
create policy turno_registro_auditoria on auditoria.evento for insert to ffcmapp_turno_registro_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and resultado = 'permitido'
    and acao in ('api.consultar_registro_turno', 'api.salvar_registro_turno', 'api.consultar_ultimo_turno_compartilhado'));

set local role ffcmapp_turno_registro_owner;

create function cadastro.autorizar_registro_turno(p_paciente_id uuid, p_familia boolean)
returns void language plpgsql set search_path = '' as $$
declare
  contexto jsonb := identidade.contexto_acesso_vigente(false);
  ator uuid := auth_privado.uid();
  sessao uuid;
begin
  if contexto is null then
    -- O estado da sessão dedicada vem da admissão nativa persistida, antes do vínculo alvo.
    -- O RPC de consulta da sessão mistura a validade da sessão com acesso a algum caso.
    if not p_familia or identidade.cadastro_gerenciado_proprio(false) then
      raise sqlstate 'PT401' using message = 'NAO_AUTENTICADO';
    end if;
    begin
      sessao := (auth_privado.jwt()->>'session_id')::uuid;
    exception when invalid_text_representation then
      raise sqlstate 'PT401' using message = 'NAO_AUTENTICADO';
    end;
    if bloqueios_auth.travar(ator, sessao) is distinct from true or not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr') = 'array'
        then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method' = 'password'
    ) then
      raise sqlstate 'PT401' using message = 'NAO_AUTENTICADO';
    end if;
    perform 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = 'familia' for share;
    if not found then raise sqlstate 'PT401' using message = 'NAO_AUTENTICADO'; end if;
    perform 1 from identidade.sessao s where s.session_id = sessao and s.usuario_id = ator
      and s.metodo = 'familia' and s.concessao_id is null and s.concessao_versao_admissao is null
      and s.revogada_em is null and s.encerrada_em is null for share;
    if not found or not exists (select 1 from auth_privado.sessoes() s where s.id = sessao
      and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
      raise sqlstate 'PT401' using message = 'NAO_AUTENTICADO';
    end if;
  elsif (p_familia and (contexto->>'perfil' is distinct from 'familia'
      or contexto->>'funcao' is distinct from 'familia' or contexto->>'metodo' is distinct from 'interno'))
    or (not p_familia and contexto->>'perfil' is distinct from 'profissional') then
    raise insufficient_privilege using message = 'SEM_PERMISSAO';
  end if;
  perform 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
    and a.usuario_id = auth_privado.uid() and a.revogada_em is null for share;
  if not found then raise insufficient_privilege using message = 'SEM_PERMISSAO'; end if;
  if not exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.turno.ativo' and valor = 'true'::jsonb) then
    raise sqlstate 'PT404' using message = 'NAO_ENCONTRADO';
  end if;
end $$;
revoke all on function cadastro.autorizar_registro_turno(uuid, boolean) from public, anon, authenticated, service_role;

-- A validade absoluta pode terminar enquanto o pedido espera pela trava do vínculo ou turno.
create function cadastro.validar_prazo_sessao_registro_turno()
returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from auth_privado.sessoes() s
    where s.id::text = auth_privado.jwt()->>'session_id' and s.user_id = auth_privado.uid()
      and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise sqlstate 'PT401' using message = 'NAO_AUTENTICADO';
  end if;
end $$;
revoke all on function cadastro.validar_prazo_sessao_registro_turno()
  from public, anon, authenticated, service_role;

create function api.consultar_registro_turno(p_paciente_id uuid, p_turno_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on as $$
begin
  perform cadastro.autorizar_registro_turno(p_paciente_id, false);
  perform 1 from cadastro.turno t where t.id = p_turno_id and t.paciente_id = p_paciente_id
    and t.profissional_usuario_id = auth_privado.uid();
  if not found then raise insufficient_privilege using message = 'SEM_PERMISSAO'; end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  values (gen_random_uuid(), auth_privado.uid(), 'api.consultar_registro_turno', 'turno', p_turno_id, 'permitido', gen_random_uuid());

  if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  perform cadastro.validar_prazo_sessao_registro_turno();

  return (select jsonb_build_object('tipo_atividade', r.tipo_atividade, 'descricao', r.descricao,
    'compartilhar_com_familia', r.compartilhar_com_familia, 'versao', r.versao)
    from cadastro.turno_registro r where r.turno_id = p_turno_id);
end $$;

create function cadastro.verificar_atestado_registro_turno(p_transporte jsonb, p_operacao text)
returns void language plpgsql set search_path = '' as $$
declare
  e jsonb := p_transporte->'entrada';
  a jsonb := e->'atestado';
  instante timestamptz := clock_timestamp();
  inicio timestamptz;
  fim timestamptz;
begin
  if a->>'operacao' is distinct from p_operacao
    or a->>'usuario_id' is distinct from auth_privado.uid()::text
    or a->>'session_id' is distinct from auth_privado.jwt()->>'session_id'
    or identidade.verificar_assinatura_atestado(p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos',
      e-'atestado', a-'mac', a->>'mac') is distinct from true then
    raise insufficient_privilege using message = 'SEM_PERMISSAO';
  end if;
  inicio := (a->>'emitido_em')::timestamptz;
  fim := (a->>'expira_em')::timestamptz;
  if inicio is null or fim is null or not isfinite(inicio) or not isfinite(fim)
    or inicio > instante or fim <= instante or fim <= inicio or fim - inicio > interval '30 seconds' then
    raise insufficient_privilege using message = 'SEM_PERMISSAO';
  end if;

end $$;
revoke all on function cadastro.verificar_atestado_registro_turno(jsonb, text)
  from public, anon, authenticated, service_role;

create function api.salvar_registro_turno(p_transporte jsonb)
returns integer language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  e jsonb := p_transporte->'entrada';
  a jsonb := e->'atestado';
  paciente uuid;
  turno uuid;
  comando uuid;
  versao_esperada integer;
  registro cadastro.turno_registro;
  situacao text;
begin
  perform cadastro.verificar_atestado_registro_turno(p_transporte, 'api.salvar_registro_turno');
  paciente := (e->>'paciente_id')::uuid;
  turno := (e->>'turno_id')::uuid;
  comando := (e->>'comando_id')::uuid;
  versao_esperada := (e->>'versao_esperada')::integer;
  perform cadastro.autorizar_registro_turno(paciente, false);
  select t.situacao into situacao from cadastro.turno t where t.id = turno and t.paciente_id = paciente
    and t.profissional_usuario_id = auth_privado.uid() for update;
  if not found then raise insufficient_privilege using message = 'SEM_PERMISSAO'; end if;

  select * into registro from cadastro.turno_registro r where r.turno_id = turno;
  if registro.comando_id = comando and registro.versao = versao_esperada + 1 then
    if registro.digest_comando is distinct from e->>'digest_comando' then
      raise sqlstate 'PT409' using message = 'CONFLITO_VERSAO';
    end if;
    perform cadastro.validar_prazo_sessao_registro_turno();
    return registro.versao;
  end if;
  if situacao <> 'aberto' or coalesce(registro.versao, 0) <> versao_esperada then
    raise sqlstate 'PT409' using message = 'CONFLITO_VERSAO';
  end if;
  insert into cadastro.turno_registro (turno_id, tipo_atividade, descricao, compartilhar_com_familia, versao, comando_id, digest_comando)
    values (turno, e->>'tipo_atividade', e->'descricao',
      coalesce((e->>'compartilhar_com_familia')::boolean, false), versao_esperada + 1, comando, e->>'digest_comando')
    on conflict (turno_id) do update set tipo_atividade = excluded.tipo_atividade,
      descricao = excluded.descricao, compartilhar_com_familia = excluded.compartilhar_com_familia,
      versao = excluded.versao, comando_id = excluded.comando_id, digest_comando = excluded.digest_comando;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  values (gen_random_uuid(), auth_privado.uid(), 'api.salvar_registro_turno', 'turno', turno,
    'permitido', (a->>'request_id')::uuid);
  if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  perform cadastro.validar_prazo_sessao_registro_turno();
  return versao_esperada + 1;
end $$;

create function api.consultar_ultimo_turno_compartilhado(p_transporte jsonb)
returns table (profissional jsonb, instante timestamptz, descricao jsonb)
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  paciente uuid;
begin
  perform cadastro.verificar_atestado_registro_turno(p_transporte, 'api.consultar_ultimo_turno_compartilhado');
  paciente := (p_transporte#>>'{entrada,paciente_id}')::uuid;
  perform cadastro.autorizar_registro_turno(paciente, true);
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  values (gen_random_uuid(), auth_privado.uid(), 'api.consultar_ultimo_turno_compartilhado',
    'paciente', paciente, 'permitido', (p_transporte#>>'{entrada,atestado,request_id}')::uuid);

  if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  return query
    select case when g.operacao_id is not null then jsonb_build_object('registro_id', g.operacao_id, 'valor', g.nome_cifrado) end,
      t.aberto_em, jsonb_build_object('turno_id', t.id, 'versao', r.versao, 'valor', r.descricao)
    from cadastro.turno t join cadastro.turno_registro r on r.turno_id = t.id
    left join identidade.acesso_gerenciado g on g.usuario_id = t.profissional_usuario_id
    where t.paciente_id = paciente and r.compartilhar_com_familia
    order by t.aberto_em desc, t.id limit 1;
  perform cadastro.validar_prazo_sessao_registro_turno();
end $$;

revoke all on function api.consultar_registro_turno(uuid, uuid), api.salvar_registro_turno(jsonb),
  api.consultar_ultimo_turno_compartilhado(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.consultar_registro_turno(uuid, uuid), api.salvar_registro_turno(jsonb),
  api.consultar_ultimo_turno_compartilhado(jsonb) to authenticated;
reset role;
revoke create on schema api, cadastro from ffcmapp_turno_registro_owner;
revoke ffcmapp_turno_registro_owner from current_user granted by current_user;
commit;
