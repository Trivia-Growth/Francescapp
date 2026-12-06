-- Leituras da Central e da Ficha sem trava de sessão (fatia sistêmica, coordenação 06/12/2026).
--
-- Mesma causa e mesma correção de `20261214200000_leituras_lista_sem_trava.sql` (#284): estas
-- leituras conferiam a sessão pela porta antiga `api.consultar_sessao_nativa`, que no ramo
-- Google faz `FOR UPDATE` na concessão até o commit da RPC; as leituras paralelas da mesma
-- pessoa se enfileiravam. Passam à porta revisada sem trava `api.consultar_sessao_pedido_nativa`
-- (D2 de `consulta-sessao-por-pedido`): mesmas condições e JSON, um evento
-- `consultar_sessao_pedido` com a rota declarada.
--   * `operacao.central_admitir`, só nas leituras `api.operacao_atencao`,
--     `api.operacao_indicadores` e `api.complexidade_caso.consultar`; a escrita
--     `api.complexidade_caso.classificar` (e qualquer outra operação) segue com trava (D3);
--   * `api.ficha_equipe_leitura` (Ficha: retrato e prévia de relatos da equipe): só leituras.
-- Atestado, alcance, auditoria e o resto de cada função não mudam. Reversão: recriar as duas com
-- a chamada a `api.consultar_sessao_nativa` (definições de `20261208100000_central_atencao.sql`
-- e `20261204130007_ficha_equipe_r5.sql`).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.central_ficha_migrador', current_user, true);
select set_config('ffcmapp.central_ficha_create_operacao',
  has_schema_privilege('ffcmapp_central_atencao_owner', 'operacao', 'CREATE')::text, true);
select set_config('ffcmapp.central_ficha_create_api',
  has_schema_privilege('ffcmapp_portal_familia_owner', 'api', 'CREATE')::text, true);
do $$
declare
  papel text;
  migrador oid := current_user::regrole;
  concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_central_atencao_owner', 'ffcmapp_portal_familia_owner'] loop
    if pg_has_role(current_user, papel, 'SET') then continue; end if;
    if exists (select 1 from pg_auth_members m
      where m.roleid = papel::regrole and m.member = migrador and m.grantor = migrador) then
      raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I',
      papel, current_user, current_user);
    concedidos := array_append(concedidos, papel);
  end loop;
  perform set_config('ffcmapp.central_ficha_owners_temporarios', concedidos::text, true);
  if current_setting('ffcmapp.central_ficha_create_operacao') = 'false' then
    grant create on schema operacao to ffcmapp_central_atencao_owner;
  end if;
  if current_setting('ffcmapp.central_ficha_create_api') = 'false' then
    grant create on schema api to ffcmapp_portal_familia_owner;
  end if;
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean)
  to ffcmapp_central_atencao_owner, ffcmapp_portal_familia_owner;
select set_config('role', current_setting('ffcmapp.central_ficha_migrador'), true);

set local role ffcmapp_central_atencao_owner;
create or replace function operacao.central_admitir(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb, p_operacao text, p_campos text[]
) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
begin
  if p_sessao_id is null or p_request_id is null or ator is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":"nao_autenticado"}';
  end if;
  -- Leituras (lista fechada) conferem a sessão pela porta revisada sem trava (D2). Qualquer
  -- outra operação, como a escrita `api.complexidade_caso.classificar`, mantém a porta com
  -- trava até o commit (D3).
  if p_operacao in ('api.operacao_atencao', 'api.operacao_indicadores', 'api.complexidade_caso.consultar') then
    sessao := api.consultar_sessao_pedido_nativa(p_request_id, case p_operacao
      when 'api.operacao_atencao' then 'GET /api/operacao/atencao'
      when 'api.operacao_indicadores' then 'GET /api/operacao/indicadores'
      else 'GET /api/pacientes/~/complexidade' end, false);
  else
    sessao := api.consultar_sessao_nativa(p_request_id);
  end if;
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    return '{"erro":"nao_autenticado"}';
  end if;
  if pg_column_size(p_comando) > 8192
    or jsonb_typeof(atestado) is distinct from 'object'
    or entrada - (p_campos || array['atestado', 'request_id']) <> '{}'::jsonb
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from p_operacao
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    return '{"erro":"sem_permissao"}';
  end if;
  begin
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    return '{"erro":"sem_permissao"}';
  end;
  if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
    or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
    or expira - emitido > interval '30 seconds' then
    return '{"erro":"sem_permissao"}';
  end if;
  return jsonb_build_object('perfil', perfil, 'ator', ator);
end $$;
select set_config('role', current_setting('ffcmapp.central_ficha_migrador'), true);

set local role ffcmapp_portal_familia_owner;
create or replace function api.ficha_equipe_leitura(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid, p_projecao text, p_comando jsonb
)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  acao text;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
  recusa text;
  dados jsonb;
begin
  if p_request_id is null or p_paciente_id is null
    or p_projecao is null or p_projecao not in ('retrato','relatos')
    or pg_column_size(p_comando) > 65536 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
    or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo for share;
  if perfil is null then return '{"erro":{"codigo":"nao_autenticado"}}'; end if;
  -- Porta revisada sem trava (consulta-sessao-por-pedido, D2): retrato e relatos só leem.
  sessao := api.consultar_sessao_pedido_nativa(p_request_id, 'GET /api/pacientes/~/' ||
    case p_projecao when 'retrato' then 'retrato-equipe' else 'previa-relatos' end, false);
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,perfil}' is distinct from perfil then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  acao := 'api.ficha_equipe_' || p_projecao;
  if perfil not in ('administrador','profissional')
    or jsonb_typeof(entrada) is distinct from 'object'
    or jsonb_typeof(atestado) is distinct from 'object' then
    recusa := 'sem_permissao';
  elsif entrada - 'atestado' is distinct from jsonb_build_object(
    'paciente_id', p_paciente_id, 'request_id', p_request_id
  )
    or atestado->>'operacao' is distinct from acao
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
      entrada - 'atestado', atestado - 'mac', atestado->>'mac'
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
      end if;
    exception when invalid_datetime_format or datetime_field_overflow then
      recusa := 'sem_permissao';
    end;
  end if;
  if recusa is null and perfil = 'profissional' then
    perform 1 from cadastro.acesso_paciente a
      where a.paciente_id = p_paciente_id and a.usuario_id = ator and a.revogada_em is null for share;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and not exists (select 1 from cadastro.paciente p where p.id = p_paciente_id) then
    recusa := 'nao_encontrado';
  end if;

  if recusa is null then
    if p_projecao = 'retrato' then
      if exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.portal_familia.ativo' and valor = 'true'::jsonb) then
        select jsonb_build_object('revisao_id', p.revisao_id, 'conteudo', p.conteudo) into dados
        from cadastro.portal_familia_publicacao p
        where p.id = p_paciente_id and p.paciente_id = p_paciente_id
          and p.tipo = 'identidade' and p.visivel;
      end if;
    elsif exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.diario.ativo' and valor = 'true'::jsonb) then
      dados := cadastro.previa_relato_equipe(p_paciente_id);
    else
      recusa := 'nao_encontrado';
    end if;
  end if;
  if recusa is null and (expira <= clock_timestamp() or not exists (
    select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())
  )) then recusa := 'nao_autenticado'; end if;

  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, acao, 'paciente', case when recusa is null then p_paciente_id end,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id);
  if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return jsonb_build_object('paciente_id', p_paciente_id, 'dados', dados);
end $$;
select set_config('role', current_setting('ffcmapp.central_ficha_migrador'), true);

do $$
declare papel text;
begin
  if current_setting('ffcmapp.central_ficha_create_operacao') = 'false' then
    revoke create on schema operacao from ffcmapp_central_atencao_owner;
  end if;
  if current_setting('ffcmapp.central_ficha_create_api') = 'false' then
    revoke create on schema api from ffcmapp_portal_familia_owner;
  end if;
  foreach papel in array current_setting('ffcmapp.central_ficha_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
