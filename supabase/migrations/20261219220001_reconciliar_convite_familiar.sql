-- LittleDev #59, releitura do draft #348. Mantém o histórico da primeira migration.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.convite_correcao_migrador', current_user, true);

alter table identidade.convite_familiar
  add column prova_sessao_ativacao_id uuid;

do $$ declare dono text;
begin
  foreach dono in array array[
    'ffcmapp_materializar_familiar_owner', 'ffcmapp_ativar_familiar_owner',
    'ffcmapp_cancelar_preautorizacao_owner'
  ] loop
    if not pg_has_role(current_user, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      perform set_config('ffcmapp.convite_correcao_grant_' || dono, 'sim', true);
    end if;
  end loop;
end $$;

grant create on schema api to ffcmapp_materializar_familiar_owner,
  ffcmapp_ativar_familiar_owner, ffcmapp_cancelar_preautorizacao_owner;
grant select (prova_sessao_ativacao_id), update (prova_sessao_ativacao_id)
  on identidade.convite_familiar to ffcmapp_ativar_familiar_owner;
grant select (usuario_id) on identidade.convite_familiar to ffcmapp_cancelar_preautorizacao_owner;

set local role ffcmapp_materializar_familiar_owner;
create or replace function api.materializar_acesso_familiar_nativa(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  v_ator uuid := auth_privado.uid();
  v_texto text := auth_privado.jwt() ->> 'session_id';
  v_sessao uuid; v_convite record; v_materializados integer := 0;
  v_algum boolean := false; v_registro uuid; v_operador text; v_eventos integer;
begin
  if p_request_id is null then
    raise exception using errcode = '22004', message = 'REQUEST_ID_OBRIGATORIO';
  end if;
  if v_texto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_sessao := v_texto::uuid;
  end if;
  -- Mesma prova de entrada exigida pela sessão familiar: conta, sessão Auth vigente e
  -- autenticação por senha. Sem isso a materialização não é alcançável fora do login.
  if v_ator is null or v_sessao is null
    or not exists (select 1 from auth_privado.sessoes() s where s.id = v_sessao
      and s.user_id = v_ator and (s.not_after is null or s.not_after > clock_timestamp()))
    or not exists (select 1 from jsonb_array_elements(
      case when jsonb_typeof(auth_privado.jwt() -> 'amr') = 'array'
        then auth_privado.jwt() -> 'amr' else '[]'::jsonb end) m where m ->> 'method' = 'password') then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  -- A concessão manual usa esta mesma linha de conta para serializar a criação.
  perform 1 from public.usuario u where u.id = v_ator for update;
  -- Cada pré-autorização vigente vinculada a esta conta, travada na mesma transação.
  -- Revogada, de outro caso ou de outra conta simplesmente não aparece aqui.
  for v_convite in
    select c.id, c.paciente_id, c.acesso_preautorizado_id, c.acesso_autorizado_por, c.motivo_acesso_cifrado
      from identidade.convite_familiar c
      where c.usuario_id = v_ator and c.estado = 'ativado'
        and c.acesso_preautorizado_id is not null and c.acesso_autorizado_por is not null
        and c.motivo_acesso_cifrado is not null and c.acesso_revogado_em is null
      order by c.id for update
  loop
    v_algum := true;
    -- Perfil de aplicação só na primeira vez; a política limita forma e condição.
    insert into public.usuario(id, perfil, ativo) values (v_ator, 'familia', true)
      on conflict (id) do nothing;
    -- A relação prévia, vigente ou encerrada, guarda sua origem e sua justificativa.
    -- Um acesso manual nunca passa a pertencer ao convite.
    perform 1 from cadastro.acesso_paciente a
      where a.paciente_id = v_convite.paciente_id and a.usuario_id = v_ator
      for share;
    if not found then
      insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
        values (v_convite.acesso_preautorizado_id, v_convite.paciente_id, v_ator,
          v_convite.acesso_autorizado_por, v_convite.motivo_acesso_cifrado)
        on conflict do nothing;
      if found then v_materializados := v_materializados + 1; end if;
    end if;
    insert into auditoria.evento(id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), v_ator, null, 'materializar_acesso_familiar', 'convite_familiar',
        v_convite.id, 'permitido', p_request_id);
    get diagnostics v_eventos = row_count;
    if v_eventos <> 1 then raise exception using errcode = '55000', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end loop;
  if not v_algum then
    -- Negado também é auditado. Sem perfil ainda, o evento sai pelo operador restrito.
    select u.id into v_registro from public.usuario u where u.id = v_ator;
    if v_registro is null then
      select c.operador_auditoria into strict v_operador from identidade.configuracao_auth_nativo c;
    end if;
    insert into auditoria.evento(id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), v_registro, v_operador, 'materializar_acesso_familiar', 'convite_familiar',
        null, 'negado', p_request_id);
    get diagnostics v_eventos = row_count;
    if v_eventos <> 1 then raise exception using errcode = '55000', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    return jsonb_build_object('ok', false, 'request_id', p_request_id);
  end if;
  return jsonb_build_object('ok', true, 'materializados', v_materializados, 'request_id', p_request_id);
end $$;

select set_config('role', current_setting('ffcmapp.convite_correcao_migrador'), true);
set local role ffcmapp_cancelar_preautorizacao_owner;

-- Resolve somente o ID reservado no convite. Não toma uma relação manual
-- como contexto da cifra. Convites pendentes já têm um ID reservado.
create function api.contexto_cancelamento_convite_familiar(
  p_convite_id uuid, p_request_id uuid
)
returns uuid language plpgsql security definer set search_path = '' set row_security = on as $$
declare sessao jsonb; acesso uuid;
begin
  if p_convite_id is null or p_request_id is null then return null; end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  if coalesce(sessao #>> '{usuario,perfil}', '') not in ('administrador', 'profissional')
    or sessao #>> '{usuario,id}' is distinct from auth_privado.uid()::text
    or sessao #>> '{usuario,ativo}' is distinct from 'true'
    or sessao ->> 'session_id' is distinct from auth_privado.jwt() ->> 'session_id' then
    return null;
  end if;
  select c.acesso_preautorizado_id into acesso from identidade.convite_familiar c
    left join cadastro.acesso_paciente a on a.id = c.acesso_preautorizado_id
    where c.id = p_convite_id and cadastro.gere_caso(auth_privado.uid(), c.paciente_id)
      and (a.id is null or (c.estado = 'ativado'
        and (a.paciente_id, a.usuario_id) = (c.paciente_id, c.usuario_id)));
  return acesso;
end $$;
revoke all on function api.contexto_cancelamento_convite_familiar(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function api.contexto_cancelamento_convite_familiar(uuid, uuid) to authenticated;

create or replace function api.cancelar_preautorizacao_familiar_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  e jsonb := p_transporte -> 'entrada'; a jsonb := e -> 'atestado';
  ator uuid; sessao uuid; req uuid; convite uuid; acesso uuid; alvo record; vinculo record; sessao_atual jsonb;
  inicio timestamptz; fim timestamptz; anterior operacao.requisicao; resultado jsonb;
begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(e) is distinct from 'object'
    or e - array['request_id', 'convite_id', 'acesso_id', 'motivo_cifrado', 'chave_idempotencia',
      'digest_idempotencia', 'atestado'] <> '{}'::jsonb
    or jsonb_typeof(a) is distinct from 'object'
    or jsonb_typeof(e -> 'motivo_cifrado') is distinct from 'object'
    or jsonb_typeof(e -> 'chave_idempotencia') is distinct from 'string'
    or jsonb_typeof(e -> 'digest_idempotencia') is distinct from 'string'
    or nullif(btrim(e ->> 'chave_idempotencia'), '') is null
    or nullif(btrim(e ->> 'digest_idempotencia'), '') is null then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  begin
    ator := auth_privado.uid(); sessao := (auth_privado.jwt() ->> 'session_id')::uuid;
    req := (e ->> 'request_id')::uuid; convite := (e ->> 'convite_id')::uuid;
    acesso := (e ->> 'acesso_id')::uuid;
    inicio := (a ->> 'emitido_em')::timestamptz; fim := (a ->> 'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end;
  -- Atestado conferido antes de qualquer leitura da pré-autorização.
  if ator is null or sessao is null or req is null or convite is null or acesso is null or inicio is null or fim is null
    or inicio > clock_timestamp() or fim <= clock_timestamp() or fim <= inicio
    or fim - inicio > interval '30 seconds'
    or a ->> 'usuario_id' is distinct from ator::text or a ->> 'session_id' is distinct from sessao::text
    or a ->> 'request_id' is distinct from req::text
    or a ->> 'operacao' is distinct from 'api.cancelar_preautorizacao_familiar'
    or identidade.verificar_assinatura_atestado(p_transporte ->> 'entrada_canonica',
      p_transporte ->> 'dados_canonicos', e - 'atestado', a - 'mac', a ->> 'mac') is distinct from true then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  sessao_atual := api.consultar_sessao_nativa(req);
  if coalesce(sessao_atual #>> '{usuario,perfil}', '') not in ('administrador', 'profissional')
    or sessao_atual #>> '{usuario,id}' is distinct from ator::text
    or sessao_atual #>> '{usuario,ativo}' is distinct from 'true'
    or sessao_atual ->> 'session_id' is distinct from sessao::text then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  select c.acesso_preautorizado_id, c.paciente_id, c.usuario_id, c.estado into alvo
    from identidade.convite_familiar c where c.id = convite for update;
  if not found or alvo.acesso_preautorizado_id is distinct from acesso
    or not cadastro.gere_caso(ator, alvo.paciente_id) then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar', 'convite_familiar', convite, 'negado', req);
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;
  select a.paciente_id, a.usuario_id into vinculo from cadastro.acesso_paciente a
    where a.id = acesso for update;
  if found and (vinculo.paciente_id is distinct from alvo.paciente_id
    or vinculo.usuario_id is distinct from alvo.usuario_id or alvo.estado <> 'ativado')
    or (not found and exists (select 1 from cadastro.acesso_paciente a where a.id = acesso)) then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar', 'convite_familiar', convite, 'negado', req);
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;
  -- Ledger de idempotência: mesma chave com entrada diferente é conflito, não repetição.
  insert into operacao.requisicao(id, ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id)
    values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar',
      e ->> 'chave_idempotencia', e ->> 'digest_idempotencia', 'concluida', convite)
    on conflict (ator_usuario_id, operacao, chave_idempotencia) do nothing returning * into anterior;
  if not found then
    select * into anterior from operacao.requisicao r
      where r.ator_usuario_id = ator and r.operacao = 'api.cancelar_preautorizacao_familiar'
        and r.chave_idempotencia = e ->> 'chave_idempotencia';
    if anterior.digest_entrada is distinct from e ->> 'digest_idempotencia'
      or anterior.estado is distinct from 'concluida' or anterior.resultado_id is distinct from convite then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar', 'convite_familiar', convite, 'negado', req);
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito_idempotencia'), 'request_id', req);
    end if;
    -- Repetição legítima da mesma operação: já está cancelado, nada muda.
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar', 'convite_familiar', convite, 'permitido', req);
    return jsonb_build_object('ok', true, 'repeticao', true, 'convite_id', convite, 'request_id', req);
  end if;
  resultado := identidade.cancelar_preautorizacao_familiar_privado(convite, req, e -> 'motivo_cifrado');
  if resultado ->> 'ok' is distinct from 'true' then
    -- Recusa não consome a chave: a equipe pode corrigir e repetir.
    delete from operacao.requisicao where id = anterior.id;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar', 'convite_familiar', convite, 'negado', req);
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', coalesce(resultado ->> 'codigo', 'sem_permissao')), 'request_id', req);
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar', 'convite_familiar', convite, 'permitido', req);
  if fim <= clock_timestamp() then raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA'; end if;
  return jsonb_build_object('ok', true, 'repeticao', false, 'convite_id', convite,
    'acessos_fechados', resultado -> 'acessos_fechados', 'request_id', req);
end $$;

select set_config('role', current_setting('ffcmapp.convite_correcao_migrador'), true);
set local role ffcmapp_ativar_familiar_owner;

create or replace function api.ativar_convite_familiar_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  e jsonb := p_transporte -> 'entrada'; a jsonb := e -> 'atestado';
  ator uuid; sessao uuid; req uuid; convite uuid; paciente uuid; tentativa uuid;
  inicio timestamptz; fim timestamptz; estado_anterior text; v_convite record; conferir boolean; amr text;
  permitido boolean := false; eventos integer; v_ator uuid; v_operador text;
begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(e) is distinct from 'object'
    or e - array['request_id', 'convite_id', 'email_hmac', 'tipo', 'tentativa_id', 'etapa', 'atestado'] <> '{}'::jsonb
    or jsonb_typeof(e -> 'tipo') is distinct from 'string' or e ->> 'tipo' not in ('invite', 'recovery', 'password')
    or (e ->> 'tipo' = 'password' and not (e ? 'tentativa_id'))
    or (e ? 'etapa' and (e ->> 'etapa' is distinct from 'conferir' or not (e ? 'tentativa_id')
      or e ->> 'tipo' not in ('invite', 'recovery')))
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
  conferir := coalesce(e ->> 'etapa' = 'conferir', false);
  amr := case when e ->> 'tipo' = 'password' then 'password' else 'otp' end;
  <<ativar>>
  begin
    -- O convite é encontrado pelo par (id, email_hmac): um token de outro e-mail,
    -- ou de outro caso, não alcança este registro.
    select paciente_id, estado, acesso_preautorizado_id, acesso_autorizado_por, motivo_acesso_cifrado,
        acesso_revogado_em, tentativa_envio_id, ultima_tentativa_id,
        prova_tentativa_id, prova_usuario_id, prova_modo, prova_expira_em, prova_sessao_ativacao_id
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
        or (estado_anterior = 'ativado' and (
          conferir or v_convite.prova_sessao_ativacao_id is distinct from sessao))
        or (v_convite.prova_modo = 'nova' and e ->> 'tipo' not in ('invite', 'recovery'))
        or (v_convite.prova_modo = 'existente' and (conferir or e ->> 'tipo' <> 'password'))
        or not exists (select 1 from jsonb_array_elements(
          case when jsonb_typeof(auth_privado.jwt() -> 'amr') = 'array'
            then auth_privado.jwt() -> 'amr' else '[]'::jsonb end
        ) m where m ->> 'method' = amr)
        or not auth_privado.conta_elegivel_convite_familiar(
          ator, convite, e ->> 'email_hmac', v_convite.prova_modo, estado_anterior = 'ativado'
        ) then
        exit ativar;
      end if;
    end if;
    -- Uma concessão manual vigente pode coexistir com seu histórico de revogação.
    -- Sem vínculo vigente, o convite não reabre a relação encerrada.
    perform 1 from cadastro.acesso_paciente
      where paciente_id = paciente and usuario_id = ator and revogada_em is null for share;
    if not found and exists (select 1 from cadastro.acesso_paciente
      where paciente_id = paciente and usuario_id = ator and revogada_em is not null) then
      exit ativar;
    end if;
    -- Identidade apenas: estado e titular do convite. Nenhuma linha de perfil ou de
    -- acesso é criada aqui, e o papel dono sequer tem INSERT para isso.
    if not conferir and estado_anterior <> 'ativado' then
      update identidade.convite_familiar set estado = 'ativado', usuario_id = ator,
        ativado_em = clock_timestamp(), atualizado_em = clock_timestamp(),
        prova_sessao_ativacao_id = case when tentativa is not null then sessao end,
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

select set_config('role', current_setting('ffcmapp.convite_correcao_migrador'), true);

create or replace function auth_privado.destinatario_convite_familiar(p_email text, p_email_hmac text, p_convite uuid, p_paciente uuid)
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
         a.encrypted_password, a.invited_at, a.raw_user_meta_data ->> 'convite_familiar_id' as convite,
         p.perfil, p.ativo, count(*) over () as contas
    into u
    from auth.users a left join public.usuario p on p.id = a.id
    where a.email = p_email and a.deleted_at is null;
  if not found then return jsonb_build_object('modo', 'nova'); end if;
  if u.contas <> 1 or u.is_sso_user or u.is_anonymous
    or (u.banned_until is not null and u.banned_until > statement_timestamp())
    or (u.email_confirmed_at is not null and (u.perfil is distinct from 'familia'
      or u.ativo is distinct from true or nullif(u.encrypted_password, '') is null
      or (exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = p_paciente and a.usuario_id = u.id and a.revogada_em is not null)
      and not exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = p_paciente and a.usuario_id = u.id and a.revogada_em is null)))
      and not (u.perfil is null and u.convite is not distinct from p_convite::text
        and u.invited_at is not null and u.email_confirmed_at >= u.invited_at
        and exists (select 1 from identidade.convite_familiar c
          where c.id = p_convite and c.paciente_id = p_paciente
            and c.prova_usuario_id = u.id and c.prova_modo = 'nova')))
    or (u.email_confirmed_at is null and (u.perfil is not null
      or u.convite is distinct from p_convite::text or nullif(u.encrypted_password, '') is not null)) then
    return jsonb_build_object('modo', 'inelegivel');
  end if;
  if u.perfil is null and u.email_confirmed_at is not null then
    return jsonb_build_object('modo', 'nova', 'usuario_id', u.id, 'retomar', true);
  end if;
  if u.email_confirmed_at is not null then
    return jsonb_build_object('modo', 'existente', 'usuario_id', u.id, 'entrada',
      case when exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = u.id
        and g.funcao = 'familia' and g.estado = 'ativo') then 'interno' else 'familiar' end);
  end if;
  return jsonb_build_object('modo', 'nova', 'usuario_id', u.id);
end $$;

revoke create on schema api from ffcmapp_materializar_familiar_owner,
  ffcmapp_cancelar_preautorizacao_owner, ffcmapp_ativar_familiar_owner;

do $$ declare dono text;
begin
  foreach dono in array array[
    'ffcmapp_materializar_familiar_owner', 'ffcmapp_cancelar_preautorizacao_owner',
    'ffcmapp_ativar_familiar_owner'
  ] loop
    if current_setting('ffcmapp.convite_correcao_grant_' || dono, true) = 'sim' then
      execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
    end if;
  end loop;
end $$;
commit;
