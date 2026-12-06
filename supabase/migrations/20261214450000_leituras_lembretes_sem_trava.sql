-- Leituras dos lembretes da lista sem trava de sessão (fatia sistêmica, coordenação 06/12/2026).
--
-- Mesma causa e correção de #284/#285: estas RPCs conferiam a sessão pela porta antiga
-- `api.consultar_sessao_nativa` (`FOR UPDATE` na concessão no ramo Google, até o commit). A tela da
-- lista pede `relatorios-mensais/lembretes` mais de uma vez por abertura e `revisoes-plano/lembretes`
-- junto com as outras leituras, enfileirando-as. Só as LEITURAS passam à porta revisada sem trava
-- `api.consultar_sessao_pedido_nativa` (D2), com um evento `consultar_sessao_pedido` e rota:
--   * `api.relatorio_mensal_familia`: listar, pacote, familia, lembretes (família aceita, como
--     antes), com a rota do contrato HTTP; escritas gerar, revisar e publicar seguem com trava (D3);
--   * `api.revisao_plano`: consultar e lembretes (só equipe, como antes); escritas ajustar e
--     registrar seguem com trava (D3).
-- Atestado, alcance, auditoria e o resto das funções não mudam. Reversão: recriar as duas com a
-- porta antiga (definições de `20261213200000_relatorio_mensal_familia.sql` e
-- `20261208300000_revisao_plano.sql`).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.lembretes_migrador', current_user, true);
select set_config('ffcmapp.lembretes_create_api_rel',
  has_schema_privilege('ffcmapp_relatorio_mensal_owner', 'api', 'CREATE')::text, true);
select set_config('ffcmapp.lembretes_create_api_rev',
  has_schema_privilege('ffcmapp_revisao_plano_owner', 'api', 'CREATE')::text, true);
do $$
declare
  papel text;
  migrador oid := current_user::regrole;
  concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_relatorio_mensal_owner', 'ffcmapp_revisao_plano_owner'] loop
    if pg_has_role(current_user, papel, 'SET') then continue; end if;
    if exists (select 1 from pg_auth_members m
      where m.roleid = papel::regrole and m.member = migrador and m.grantor = migrador) then
      raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I',
      papel, current_user, current_user);
    concedidos := array_append(concedidos, papel);
  end loop;
  perform set_config('ffcmapp.lembretes_owners_temporarios', concedidos::text, true);
  if current_setting('ffcmapp.lembretes_create_api_rel') = 'false' then
    grant create on schema api to ffcmapp_relatorio_mensal_owner;
  end if;
  if current_setting('ffcmapp.lembretes_create_api_rev') = 'false' then
    grant create on schema api to ffcmapp_revisao_plano_owner;
  end if;
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean)
  to ffcmapp_relatorio_mensal_owner, ffcmapp_revisao_plano_owner;
select set_config('role', current_setting('ffcmapp.lembretes_migrador'), true);

set local role ffcmapp_relatorio_mensal_owner;
create or replace function api.relatorio_mensal_familia(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando;
  atestado jsonb;
  emitido timestamptz;
  expira timestamptz;
  paciente uuid;
  mes_pedido date;
  mes_atual date := date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date;
  versao integer;
  registro uuid;
  relatorio uuid;
  vigente record;
  cm boolean := false;
  auditoria_id uuid := gen_random_uuid();
  acao text := 'api.relatorio_mensal.' || p_operacao;
  resposta jsonb;
  recusa text;
  gravar boolean := p_operacao in ('gerar', 'revisar', 'publicar');
begin
  if not exists (select 1 from identidade.configuracao_sistema
    where chave = 'ffcm.relatorio_mensal.ativo' and valor = 'true') then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if ator is null or p_sessao_id is null or p_request_id is null
    or auth_privado.jwt()->>'session_id' is distinct from p_sessao_id::text then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if p_operacao is null or p_operacao not in ('listar', 'pacote', 'gerar', 'revisar', 'publicar', 'familia', 'lembretes')
    or jsonb_typeof(p_comando) is distinct from 'object' or pg_column_size(p_comando) > 65536 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  -- Leituras (listar, pacote, familia, lembretes) conferem a sessão pela porta revisada sem
  -- trava (D2), aceitando a família como antes; as escritas (gerar, revisar, publicar) mantêm a
  -- porta com trava até o commit (D3).
  if gravar then
    sessao := coalesce(api.consultar_sessao_nativa(p_request_id), api.consultar_sessao_familiar_nativa(p_request_id));
  else
    -- Rótulos de rota pelo contrato HTTP (padrões mascarados); `pacote` é o passo interno de
    -- `POST /api/relatorios-mensais/:paciente_id` (geração).
    sessao := api.consultar_sessao_pedido_nativa(p_request_id, case p_operacao
      when 'listar' then 'GET /api/relatorios-mensais/~'
      when 'familia' then 'GET /api/relatorios-mensais/~/familia'
      when 'pacote' then 'POST /api/relatorios-mensais/~'
      else 'GET /api/relatorios-mensais/lembretes' end, true);
  end if;
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if perfil is null or (p_operacao = 'familia' and perfil <> 'familia')
    or (p_operacao <> 'familia' and perfil not in ('administrador', 'profissional')) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;

  begin
    if gravar then
      entrada := p_comando->'entrada';
      atestado := entrada->'atestado';
      emitido := (atestado->>'emitido_em')::timestamptz;
      expira := (atestado->>'expira_em')::timestamptz;
      if atestado->>'operacao' is distinct from acao or atestado->>'usuario_id' is distinct from ator::text
        or atestado->>'session_id' is distinct from p_sessao_id::text
        or atestado->>'request_id' is distinct from p_request_id::text
        or emitido is null or expira is null or emitido > clock_timestamp()
        or expira <= clock_timestamp() or expira <= emitido or expira - emitido > interval '30 seconds'
        or identidade.verificar_assinatura_atestado(
          p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
          entrada - 'atestado', atestado - 'mac', atestado->>'mac'
        ) is distinct from true then
        return '{"erro":{"codigo":"sem_permissao"}}';
      end if;
      versao := (entrada->>'versao')::integer;
      if versao is null or versao < 0 or versao = 2147483647 then
        return '{"erro":{"codigo":"entrada_invalida"}}';
      end if;
      if p_operacao in ('gerar', 'revisar') then
        registro := (entrada->>'registro_id')::uuid;
        if registro is null or jsonb_typeof(entrada->'conteudo') is distinct from 'object'
          or (p_operacao = 'gerar' and (entrada->>'origem' is null or entrada->>'origem' not in ('ia', 'compilacao')
            or jsonb_typeof(entrada->'itens') is distinct from 'number'
            or (entrada->>'origem' = 'ia') is distinct from (jsonb_typeof(entrada->'modelo') = 'string'))) then
          return '{"erro":{"codigo":"entrada_invalida"}}';
        end if;
      end if;
    end if;
    if p_operacao <> 'lembretes' then
      paciente := (entrada->>'paciente_id')::uuid;
      if paciente is null then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;
    end if;
    if p_operacao not in ('listar', 'familia', 'lembretes') then
      mes_pedido := (entrada->>'competencia')::date;
      if mes_pedido is null or extract(day from mes_pedido) <> 1
        or mes_pedido > mes_atual or mes_pedido < date '2020-01-01' then
        return '{"erro":{"codigo":"entrada_invalida"}}';
      end if;
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range
    or invalid_datetime_format or datetime_field_overflow then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end;

  -- Mesma ordem de bloqueio da mudança de responsável e da revogação de acesso.
  -- Os lembretes leem só os casos em que o próprio ator é o CM vigente.
  if p_operacao = 'lembretes' then
    null;
  elsif gravar then
    perform 1 from cadastro.paciente p where p.id = paciente for update;
    if not found then recusa := 'sem_permissao'; end if;
  else
    perform 1 from cadastro.paciente p where p.id = paciente;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and p_operacao <> 'lembretes' then
    if gravar then
      perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente for share;
    else
      perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente;
    end if;
    -- A Administradora lê a lista sem vínculo; tudo o mais exige o vínculo vigente.
    if not found and not (perfil = 'administrador' and p_operacao = 'listar') then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and p_operacao not in ('familia', 'lembretes') then
    cm := exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
      and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente);
    if not cm and not (perfil = 'administrador' and p_operacao = 'listar') then
      recusa := 'sem_permissao';
    end if;
  end if;
  if recusa is null and gravar then
    select r.id as relatorio_id, x.versao, x.estado into vigente
      from cadastro.relatorio_mensal_familia r
      left join lateral (
        select y.versao, y.estado from cadastro.relatorio_mensal_familia_versao y
        where y.relatorio_id = r.id order by y.versao desc limit 1
      ) x on true
      where r.paciente_id = paciente and r.competencia = mes_pedido;
    relatorio := vigente.relatorio_id;
    if expira <= clock_timestamp() then
      recusa := 'sem_permissao';
    elsif versao <> coalesce(vigente.versao, 0) then
      recusa := 'conflito_versao';
    elsif p_operacao = 'gerar' and vigente.estado = 'publicado' then
      recusa := 'conflito';
    elsif p_operacao in ('revisar', 'publicar') and relatorio is null then
      recusa := 'nao_encontrado';
    elsif p_operacao = 'publicar' and vigente.estado is distinct from 'revisado' then
      -- Publicar exige a revisão do CM imediatamente anterior; a guarda da tabela repete a regra.
      recusa := 'conflito';
    end if;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (auditoria_id, ator, acao, 'paciente', case when recusa is null then paciente end,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id);
  if not found then raise exception using errcode = '55000', message = 'AUDITORIA_INDISPONIVEL'; end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;

  if p_operacao = 'lembretes' then
    -- No início de cada mês: o relatório do mês anterior pronto para gerar (ou ainda a publicar).
    return coalesce((select jsonb_agg(jsonb_build_object(
        'caso', jsonb_build_object('paciente_id', l.id, 'nome', l.nome_cifrado,
          'nome_preferencia', l.nome_preferencia_cifrado, 'versao', l.versao),
        'competencia', l.mes, 'estado', l.estado) order by l.id)
      from (
        select p.id, p.nome_cifrado, p.nome_preferencia_cifrado, p.versao,
          (mes_atual - interval '1 month')::date as mes, v.estado
        from cadastro.acesso_paciente a join cadastro.paciente p on p.id = a.paciente_id
        left join lateral (
          select x.estado from cadastro.relatorio_mensal_familia r
          cross join lateral (
            select y.estado from cadastro.relatorio_mensal_familia_versao y
            where y.relatorio_id = r.id order by y.versao desc limit 1
          ) x
          where r.paciente_id = p.id and r.competencia = (mes_atual - interval '1 month')::date
        ) v on true
        where exists (select 1 from cadastro.case_manager_atual(p.id) c where c.usuario_id = ator)
          and coalesce((select s.situacao from cadastro.acompanhamento_caso s where s.paciente_id = p.id
            order by s.versao desc limit 1), 'ativo') not in ('encerrado', 'transferido')
          and v.estado is distinct from 'publicado'
        order by p.id limit 200
      ) l), '[]'::jsonb);
  elsif p_operacao = 'listar' then
    return jsonb_build_object(
      'pode_gerar', cm,
      'competencia_atual', mes_atual,
      'relatorios', coalesce((select jsonb_agg(to_jsonb(v) order by v.competencia desc)
        from operacao.relatorios_mensais_vigentes(paciente) v), '[]'::jsonb));
  elsif p_operacao = 'familia' then
    return coalesce((select jsonb_agg(jsonb_build_object('relatorio_id', v.relatorio_id,
        'competencia', v.competencia, 'versao', v.versao, 'publicado_em', v.atualizado_em,
        'conteudo', v.conteudo) order by v.competencia desc)
      from operacao.relatorios_mensais_vigentes(paciente) v where v.estado = 'publicado'), '[]'::jsonb);
  elsif p_operacao = 'pacote' then
    return operacao.pacote_relatorio_mensal(paciente, mes_pedido);
  end if;

  if relatorio is null then
    relatorio := gen_random_uuid();
    insert into cadastro.relatorio_mensal_familia (id, paciente_id, competencia) values (relatorio, paciente, mes_pedido);
  end if;
  begin
    insert into cadastro.relatorio_mensal_familia_versao
      (id, relatorio_id, versao, estado, origem, conteudo_cifrado, conteudo_versao, modelo, versao_prompt, itens,
       autor_usuario_id, auditoria_id)
    values (
      case when p_operacao = 'publicar' then gen_random_uuid() else registro end, relatorio, versao + 1,
      case p_operacao when 'gerar' then 'rascunho' when 'revisar' then 'revisado' else 'publicado' end,
      case when p_operacao = 'gerar' then entrada->>'origem' else 'case_manager' end,
      case when p_operacao <> 'publicar' then entrada->'conteudo' end,
      case when p_operacao = 'publicar' then versao end,
      case when p_operacao = 'gerar' then entrada->>'modelo' end,
      case when p_operacao = 'gerar' then entrada->>'versao_prompt' end,
      case when p_operacao = 'gerar' then (entrada->>'itens')::integer end,
      ator, auditoria_id);
  exception when check_violation or unique_violation or invalid_text_representation
    or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'RELATORIO_ENTRADA_RECUSADA';
  end;
  return jsonb_build_object('relatorio_id', relatorio, 'competencia', mes_pedido, 'versao', versao + 1,
    'estado', case p_operacao when 'gerar' then 'rascunho' when 'revisar' then 'revisado' else 'publicado' end);
end $$;
select set_config('role', current_setting('ffcmapp.lembretes_migrador'), true);

set local role ffcmapp_revisao_plano_owner;
create or replace function api.revisao_plano(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando;
  atestado jsonb;
  emitido timestamptz;
  expira timestamptz;
  paciente uuid;
  versao integer;
  dias integer;
  prazo record;
  cm boolean := false;
  auditoria_id uuid := gen_random_uuid();
  acao text := 'api.revisao_plano.' || p_operacao;
  resposta jsonb;
  recusa text;
  gravar boolean := p_operacao in ('ajustar','registrar');
begin
  if not exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.plano.ativo' and valor = 'true') then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if ator is null or p_sessao_id is null or p_request_id is null
    or auth_privado.jwt()->>'session_id' is distinct from p_sessao_id::text then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if p_operacao is null or p_operacao not in ('consultar','lembretes','ajustar','registrar')
    or jsonb_typeof(p_comando) is distinct from 'object' or pg_column_size(p_comando) > 8192 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  -- Leituras (consultar, lembretes) pela porta revisada sem trava (D2); escritas (ajustar,
  -- registrar) mantêm a porta com trava (D3).
  if gravar then
    sessao := api.consultar_sessao_nativa(p_request_id);
  else
    sessao := api.consultar_sessao_pedido_nativa(p_request_id, case p_operacao
      when 'consultar' then 'GET /api/revisoes-plano/~' else 'GET /api/revisoes-plano/lembretes' end, false);
  end if;
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if perfil is null or perfil not in ('administrador','profissional') then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;

  begin
    if gravar then
      entrada := p_comando->'entrada';
      atestado := entrada->'atestado';
      emitido := (atestado->>'emitido_em')::timestamptz;
      expira := (atestado->>'expira_em')::timestamptz;
      if atestado->>'operacao' is distinct from acao or atestado->>'usuario_id' is distinct from ator::text
        or atestado->>'session_id' is distinct from p_sessao_id::text
        or atestado->>'request_id' is distinct from p_request_id::text
        or emitido is null or expira is null or emitido > clock_timestamp()
        or expira <= clock_timestamp() or expira <= emitido or expira - emitido > interval '30 seconds'
        or identidade.verificar_assinatura_atestado(
          p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
          entrada - 'atestado', atestado - 'mac', atestado->>'mac'
        ) is distinct from true then
        return '{"erro":{"codigo":"sem_permissao"}}';
      end if;
      versao := (entrada->>'versao')::integer;
      dias := (entrada->>'intervalo_dias')::integer;
      if versao is null or versao < 0 or versao = 2147483647
        or (p_operacao = 'ajustar' and (dias is null or dias not between 1 and 36500)) then
        return '{"erro":{"codigo":"entrada_invalida"}}';
      end if;
    end if;
    if p_operacao <> 'lembretes' then
      paciente := (entrada->>'paciente_id')::uuid;
      if paciente is null then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range
    or invalid_datetime_format or datetime_field_overflow then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end;

  if p_operacao = 'lembretes' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'caso', jsonb_build_object('paciente_id', l.id, 'nome', l.nome_cifrado,
        'nome_preferencia', l.nome_preferencia_cifrado, 'versao', l.versao),
      'proxima_revisao', l.proxima_revisao, 'estado', l.estado)
      order by l.proxima_revisao, l.id), '[]'::jsonb) into resposta
    from (
      select p.id, p.nome_cifrado, p.nome_preferencia_cifrado, p.versao, x.proxima_revisao, x.estado
      from cadastro.acesso_paciente a join cadastro.paciente p on p.id = a.paciente_id
      cross join lateral operacao.prazo_revisao_plano(p.id) x
      where x.estado in ('proxima','vencida')
        and coalesce(x.situacao, 'ativo') not in ('encerrado','transferido')
        and exists (select 1 from cadastro.case_manager_atual(p.id) c where c.usuario_id = ator)
      order by x.proxima_revisao, p.id
    ) l;
  else
    -- Mesma ordem de bloqueio da mudança de responsável e da revogação de acesso.
    if gravar then
      perform 1 from cadastro.paciente p where p.id = paciente for update;
    else
      perform 1 from cadastro.paciente p where p.id = paciente;
    end if;
    if not found then
      recusa := 'sem_permissao';
    end if;
    if recusa is null and (perfil <> 'administrador' or p_operacao = 'registrar') then
      if gravar then
        perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente for share;
      else
        perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente;
      end if;
      if not found then recusa := 'sem_permissao'; end if;
    end if;
    if recusa is null then
      cm := exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
        and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente);
      if (p_operacao = 'registrar' and not cm) or (perfil <> 'administrador' and not cm) then
        recusa := 'sem_permissao';
      end if;
    end if;
    if recusa is null then
      select * into prazo from operacao.prazo_revisao_plano(paciente);
      if gravar and (expira <= clock_timestamp() or coalesce(prazo.situacao, 'ativo') in ('encerrado','transferido')) then
        recusa := 'sem_permissao';
      elsif (p_operacao = 'ajustar' and versao <> prazo.cadencia_versao)
        or (p_operacao = 'registrar' and versao <> prazo.revisao_versao) then
        recusa := 'conflito_versao';
      end if;
    end if;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (auditoria_id, ator, acao, 'paciente', case when recusa is null then paciente end,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id);
  if not found then raise exception using errcode = '55000', message = 'AUDITORIA_INDISPONIVEL'; end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  if p_operacao = 'lembretes' then return resposta; end if;

  if p_operacao = 'ajustar' and dias is distinct from prazo.intervalo_dias then
    insert into cadastro.cadencia_revisao_plano values (paciente, versao + 1, dias, statement_timestamp(), ator, auditoria_id);
  elsif p_operacao = 'registrar' then
    insert into cadastro.revisao_plano values (paciente, versao + 1, gen_random_uuid(), statement_timestamp(),
      operacao.plano_tem_objetivo_publico(paciente), ator, auditoria_id);
  end if;
  if gravar then select * into prazo from operacao.prazo_revisao_plano(paciente); end if;
  return (to_jsonb(prazo) - 'situacao') || jsonb_build_object(
    'pode_ajustar', coalesce(prazo.situacao, 'ativo') not in ('encerrado','transferido') and (perfil = 'administrador' or cm),
    'pode_registrar', coalesce(prazo.situacao, 'ativo') not in ('encerrado','transferido') and cm);
end $$;
select set_config('role', current_setting('ffcmapp.lembretes_migrador'), true);

do $$
declare papel text;
begin
  if current_setting('ffcmapp.lembretes_create_api_rel') = 'false' then
    revoke create on schema api from ffcmapp_relatorio_mensal_owner;
  end if;
  if current_setting('ffcmapp.lembretes_create_api_rev') = 'false' then
    revoke create on schema api from ffcmapp_revisao_plano_owner;
  end if;
  foreach papel in array current_setting('ffcmapp.lembretes_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
