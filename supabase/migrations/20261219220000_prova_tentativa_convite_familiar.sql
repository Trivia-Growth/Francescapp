-- LittleDev #59. Vincula a prova Auth à tentativa já autorizada de um único convite.
-- As quatro colunas são nulas para convites legados. A borda publicada segue fechada.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.prova_convite_migrador', current_user, true);

alter table identidade.convite_familiar
  add column prova_tentativa_id uuid,
  add column prova_usuario_id uuid,
  add column prova_modo text check (prova_modo in ('nova', 'existente')),
  add column prova_expira_em timestamptz,
  add constraint convite_prova_completa check (
    num_nonnulls(prova_tentativa_id, prova_usuario_id, prova_modo, prova_expira_em) in (0, 4)
  );

-- Consulta restrita à linha procurada. Nenhum papel do PostgREST lê auth.users por aqui.
create function auth_privado.destinatario_convite_familiar(p_email text, p_email_hmac text, p_convite uuid, p_paciente uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u record;
begin
  if exists (
    select 1 from identidade.concessao_equipe c
    where c.email_hmac = p_email_hmac and c.estado in ('pendente', 'vinculada')
  ) or exists (
    select 1 from identidade.acesso_gerenciado g
    where g.email_hmac = p_email_hmac and (g.funcao <> 'familia' or g.estado <> 'ativo')
  ) then
    return jsonb_build_object('modo', 'inelegivel');
  end if;

  select a.id, a.email_confirmed_at, a.banned_until, a.is_sso_user, a.is_anonymous,
         a.encrypted_password, a.raw_user_meta_data ->> 'convite_familiar_id' as convite,
         p.perfil, p.ativo, count(*) over () as contas
    into u
    from auth.users a left join public.usuario p on p.id = a.id
    where a.email = p_email and a.deleted_at is null;
  if not found then return jsonb_build_object('modo', 'nova'); end if;
  if u.contas <> 1 or u.is_sso_user or u.is_anonymous
    or (u.banned_until is not null and u.banned_until > statement_timestamp())
    or (u.email_confirmed_at is not null and (u.perfil is distinct from 'familia'
      or u.ativo is distinct from true or nullif(u.encrypted_password, '') is null
      or exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = p_paciente and a.usuario_id = u.id)))
    or (u.email_confirmed_at is null and (u.perfil is not null
      or u.convite is distinct from p_convite::text or nullif(u.encrypted_password, '') is not null)) then
    return jsonb_build_object('modo', 'inelegivel');
  end if;
  return jsonb_build_object(
    'modo', case when u.email_confirmed_at is null then 'nova' else 'existente' end,
    'usuario_id', u.id
  );
end $$;
revoke all on function auth_privado.destinatario_convite_familiar(text, text, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function auth_privado.destinatario_convite_familiar(text, text, uuid, uuid)
  to ffcmapp_convite_familiar_owner;

do $$ declare v_dono text;
begin
  foreach v_dono in array array[
    'ffcmapp_convite_familiar_owner', 'ffcmapp_ativar_familiar_owner',
    'ffcmapp_cancelar_preautorizacao_owner', 'ffcmapp_auth_nativo_owner'
  ] loop
    if not pg_has_role(current_user, v_dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', v_dono, current_user, current_user);
      perform set_config('ffcmapp.prova_convite_grant_' || v_dono, 'sim', true);
    end if;
  end loop;
end $$;

-- O esquema de referência mantém as RPCs de convite atrás de atestado. Os dois donos
-- também precisam executar a consulta nativa da própria sessão para a alçada administrativa.
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid)
  to ffcmapp_convite_familiar_owner, ffcmapp_cancelar_preautorizacao_owner;
select set_config('role', current_setting('ffcmapp.prova_convite_migrador'), true);

grant select (prova_tentativa_id, prova_usuario_id, prova_modo, prova_expira_em, atualizado_em),
  update (prova_tentativa_id, prova_usuario_id, prova_modo, prova_expira_em)
  on identidade.convite_familiar to ffcmapp_convite_familiar_owner;
grant select (prova_tentativa_id, prova_usuario_id, prova_modo, prova_expira_em)
  on identidade.convite_familiar to ffcmapp_ativar_familiar_owner;
create function auth_privado.conta_elegivel_convite_familiar(
  p_usuario uuid, p_convite uuid, p_email_hmac text, p_modo text, p_ja_ativado boolean
)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1 from auth.users a left join public.usuario u on u.id = a.id
    where a.id = p_usuario
      and a.email_confirmed_at is not null
      and a.deleted_at is null and not a.is_sso_user and not a.is_anonymous
      and (a.banned_until is null or a.banned_until <= statement_timestamp())
      and not exists (select 1 from identidade.concessao_equipe c
        where (c.usuario_id = a.id or c.email_hmac = p_email_hmac)
          and c.estado in ('pendente', 'vinculada'))
      and not exists (select 1 from identidade.acesso_gerenciado g
        where (g.usuario_id = a.id or g.email_hmac = p_email_hmac)
          and (g.funcao <> 'familia' or g.estado <> 'ativo'))
      and case p_modo
        when 'existente' then u.perfil = 'familia' and u.ativo and nullif(a.encrypted_password, '') is not null
        -- verifyOtp atribui uma senha temporária aleatória a contas novas de invite.
        -- A tentativa só foi vinculada a uma conta sem senha e sem confirmação.
        when 'nova' then a.invited_at is not null and a.email_confirmed_at >= a.invited_at
          and a.raw_user_meta_data ->> 'convite_familiar_id' = p_convite::text
          and (u.id is null or (p_ja_ativado and u.perfil = 'familia' and u.ativo))
        else false end
  );
end $$;
revoke all on function auth_privado.conta_elegivel_convite_familiar(uuid, uuid, text, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function auth_privado.conta_elegivel_convite_familiar(uuid, uuid, text, text, boolean)
  to ffcmapp_ativar_familiar_owner, ffcmapp_materializar_familiar_owner;
grant select (prova_tentativa_id, prova_modo, email_hmac)
  on identidade.convite_familiar to ffcmapp_materializar_familiar_owner;
alter policy materializar_familiar_acesso_insert on cadastro.acesso_paciente
  with check (usuario_id = (select auth_privado.uid()) and exists (
    select 1 from identidade.convite_familiar c
      where c.acesso_preautorizado_id = acesso_paciente.id
        and c.paciente_id = acesso_paciente.paciente_id
        and c.acesso_autorizado_por = acesso_paciente.concedido_por_usuario_id
        and c.motivo_acesso_cifrado = acesso_paciente.motivo_concessao_cifrado
        and c.acesso_revogado_em is null and c.estado = 'ativado'
        and c.usuario_id = (select auth_privado.uid())
        and (c.prova_tentativa_id is null or auth_privado.conta_elegivel_convite_familiar(
          c.usuario_id, c.id, c.email_hmac, c.prova_modo, true
        ))));

-- A família de Acessos continua usando a admissão interna, inclusive após o convite.
create function auth_privado.entrada_convite_familiar()
returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (
    select 1 from identidade.acesso_gerenciado g where g.usuario_id = auth.uid()
      and g.funcao = 'familia' and g.estado = 'ativo'
  ) then 'interno' else 'familiar' end
$$;
revoke all on function auth_privado.entrada_convite_familiar()
  from public, anon, authenticated, service_role;
grant execute on function auth_privado.entrada_convite_familiar() to ffcmapp_ativar_familiar_owner;

-- CREATE é necessário apenas durante a troca das funções; os grants de execução não mudam.
grant create on schema api to ffcmapp_convite_familiar_owner, ffcmapp_ativar_familiar_owner,
  ffcmapp_cancelar_preautorizacao_owner;
grant select (tentativa_envio_id, prova_tentativa_id, prova_expira_em)
  on identidade.convite_familiar to ffcmapp_cancelar_preautorizacao_owner;
grant create on schema identidade to ffcmapp_convite_familiar_owner;
set local role ffcmapp_convite_familiar_owner;

-- O executor de cofre já assume um papel interno. Ao apresentar um ticket aberto
-- pelo servidor, só pode consultar a vigência daquele convite, sem ler a tabela.
create function identidade.prova_convite_familiar_vigente(
  p_convite uuid, p_tentativa uuid, p_usuario uuid, p_modo text
)
returns boolean
language sql stable security definer set search_path = '' set row_security = on as $$
  select exists (
    select 1 from identidade.convite_familiar c
    where c.id = p_convite and c.prova_tentativa_id = p_tentativa
      and c.prova_usuario_id = p_usuario and c.prova_modo = p_modo
      and c.prova_expira_em > statement_timestamp()
      and coalesce(c.tentativa_envio_id, c.ultima_tentativa_id) = p_tentativa
      and c.estado <> 'ativado' and c.acesso_preautorizado_id is not null
      and c.acesso_revogado_em is null
  )
$$;
revoke all on function identidade.prova_convite_familiar_vigente(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function identidade.prova_convite_familiar_vigente(uuid, uuid, uuid, text)
  to ffcmapp_vault_executor;

create or replace function api.reenvio_familiar_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  e jsonb := p_transporte -> 'entrada'; a jsonb := e -> 'atestado';
  ator uuid; sessao uuid; req uuid; convite uuid; tentativa uuid;
  inicio timestamptz; fim timestamptz; resultado jsonb; acao text;
  convite_atual record; destinatario jsonb; sessao_atual jsonb; expira timestamptz;
  usuario_prova uuid;
begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(e) is distinct from 'object'
    or e - array['convite_id', 'tentativa_id', 'request_id', 'acao', 'enviado', 'email', 'email_hmac', 'usuario_id', 'modo', 'expira_em', 'atestado'] <> '{}'::jsonb
    or jsonb_typeof(a) is distinct from 'object'
    or jsonb_typeof(e -> 'acao') is distinct from 'string'
    or e ->> 'acao' not in ('reservar', 'concluir', 'consultar', 'destinatario', 'vincular_prova')
    or (e ->> 'acao' <> 'concluir' and e ? 'enviado')
    or (e ->> 'acao' not in ('destinatario', 'vincular_prova') and e ?| array['email', 'email_hmac', 'usuario_id', 'modo', 'expira_em'])
    or (e ->> 'acao' = 'destinatario' and e ?| array['usuario_id', 'modo', 'expira_em'])
    or (e ->> 'acao' = 'concluir' and jsonb_typeof(e -> 'enviado') is distinct from 'boolean') then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  begin
    ator := auth_privado.uid(); sessao := (auth_privado.jwt() ->> 'session_id')::uuid;
    req := (e ->> 'request_id')::uuid; convite := (e ->> 'convite_id')::uuid;
    tentativa := (e ->> 'tentativa_id')::uuid; acao := e ->> 'acao';
    inicio := (a ->> 'emitido_em')::timestamptz; fim := (a ->> 'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end;
  if ator is null or sessao is null or req is null or convite is null or tentativa is null
    or inicio is null or fim is null or inicio > clock_timestamp() or fim <= clock_timestamp()
    or fim <= inicio or fim - inicio > interval '30 seconds'
    or a ->> 'usuario_id' is distinct from ator::text or a ->> 'session_id' is distinct from sessao::text
    or a ->> 'request_id' is distinct from req::text or a ->> 'operacao' is distinct from 'api.reenvio_familiar'
    or identidade.verificar_assinatura_atestado(p_transporte ->> 'entrada_canonica', p_transporte ->> 'dados_canonicos', e - 'atestado', a - 'mac', a ->> 'mac') is distinct from true then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  if acao in ('destinatario', 'vincular_prova') then
    sessao_atual := api.consultar_sessao_nativa(req);
    if sessao_atual #>> '{usuario,perfil}' is distinct from 'administrador'
      or sessao_atual #>> '{usuario,id}' is distinct from ator::text
      or sessao_atual #>> '{usuario,ativo}' is distinct from 'true'
      or sessao_atual ->> 'session_id' is distinct from sessao::text
      or jsonb_typeof(e -> 'email') is distinct from 'string'
      or length(e ->> 'email') > 254
      or (e ->> 'email') is distinct from lower(btrim(e ->> 'email'))
      or jsonb_typeof(e -> 'email_hmac') is distinct from 'string' then
      raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
    end if;

    select c.email_hmac, c.paciente_id, c.prova_tentativa_id into convite_atual
      from identidade.convite_familiar c
      where c.id = convite and c.tentativa_envio_id = tentativa
        and c.estado <> 'ativado' and c.acesso_preautorizado_id is not null
        and c.acesso_revogado_em is null
      for update;
    if not found or convite_atual.email_hmac is distinct from e ->> 'email_hmac' then
      return jsonb_build_object('ok', false, 'codigo', 'tentativa_indisponivel');
    end if;
    destinatario := auth_privado.destinatario_convite_familiar(e ->> 'email', convite_atual.email_hmac, convite, convite_atual.paciente_id);
    if acao = 'destinatario' then
      resultado := jsonb_build_object('ok', true) || destinatario;
    else
      begin
        expira := (e ->> 'expira_em')::timestamptz;
        usuario_prova := (e ->> 'usuario_id')::uuid;
      exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
        raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
      end;
      if expira is null or expira <= clock_timestamp() or expira > clock_timestamp() + interval '1 hour'
        or usuario_prova is null or destinatario ->> 'modo' not in ('nova', 'existente')
        or destinatario ->> 'modo' is distinct from e ->> 'modo'
        or destinatario ->> 'usuario_id' is distinct from usuario_prova::text
        or convite_atual.prova_tentativa_id is not distinct from tentativa then
        return jsonb_build_object('ok', false, 'codigo', 'tentativa_indisponivel');
      end if;
      update identidade.convite_familiar
        set prova_tentativa_id = tentativa, prova_usuario_id = usuario_prova,
            prova_modo = e ->> 'modo', prova_expira_em = expira
        where id = convite;
      resultado := jsonb_build_object('ok', true);
    end if;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'consultar_tentativa_familiar', 'convite_familiar', convite,
        case when destinatario ->> 'modo' = 'inelegivel' then 'negado' else 'permitido' end, req);
  elsif acao = 'reservar' then
    sessao_atual := api.consultar_sessao_nativa(req);
    if sessao_atual #>> '{usuario,perfil}' is distinct from 'administrador'
      or sessao_atual #>> '{usuario,id}' is distinct from ator::text
      or sessao_atual #>> '{usuario,ativo}' is distinct from 'true'
      or sessao_atual ->> 'session_id' is distinct from sessao::text then
      raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
    end if;
    -- Havendo entrega possível, apenas a expiração da prova permite outra tentativa.
    -- Uma reserva sem prova ainda não chegou à caixa; mesmo assim aguarda uma hora.
    update identidade.convite_familiar c
      set tentativa_envio_id = null, ultima_tentativa_id = c.tentativa_envio_id
      where c.id = convite and c.estado <> 'ativado' and c.acesso_revogado_em is null
        and c.tentativa_envio_id is not null and c.tentativa_envio_id <> tentativa
        and case when c.tentativa_envio_id = c.prova_tentativa_id
          then c.prova_expira_em <= clock_timestamp()
          else c.atualizado_em <= clock_timestamp() - interval '1 hour' end;
    resultado := identidade.reservar_reenvio_familiar_privado(convite, tentativa, req);
  elsif acao = 'concluir' then
    resultado := identidade.concluir_reenvio_familiar_privado(convite, tentativa, req, (e ->> 'enviado')::boolean);
  else
    resultado := identidade.consultar_tentativa_familiar_privada(convite, tentativa, req);
  end if;
  if fim <= clock_timestamp() then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  return resultado;
end $$;

select set_config('role', current_setting('ffcmapp.prova_convite_migrador'), true);
set local role ffcmapp_ativar_familiar_owner;

create or replace function api.ativar_convite_familiar_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  e jsonb := p_transporte -> 'entrada'; a jsonb := e -> 'atestado';
  ator uuid; sessao uuid; req uuid; convite uuid; paciente uuid; tentativa uuid;
  inicio timestamptz; fim timestamptz; estado_anterior text; v_convite record;
  permitido boolean := false; eventos integer; v_ator uuid; v_operador text;
begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(e) is distinct from 'object'
    or e - array['request_id', 'convite_id', 'email_hmac', 'tipo', 'tentativa_id', 'atestado'] <> '{}'::jsonb
    or jsonb_typeof(e -> 'tipo') is distinct from 'string' or e ->> 'tipo' not in ('invite', 'recovery', 'email')
    or (e ->> 'tipo' = 'email' and not (e ? 'tentativa_id'))
    or jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(e -> 'email_hmac') is distinct from 'string'
    or nullif(btrim(e ->> 'email_hmac'), '') is null then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  begin
    ator := auth_privado.uid(); sessao := (auth_privado.jwt() ->> 'session_id')::uuid;
    req := (e ->> 'request_id')::uuid; convite := (e ->> 'convite_id')::uuid;
    tentativa := (e ->> 'tentativa_id')::uuid;
    inicio := (a ->> 'emitido_em')::timestamptz; fim := (a ->> 'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end;
  if ator is null or sessao is null or req is null or convite is null or inicio is null or fim is null
    or inicio > clock_timestamp() or fim <= clock_timestamp() or fim <= inicio or fim - inicio > interval '30 seconds'
    or a ->> 'usuario_id' is distinct from ator::text or a ->> 'session_id' is distinct from sessao::text
    or a ->> 'request_id' is distinct from req::text or a ->> 'operacao' is distinct from 'api.ativar_convite_familiar'
    or identidade.verificar_assinatura_atestado(p_transporte ->> 'entrada_canonica', p_transporte ->> 'dados_canonicos', e - 'atestado', a - 'mac', a ->> 'mac') is distinct from true
    or not exists (select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  <<ativar>>
  begin
    -- O convite é encontrado pelo par (id, email_hmac): um token de outro e-mail,
    -- ou de outro caso, não alcança este registro.
    select paciente_id, estado, acesso_preautorizado_id, acesso_autorizado_por, motivo_acesso_cifrado,
        acesso_revogado_em, tentativa_envio_id, ultima_tentativa_id,
        prova_tentativa_id, prova_usuario_id, prova_modo, prova_expira_em
      into v_convite from identidade.convite_familiar
      where id = convite and email_hmac = e ->> 'email_hmac'
        and (estado in ('pendente', 'enviado', 'falha') or (estado = 'ativado' and usuario_id = ator)) for update;
    if not found then exit ativar; end if;
    paciente := v_convite.paciente_id; estado_anterior := v_convite.estado;
    -- Sem pré-autorização vigente da equipe não há entrada. Revogar a pré-autorização
    -- fecha na hora, inclusive para um link de convite antigo que ainda esteja válido.
    if v_convite.acesso_preautorizado_id is null or v_convite.acesso_autorizado_por is null
      or v_convite.motivo_acesso_cifrado is null or v_convite.acesso_revogado_em is not null then
      exit ativar;
    end if;
    if v_convite.prova_tentativa_id is not null or tentativa is not null then
      if tentativa is null or v_convite.prova_tentativa_id is distinct from tentativa
        or coalesce(v_convite.tentativa_envio_id, v_convite.ultima_tentativa_id) is distinct from tentativa
        or v_convite.prova_usuario_id is distinct from ator
        or v_convite.prova_expira_em is null or v_convite.prova_expira_em <= clock_timestamp()
        or (v_convite.prova_modo = 'nova' and e ->> 'tipo' <> 'invite')
        or (v_convite.prova_modo = 'existente' and e ->> 'tipo' <> 'email')
        or not auth_privado.conta_elegivel_convite_familiar(
          ator, convite, e ->> 'email_hmac', v_convite.prova_modo, estado_anterior = 'ativado'
        ) then
        exit ativar;
      end if;
    end if;
    -- Vínculo já revogado não é reaberto por ativação nem por recuperação de senha.
    perform 1 from cadastro.acesso_paciente
      where paciente_id = paciente and usuario_id = ator and revogada_em is not null for share;
    if found then exit ativar; end if;
    -- Identidade apenas: estado e titular do convite. Nenhuma linha de perfil ou de
    -- acesso é criada aqui, e o papel dono sequer tem INSERT para isso.
    if estado_anterior <> 'ativado' then
      update identidade.convite_familiar set estado = 'ativado', usuario_id = ator,
        ativado_em = clock_timestamp(), atualizado_em = clock_timestamp(),
        ultima_tentativa_id = coalesce(tentativa_envio_id, ultima_tentativa_id), tentativa_envio_id = null
        where id = convite;
    end if;
    permitido := true;
  end;
  -- Enquanto não houver perfil, o evento sai pelo operador restrito: a ativação não
  -- cria a identidade de aplicação só para conseguir auditar a si mesma.
  select u.id into v_ator from public.usuario u where u.id = ator;
  if v_ator is null then
    select c.operador_auditoria into strict v_operador from identidade.configuracao_auth_nativo c;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), v_ator, v_operador, 'ativar_convite_familiar', 'convite_familiar', convite,
      case when permitido then 'permitido' else 'negado' end, req);
  get diagnostics eventos = row_count;
  if eventos <> 1 then raise exception using errcode = '55000', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  if not permitido then return jsonb_build_object('ok', false); end if;
  if fim <= clock_timestamp() or not exists (select 1 from auth_privado.sessoes() s
    where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  if tentativa is not null then
    return jsonb_build_object('ok', true, 'usuario_id', ator, 'paciente_id', paciente,
      'entrada', auth_privado.entrada_convite_familiar());
  end if;
  return jsonb_build_object('ok', true, 'usuario_id', ator);
end $$;

select set_config('role', current_setting('ffcmapp.prova_convite_migrador'), true);
set local role ffcmapp_cancelar_preautorizacao_owner;

create or replace function api.listar_preautorizacoes_familiares_privado(p_request_id uuid, p_paciente_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid(); v_sessao jsonb; autorizado boolean := false; itens jsonb;
begin
  if p_request_id is null or p_paciente_id is null then
    raise exception using errcode = '22004', message = 'PARAMETRO_OBRIGATORIO';
  end if;
  v_sessao := api.consultar_sessao_nativa(p_request_id);
  if v_sessao is not null and v_sessao #>> '{usuario,perfil}' in ('administrador', 'profissional')
    and v_sessao #>> '{usuario,id}' = ator::text and v_sessao #>> '{usuario,ativo}' = 'true'
    and cadastro.gere_caso(ator, p_paciente_id) then
    autorizado := true;
  end if;
  if autorizado then
    select coalesce(jsonb_agg(jsonb_build_object(
        'convite_id', c.id, 'paciente_id', c.paciente_id, 'estado', c.estado,
        'email', c.email_cifrado, 'criado_em', c.criado_em,
        'envio_em_andamento', c.tentativa_envio_id is not null,
        'reenvio_disponivel', c.acesso_revogado_em is null and c.estado <> 'ativado'
          and (c.tentativa_envio_id is null or case when c.tentativa_envio_id = c.prova_tentativa_id
            then c.prova_expira_em <= clock_timestamp()
            else c.atualizado_em <= clock_timestamp() - interval '1 hour' end),
        'acesso_preautorizado_id', c.acesso_preautorizado_id,
        'acesso_autorizado_em', c.acesso_autorizado_em,
        'acesso_revogado_em', c.acesso_revogado_em) order by c.criado_em, c.id), '[]'::jsonb)
      into itens from identidade.convite_familiar c where c.paciente_id = p_paciente_id;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, 'api.listar_preautorizacoes_familiares', 'convite_familiar',
      case when autorizado then p_paciente_id end, case when autorizado then 'permitido' else 'negado' end, p_request_id);
  if not autorizado then
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', p_request_id);
  end if;
  return jsonb_build_object('ok', true, 'dados', jsonb_build_object('itens', itens), 'request_id', p_request_id);
end $$;

select set_config('role', current_setting('ffcmapp.prova_convite_migrador'), true);
revoke create on schema identidade from ffcmapp_convite_familiar_owner;
revoke create on schema api from ffcmapp_convite_familiar_owner, ffcmapp_ativar_familiar_owner,
  ffcmapp_cancelar_preautorizacao_owner;
do $$ declare v_dono text;
begin
  foreach v_dono in array array[
    'ffcmapp_convite_familiar_owner', 'ffcmapp_ativar_familiar_owner',
    'ffcmapp_cancelar_preautorizacao_owner', 'ffcmapp_auth_nativo_owner'
  ] loop
    if current_setting('ffcmapp.prova_convite_grant_' || v_dono, true) = 'sim' then
      execute format('revoke %I from %I granted by %I', v_dono, current_user, current_user);
    end if;
  end loop;
end $$;
commit;
