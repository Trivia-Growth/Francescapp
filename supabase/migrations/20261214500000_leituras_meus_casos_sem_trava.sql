-- Meus casos sem trava de sessão (fatia sistêmica, coordenação 06/12/2026).
--
-- Mesma causa e correção de #284/#285/#287: `operacao.meus_casos` (`GET /api/meus-casos`, Seu dia do
-- CM e Meus casos) conferia a sessão pela porta antiga `api.consultar_sessao_nativa`, com `FOR
-- UPDATE` na concessão até o commit no ramo Google. É só leitura (grava apenas o evento de
-- auditoria): passa inteira à porta revisada sem trava `api.consultar_sessao_pedido_nativa` (D2),
-- com um evento `consultar_sessao_pedido` e rota. Atestado, alcance e auditoria não mudam.
-- Reversão: recriar a função com a porta antiga (`20261208400000_meus_casos_gestao_caso.sql`).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.meus_casos_sem_trava_migrador', current_user, true);
select set_config('ffcmapp.meus_casos_sem_trava_create',
  has_schema_privilege('ffcmapp_meus_casos_owner', 'operacao', 'CREATE')::text, true);
do $$
declare
  papel text;
  migrador oid := current_user::regrole;
  concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_meus_casos_owner'] loop
    if pg_has_role(current_user, papel, 'SET') then continue; end if;
    if exists (select 1 from pg_auth_members m
      where m.roleid = papel::regrole and m.member = migrador and m.grantor = migrador) then
      raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I',
      papel, current_user, current_user);
    concedidos := array_append(concedidos, papel);
  end loop;
  perform set_config('ffcmapp.meus_casos_sem_trava_owners_temporarios', concedidos::text, true);
  if current_setting('ffcmapp.meus_casos_sem_trava_create') = 'false' then
    grant create on schema operacao to ffcmapp_meus_casos_owner;
  end if;
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean) to ffcmapp_meus_casos_owner;
select set_config('role', current_setting('ffcmapp.meus_casos_sem_trava_migrador'), true);

set local role ffcmapp_meus_casos_owner;
create or replace function operacao.meus_casos(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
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
  -- Porta revisada sem trava (consulta-sessao-por-pedido, D2): Meus casos só lê.
  sessao := api.consultar_sessao_pedido_nativa(p_request_id, 'GET /api/meus-casos', false);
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
select set_config('role', current_setting('ffcmapp.meus_casos_sem_trava_migrador'), true);

do $$
declare papel text;
begin
  if current_setting('ffcmapp.meus_casos_sem_trava_create') = 'false' then
    revoke create on schema operacao from ffcmapp_meus_casos_owner;
  end if;
  foreach papel in array current_setting('ffcmapp.meus_casos_sem_trava_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
