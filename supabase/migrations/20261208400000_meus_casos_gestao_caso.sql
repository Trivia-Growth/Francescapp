-- J4a · FR-102 e FR-103 (jornadas-por-perfil, decisão D3 e decisão 13 de 04/12/2026).
--
-- 1. `cadastro.gere_caso(usuario, paciente)`: fonte única do gate "responsável vigente".
--    Administradora ativa: todos os casos. Profissional: só quando é case manager atual do
--    caso (titular ou substituto vigente, `cadastro.case_manager_atual`) E tem vínculo vigente
--    em `cadastro.acesso_paciente`. Responsabilidade não concede acesso (FR-037), então as duas
--    condições andam juntas (decisão da coordenação de 05/12/2026, design §2).
-- 2. Acesso da família: pré-autorizar, cancelar e listar passam a aceitar o CM responsável,
--    sempre conferido no banco a cada operação, com a recusa auditada.
-- 3. `api.meus_casos`: casos do responsável (e, à parte, os casos em que só atua), ordenados
--    pela regra única de atenção de J3 (`operacao.motivos_atencao`), com a próxima revisão do
--    plano (J9, `operacao.proximas_revisoes_plano`) e os turnos da Agenda (#214). As duas
--    fontes externas são chamadas só se existirem e se este owner tiver EXECUTE: antes disso o
--    campo fica ausente, nunca falso.
--
-- A exportação não muda: qualquer profissional com vínculo vigente já exporta (decisão de
-- 12/11/2026, mantida pela coordenação em 05/12/2026).
-- Rollback em supabase/drafts/20261208400000_meus_casos_gestao_caso_rollback.sql.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.meus_casos_migrador', current_user, true);

-- 1. Gate único ---------------------------------------------------------------------------
create function cadastro.gere_caso(p_usuario uuid, p_paciente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_usuario is not null and p_paciente is not null and exists (
    select 1 from public.usuario u
    where u.id = p_usuario and u.ativo and (
      u.perfil = 'administrador'
      or (u.perfil = 'profissional'
        and exists (select 1 from cadastro.case_manager_atual(p_paciente) c where c.usuario_id = p_usuario)
        and exists (select 1 from cadastro.acesso_paciente a
          where a.paciente_id = p_paciente and a.usuario_id = p_usuario and a.revogada_em is null))))
$$;
revoke all on function cadastro.gere_caso(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function cadastro.gere_caso(uuid, uuid)
  to ffcmapp_convite_familiar_owner, ffcmapp_cancelar_preautorizacao_owner;

-- 2. Acesso da família --------------------------------------------------------------------
-- Só a existência do id no próprio caso do convite (sem oráculo entre casos), para recusar
-- colisão na pré-autorização. Antes de ligar as rotas familiares, o id deve ser reservado no
-- servidor (pendência registrada no estado da mudança).
grant select (id, paciente_id) on cadastro.acesso_paciente to ffcmapp_convite_familiar_owner;
create policy meus_casos_preaut_colisao on cadastro.acesso_paciente for select
  to ffcmapp_convite_familiar_owner using (true);

-- Pré-autorizar: a sessão vigente prova quem é; o gate do caso do convite decide. Convite
-- inexistente e caso alheio respondem igual ao CM (sem enumerar convites de outros casos).
create or replace function identidade.preautorizar_acesso_familiar_privado(
  p_convite_id uuid, p_acesso_id uuid, p_motivo jsonb, p_digest text, p_request_id uuid
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_ator uuid := auth_privado.uid(); v_sessao jsonb; v_convite record;
begin
  if p_convite_id is null or p_acesso_id is null or p_motivo is null or nullif(btrim(p_digest), '') is null or p_request_id is null then
    raise exception using errcode = '22004', message = 'PARAMETRO_OBRIGATORIO';
  end if;
  v_sessao := api.consultar_sessao_nativa(p_request_id);
  if v_sessao is null or v_sessao #>> '{usuario,id}' is distinct from v_ator::text
    or v_sessao #>> '{usuario,ativo}' is distinct from 'true' then
    return jsonb_build_object('ok', false, 'codigo', 'sem_permissao');
  end if;
  -- Conta autenticada fora da equipe (família): recusa auditada, sem ler o convite.
  if coalesce(v_sessao #>> '{usuario,perfil}', '') not in ('administrador', 'profissional') then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), v_ator, 'preautorizar_acesso_familiar', 'convite_familiar', p_convite_id, 'negado', p_request_id);
    return jsonb_build_object('ok', false, 'codigo', 'sem_permissao');
  end if;
  select paciente_id, estado, acesso_preautorizado_id, acesso_autorizado_por, digest_autorizacao, acesso_revogado_em
    into v_convite from identidade.convite_familiar where id = p_convite_id for update;
  if not found or not cadastro.gere_caso(v_ator, v_convite.paciente_id) then
    if found or v_sessao #>> '{usuario,perfil}' <> 'administrador' then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values (gen_random_uuid(), v_ator, 'preautorizar_acesso_familiar', 'convite_familiar', p_convite_id, 'negado', p_request_id);
      return jsonb_build_object('ok', false, 'codigo', 'sem_permissao');
    end if;
    return jsonb_build_object('ok', false, 'codigo', 'convite_indisponivel');
  end if;
  if v_convite.estado = 'ativado' or v_convite.acesso_revogado_em is not null then
    return jsonb_build_object('ok', false, 'codigo', 'convite_indisponivel');
  end if;
  if v_convite.acesso_preautorizado_id is not null and
    (v_convite.acesso_preautorizado_id is distinct from p_acesso_id
      or v_convite.acesso_autorizado_por is distinct from v_ator
      or v_convite.digest_autorizacao is distinct from p_digest) then
    return jsonb_build_object('ok', false, 'codigo', 'operacao_divergente');
  end if;
  -- O id reservado para o acesso familiar não pode ser o de um vínculo que já existe (por
  -- exemplo, o de um profissional do mesmo caso): colisão não é repetição.
  if v_convite.acesso_preautorizado_id is null
    and exists (select 1 from cadastro.acesso_paciente a
      where a.id = p_acesso_id and a.paciente_id = v_convite.paciente_id) then
    return jsonb_build_object('ok', false, 'codigo', 'operacao_divergente');
  end if;
  if v_convite.acesso_preautorizado_id is null then
    update identidade.convite_familiar set acesso_preautorizado_id = p_acesso_id,
      acesso_autorizado_por = v_ator, acesso_autorizado_em = clock_timestamp(),
      motivo_acesso_cifrado = p_motivo, digest_autorizacao = p_digest, atualizado_em = clock_timestamp() where id = p_convite_id;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), v_ator, 'preautorizar_acesso_familiar', 'convite_familiar', p_convite_id, 'permitido', p_request_id);
  return jsonb_build_object('ok', true, 'convite_id', p_convite_id);
end $$;

-- Cancelar: o motivo cifrado da revogação continua obrigatório; o gate é o mesmo.
create or replace function identidade.cancelar_preautorizacao_familiar_privado(
  p_convite_id uuid, p_request_id uuid, p_motivo_revogacao jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_ator uuid := auth_privado.uid(); v_sessao jsonb; v_convite record; v_fechados integer := 0;
begin
  if p_convite_id is null or p_request_id is null or p_motivo_revogacao is null then
    raise exception using errcode = '22004', message = 'PARAMETRO_OBRIGATORIO';
  end if;
  v_sessao := api.consultar_sessao_nativa(p_request_id);
  if v_sessao is null or coalesce(v_sessao #>> '{usuario,perfil}', '') not in ('administrador', 'profissional')
    or v_sessao #>> '{usuario,id}' is distinct from v_ator::text
    or v_sessao #>> '{usuario,ativo}' is distinct from 'true' then
    return jsonb_build_object('ok', false, 'codigo', 'sem_permissao');
  end if;
  select paciente_id, estado, usuario_id, acesso_preautorizado_id, acesso_revogado_em into v_convite
    from identidade.convite_familiar where id = p_convite_id for update;
  if not found or not cadastro.gere_caso(v_ator, v_convite.paciente_id) then
    return jsonb_build_object('ok', false, 'codigo',
      case when not found and v_sessao #>> '{usuario,perfil}' = 'administrador'
        then 'convite_indisponivel' else 'sem_permissao' end);
  end if;
  if v_convite.acesso_preautorizado_id is null then
    return jsonb_build_object('ok', false, 'codigo', 'convite_indisponivel');
  end if;
  if v_convite.acesso_revogado_em is null then
    update identidade.convite_familiar set acesso_revogado_em = clock_timestamp(),
      acesso_revogado_por = v_ator, atualizado_em = clock_timestamp() where id = p_convite_id;
  end if;
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(),
      revogado_por_usuario_id = v_ator, motivo_revogacao_cifrado = p_motivo_revogacao,
      versao = versao + 1
    -- Só o acesso que a própria conta familiar materializou: um id apontado para o vínculo de
    -- um profissional do mesmo caso nunca é fechado por aqui (Equipe do caso é a J4b).
    where id = v_convite.acesso_preautorizado_id and revogada_em is null
      and v_convite.usuario_id is not null and usuario_id = v_convite.usuario_id;
  get diagnostics v_fechados = row_count;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), v_ator, 'cancelar_preautorizacao_familiar', 'convite_familiar', p_convite_id, 'permitido', p_request_id);
  return jsonb_build_object('ok', true, 'convite_id', p_convite_id, 'acessos_fechados', v_fechados);
end $$;

grant select (usuario_id) on identidade.convite_familiar to ffcmapp_cancelar_preautorizacao_owner;
drop policy cancelar_preaut_acesso_update on cadastro.acesso_paciente;
create policy cancelar_preaut_acesso_update on cadastro.acesso_paciente for update
  to ffcmapp_cancelar_preautorizacao_owner
  using (exists (select 1 from identidade.convite_familiar c
    where c.acesso_preautorizado_id = acesso_paciente.id and c.paciente_id = acesso_paciente.paciente_id
      and c.usuario_id = acesso_paciente.usuario_id))
  with check (revogada_em is not null and revogado_por_usuario_id is not null
    and motivo_revogacao_cifrado is not null);

-- Listar: o wrapper pertence ao owner do cancelamento; a troca acontece sob ele.
grant ffcmapp_cancelar_preautorizacao_owner to current_user with inherit false, set true;
grant create on schema api to ffcmapp_cancelar_preautorizacao_owner;
set local role ffcmapp_cancelar_preautorizacao_owner;
-- Cancelar (wrapper): a repetição idempotente também passa pelo gate atual.
create or replace function api.cancelar_preautorizacao_familiar_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  e jsonb := p_transporte -> 'entrada'; a jsonb := e -> 'atestado';
  ator uuid; sessao uuid; req uuid; convite uuid;
  inicio timestamptz; fim timestamptz; anterior operacao.requisicao; resultado jsonb;
  sessao_atual jsonb;
begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(e) is distinct from 'object'
    or e - array['request_id', 'convite_id', 'motivo_cifrado', 'chave_idempotencia',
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
    inicio := (a ->> 'emitido_em')::timestamptz; fim := (a ->> 'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end;
  -- Atestado conferido antes de qualquer leitura da pré-autorização.
  if ator is null or sessao is null or req is null or convite is null or inicio is null or fim is null
    or inicio > clock_timestamp() or fim <= clock_timestamp() or fim <= inicio
    or fim - inicio > interval '30 seconds'
    or a ->> 'usuario_id' is distinct from ator::text or a ->> 'session_id' is distinct from sessao::text
    or a ->> 'request_id' is distinct from req::text
    or a ->> 'operacao' is distinct from 'api.cancelar_preautorizacao_familiar'
    or identidade.verificar_assinatura_atestado(p_transporte ->> 'entrada_canonica',
      p_transporte ->> 'dados_canonicos', e - 'atestado', a - 'mac', a ->> 'mac') is distinct from true then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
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
    -- Repetição só responde a quem ainda tem sessão e alçada no caso agora (J4a): perder a
    -- responsabilidade ou o vínculo não deixa a chave antiga continuar dizendo "permitido".
    sessao_atual := api.consultar_sessao_nativa(req);
    if sessao_atual is null or sessao_atual #>> '{usuario,id}' is distinct from ator::text
      or sessao_atual #>> '{usuario,ativo}' is distinct from 'true'
      or coalesce(sessao_atual #>> '{usuario,perfil}', '') not in ('administrador', 'profissional')
      or not exists (select 1 from identidade.convite_familiar c
        where c.id = convite and cadastro.gere_caso(ator, c.paciente_id)) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values (gen_random_uuid(), ator, 'api.cancelar_preautorizacao_familiar', 'convite_familiar', convite, 'negado', req);
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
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
select set_config('role', current_setting('ffcmapp.meus_casos_migrador'), true);
revoke create on schema api from ffcmapp_cancelar_preautorizacao_owner;
revoke ffcmapp_cancelar_preautorizacao_owner from current_user;

-- 3. Meus casos ---------------------------------------------------------------------------
create role ffcmapp_meus_casos_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_meus_casos_owner to current_user with inherit false, set true;
grant usage on schema public, cadastro, identidade, auditoria, auth_privado to ffcmapp_meus_casos_owner;
grant usage, create on schema api, operacao to ffcmapp_meus_casos_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), cadastro.case_manager_atual(uuid)
  to ffcmapp_meus_casos_owner;

-- EXECUTE de funções alheias é concedido pelos próprios donos, inclusive com migrador
-- restrito. As fontes de J3 e J9 entram só se já existirem (ordem de merge indiferente:
-- quem entrar depois concede ao papel que já existir).
do $$
declare
  alvo text;
  dono text;
  concedidos text[] := '{}';
begin
  foreach alvo in array array[
    'api.consultar_sessao_nativa(uuid)',
    'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)',
    'operacao.motivos_atencao(uuid[])',
    'operacao.proximas_revisoes_plano(uuid[])'
  ] loop
    if to_regprocedure(alvo) is null then continue; end if;
    select r.rolname into strict dono from pg_proc p join pg_roles r on r.oid = p.proowner
      where p.oid = to_regprocedure(alvo);
    if dono <> current_user and not pg_has_role(current_user, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
    perform set_config('role', dono, true);
    execute format('grant execute on function %s to ffcmapp_meus_casos_owner', alvo);
    perform set_config('role', current_setting('ffcmapp.meus_casos_migrador'), true);
  end loop;
  foreach dono in array concedidos loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;

grant select (id, perfil, ativo) on public.usuario to ffcmapp_meus_casos_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_meus_casos_owner;
grant select (id, nome_cifrado, nome_preferencia_cifrado, versao) on cadastro.paciente to ffcmapp_meus_casos_owner;
grant select (paciente_id, versao, situacao) on cadastro.acompanhamento_caso to ffcmapp_meus_casos_owner;
grant select (escala_id, versao, paciente_id, inicio_previsto, fim_previsto,
  profissional_previsto_usuario_id, profissional_assumiu_usuario_id)
  on cadastro.turno_escala_versao to ffcmapp_meus_casos_owner;
grant select (paciente_id, profissional_usuario_id, aberto_em, encerrado_em)
  on cadastro.turno to ffcmapp_meus_casos_owner;
grant select (operacao_id, usuario_id, nome_cifrado, estado) on identidade.acesso_gerenciado
  to ffcmapp_meus_casos_owner;
grant select (id, usuario_id, email_cifrado, metodo, estado) on identidade.concessao_equipe
  to ffcmapp_meus_casos_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
  on auditoria.evento to ffcmapp_meus_casos_owner;

-- O papel não inicia sessão e só é usado pelas funções abaixo, que partem do alcance do
-- próprio ator. A Administradora lê todos os casos; o Profissional, só os do seu vínculo.
create policy meus_casos_usuario on public.usuario for select to ffcmapp_meus_casos_owner
  using (id = (select auth_privado.uid()));
create policy meus_casos_vinculo on cadastro.acesso_paciente for select to ffcmapp_meus_casos_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy meus_casos_paciente on cadastro.paciente for select to ffcmapp_meus_casos_owner
  using (exists (select 1 from public.usuario u where u.ativo and u.perfil = 'administrador')
    or exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id));
create policy meus_casos_acompanhamento on cadastro.acompanhamento_caso for select to ffcmapp_meus_casos_owner
  using (exists (select 1 from cadastro.paciente p where p.id = acompanhamento_caso.paciente_id));
create policy meus_casos_escala on cadastro.turno_escala_versao for select to ffcmapp_meus_casos_owner
  using (exists (select 1 from cadastro.paciente p where p.id = turno_escala_versao.paciente_id));
create policy meus_casos_turno on cadastro.turno for select to ffcmapp_meus_casos_owner
  using (exists (select 1 from cadastro.paciente p where p.id = turno.paciente_id));
create policy meus_casos_nome on identidade.acesso_gerenciado for select to ffcmapp_meus_casos_owner
  using (estado = 'ativo');
create policy meus_casos_email on identidade.concessao_equipe for select to ffcmapp_meus_casos_owner
  using (estado = 'vinculada' and metodo = 'google_workspace');
create policy meus_casos_auditoria on auditoria.evento for insert to ffcmapp_meus_casos_owner with check (
  ator_usuario_id = (select auth_privado.uid()) and acao = 'api.meus_casos' and tipo_objeto = 'meus_casos'
  and rota = 'GET /api/meus-casos'
);

set local role ffcmapp_meus_casos_owner;
create function operacao.meus_casos(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
  paciente uuid;
  recusa text;
  candidatos uuid[];
  base jsonb := '[]';
  ids uuid[] := '{}';
  motivos jsonb := '[]';
  revisoes jsonb := '[]';
  com_motivos boolean := false;
  com_revisao boolean := false;
  dados jsonb;
  instante constant timestamptz := statement_timestamp();
begin
  if p_sessao_id is null or p_request_id is null or ator is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  if perfil not in ('administrador', 'profissional')
    or pg_column_size(p_comando) > 8192
    or jsonb_typeof(atestado) is distinct from 'object'
    or entrada - array['atestado', 'paciente_id', 'request_id'] <> '{}'::jsonb
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from 'api.meus_casos'
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    recusa := 'sem_permissao';
  else
    begin
      emitido := (atestado->>'emitido_em')::timestamptz;
      expira := (atestado->>'expira_em')::timestamptz;
      if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
        or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
        or expira - emitido > interval '30 seconds' then
        recusa := 'sem_permissao';
      elsif entrada ? 'paciente_id' then
        paciente := (entrada->>'paciente_id')::uuid;
        if paciente is null then recusa := 'entrada_invalida'; end if;
      end if;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      recusa := 'entrada_invalida';
    end;
  end if;

  if recusa is null then
    -- Alcance do ator, sem casos encerrados ou transferidos. A Administradora só vê aqui os
    -- casos de que é responsável: os demais já estão na Central e na carteira.
    with alcance as materialized (
      select p.id from cadastro.paciente p
      where (paciente is null or p.id = paciente)
        and (perfil = 'administrador' or exists (select 1 from cadastro.acesso_paciente a
          where a.paciente_id = p.id and a.usuario_id = ator and a.revogada_em is null))
        and coalesce((select s.situacao from cadastro.acompanhamento_caso s where s.paciente_id = p.id
          order by s.versao desc limit 1), 'ativo') not in ('encerrado', 'transferido')
      order by p.id
      limit 2001
    )
    select array_agg(a.id order by a.id) into candidatos from alcance a;
    if cardinality(candidatos) > 2000 then recusa := 'limite_excedido'; end if;
  end if;

  if recusa is null then
    -- Papel do ator em cada caso do alcance: titular, substituto vigente ou só atuação.
    select coalesce(jsonb_agg(jsonb_build_object('paciente_id', x.id, 'papel', x.papel) order by x.id), '[]'::jsonb)
      into base
    from (
      select c.id, coalesce(
        (select min(m.papel) from cadastro.case_manager_atual(c.id) m where m.usuario_id = ator), 'atuo') as papel
      from unnest(coalesce(candidatos, '{}')) c(id)
    ) x
    where perfil = 'profissional' or x.papel <> 'atuo';
    ids := array(select (b->>'paciente_id')::uuid from jsonb_array_elements(base) b);
    if cardinality(ids) > 200 then recusa := 'limite_excedido'; end if;
  end if;

  if recusa is null then
    -- Regra única de atenção (J3) e próxima revisão (J9): só quando instaladas e concedidas.
    if to_regprocedure('operacao.motivos_atencao(uuid[])') is not null then
      if has_function_privilege('operacao.motivos_atencao(uuid[])', 'execute') then
        execute 'select operacao.motivos_atencao($1)' into motivos
          using ids;
        com_motivos := true;
      end if;
    end if;
    if to_regprocedure('operacao.proximas_revisoes_plano(uuid[])') is not null then
      if has_function_privilege('operacao.proximas_revisoes_plano(uuid[])', 'execute') then
        execute 'select coalesce(jsonb_agg(jsonb_build_object(''paciente_id'', r.paciente_id,
            ''data'', to_char(r.proxima_revisao, ''YYYY-MM-DD''), ''estado'', r.estado)), ''[]''::jsonb)
          from operacao.proximas_revisoes_plano($1) r'
          into revisoes using ids;
        com_revisao := true;
      end if;
    end if;

    with casos as materialized (
      select b.paciente_id, b.papel,
        m.valor->'motivos' as motivos,
        coalesce(jsonb_array_length(m.valor->'motivos'), 0) as quantidade,
        m.ordem,
        (select jsonb_build_object('data', r->>'data', 'estado', r->>'estado')
          from jsonb_array_elements(revisoes) r where r->>'paciente_id' = b.paciente_id::text limit 1) as revisao,
        (select jsonb_build_object('inicio', e.inicio_previsto, 'fim', e.fim_previsto,
            'profissional_id', coalesce(e.profissional_assumiu_usuario_id, e.profissional_previsto_usuario_id))
          from cadastro.turno_escala_versao e
          where e.paciente_id = b.paciente_id and e.inicio_previsto >= instante
            and e.inicio_previsto < instante + interval '14 days'
            and not exists (select 1 from cadastro.turno_escala_versao seguinte
              where seguinte.escala_id = e.escala_id and seguinte.versao > e.versao)
          order by e.inicio_previsto, e.escala_id limit 1) as proximo_turno,
        (select jsonb_build_object('aberto_em', t.aberto_em, 'profissional_id', t.profissional_usuario_id)
          from cadastro.turno t
          where t.paciente_id = b.paciente_id and t.encerrado_em is null and t.aberto_em <= instante
          order by t.aberto_em desc limit 1) as turno_aberto
      from jsonb_to_recordset(base) b(paciente_id uuid, papel text)
      left join lateral (
        select x.valor, x.ordem from jsonb_array_elements(motivos) with ordinality x(valor, ordem)
        where x.valor->>'paciente_id' = b.paciente_id::text limit 1
      ) m on true
    ), ordenados as (
      select c.*, row_number() over (order by
        case when c.papel = 'atuo' then 1 else 0 end,
        c.ordem nulls last,
        c.revisao->>'data' nulls last,
        c.paciente_id) as posicao
      from casos c
    ), profissionais as (
      select distinct x.id from ordenados o
      cross join lateral (values ((o.proximo_turno->>'profissional_id')::uuid),
        ((o.turno_aberto->>'profissional_id')::uuid)) x(id)
      where x.id is not null
    )
    select jsonb_build_object(
      'motivos_disponiveis', com_motivos,
      'revisao_disponivel', com_revisao,
      -- Só os campos ausentes do nível do caso saem; `desde` nulo de um motivo é dado.
      'casos', (select coalesce(jsonb_agg((
          select jsonb_object_agg(campo.chave, campo.valor)
          from jsonb_each(jsonb_build_object(
            'paciente_id', o.paciente_id, 'papel', o.papel,
            'motivos', case when com_motivos then coalesce(o.motivos, '[]'::jsonb) end,
            'proxima_revisao', o.revisao,
            'proximo_turno', o.proximo_turno,
            'turno_aberto', o.turno_aberto)) campo(chave, valor)
          where campo.valor <> 'null'::jsonb) order by o.posicao), '[]'::jsonb) from ordenados o),
      'pacientes', (select coalesce(jsonb_agg(jsonb_build_object(
          'paciente_id', p.id, 'nome', p.nome_cifrado,
          'nome_preferencia', p.nome_preferencia_cifrado, 'versao', p.versao)), '[]'::jsonb)
        from cadastro.paciente p where p.id in (select o.paciente_id from ordenados o)),
      'profissionais', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', ids.id,
          'nome', case when g.operacao_id is not null
            then jsonb_build_object('id', g.operacao_id, 'campo', 'nome', 'conteudo', g.nome_cifrado)
            when c.id is not null then jsonb_build_object('id', c.id, 'campo', 'email', 'conteudo', c.email_cifrado) end
        )), '[]'::jsonb)
        from profissionais ids
        left join lateral (
          select x.operacao_id, x.nome_cifrado from identidade.acesso_gerenciado x
          where x.usuario_id = ids.id and x.estado = 'ativo' order by x.operacao_id limit 1
        ) g on true
        left join lateral (
          select x.id, x.email_cifrado from identidade.concessao_equipe x
          where g.operacao_id is null and x.usuario_id = ids.id
            and x.estado = 'vinculada' and x.metodo = 'google_workspace'
          order by x.id limit 1
        ) c on true)
    ) into dados;
    if expira <= clock_timestamp() then recusa := 'nao_autenticado'; end if;
  end if;

  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
    values (gen_random_uuid(), ator, 'api.meus_casos', 'meus_casos', paciente,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id, 'GET /api/meus-casos');
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return dados;
end $$;
revoke all on function operacao.meus_casos(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

-- PostgREST expõe `api`; a implementação continua no schema privado.
create function api.meus_casos(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language sql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
  select operacao.meus_casos(p_sessao_id, p_request_id, p_comando)
$$;
revoke all on function api.meus_casos(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.meus_casos(uuid, uuid, jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.meus_casos_migrador'), true);
revoke create on schema api, operacao from ffcmapp_meus_casos_owner;
revoke ffcmapp_meus_casos_owner from current_user;
commit;
