-- Agenda e compromissos sem trava de sessão nas leituras (fatia sistêmica, coordenação 06/12/2026).
--
-- Mesma causa e correção de #284/#285/#287/#288: estas leituras conferiam a sessão pela porta
-- antiga `api.consultar_sessao_nativa` (`FOR UPDATE` na concessão até o commit, no ramo Google).
-- Passam à porta revisada sem trava `api.consultar_sessao_pedido_nativa` (D2), com evento e rota:
--   * `operacao.agenda_periodo` (`GET /api/agenda`, Agenda e Hoje): só leitura;
--   * `operacao.compromissos_autenticar`, só nas leituras `listar`/`remarcacoes` do caso e
--     `listar` da família (Portal); as escritas `criar`, `alterar`, `decidir` e `pedir` seguem com
--     trava (D3).
-- Atestado, alcance e auditoria não mudam. Reversão: recriar as duas funções com a porta antiga
-- (`20261205300000_agenda_operacao.sql` e `20261209100000_compromissos_caso.sql`).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.agenda_sem_trava_migrador', current_user, true);
select set_config('ffcmapp.agenda_sem_trava_create_ag',
  has_schema_privilege('ffcmapp_agenda_operacao_owner', 'operacao', 'CREATE')::text, true);
select set_config('ffcmapp.agenda_sem_trava_create_co',
  has_schema_privilege('ffcmapp_compromissos_caso_owner', 'operacao', 'CREATE')::text, true);
do $$
declare
  papel text;
  migrador oid := current_user::regrole;
  concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_agenda_operacao_owner', 'ffcmapp_compromissos_caso_owner'] loop
    if pg_has_role(current_user, papel, 'SET') then continue; end if;
    if exists (select 1 from pg_auth_members m
      where m.roleid = papel::regrole and m.member = migrador and m.grantor = migrador) then
      raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I',
      papel, current_user, current_user);
    concedidos := array_append(concedidos, papel);
  end loop;
  perform set_config('ffcmapp.agenda_sem_trava_owners_temporarios', concedidos::text, true);
  if current_setting('ffcmapp.agenda_sem_trava_create_ag') = 'false' then
    grant create on schema operacao to ffcmapp_agenda_operacao_owner;
  end if;
  if current_setting('ffcmapp.agenda_sem_trava_create_co') = 'false' then
    grant create on schema operacao to ffcmapp_compromissos_caso_owner;
  end if;
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean)
  to ffcmapp_agenda_operacao_owner, ffcmapp_compromissos_caso_owner;
select set_config('role', current_setting('ffcmapp.agenda_sem_trava_migrador'), true);

set local role ffcmapp_agenda_operacao_owner;
create or replace function operacao.agenda_periodo(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb
) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  periodo_inicio timestamptz;
  periodo_fim timestamptz;
  paciente uuid;
  profissional uuid;
  emitido timestamptz;
  expira timestamptz;
  recusa text;
  dados jsonb;
  instante_leitura constant timestamptz := statement_timestamp();
begin
  if p_sessao_id is null or p_request_id is null or ator is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  -- Porta revisada sem trava (consulta-sessao-por-pedido, D2): a Agenda só lê.
  sessao := api.consultar_sessao_pedido_nativa(p_request_id, 'GET /api/agenda', false);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  if perfil not in ('administrador','profissional')
    or pg_column_size(p_comando) > 8192
    or jsonb_typeof(atestado) is distinct from 'object'
    or entrada - array['atestado','inicio','fim','paciente_id','profissional_id','request_id'] <> '{}'::jsonb
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from 'api.agenda_periodo'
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
      periodo_inicio := (entrada->>'inicio')::timestamptz;
      periodo_fim := (entrada->>'fim')::timestamptz;
      paciente := (entrada->>'paciente_id')::uuid;
      profissional := (entrada->>'profissional_id')::uuid;
      if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
        or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
        or expira - emitido > interval '30 seconds' then
        recusa := 'sem_permissao';
      elsif periodo_inicio is null or periodo_fim is null or not isfinite(periodo_inicio) or not isfinite(periodo_fim)
        or periodo_fim <= periodo_inicio or periodo_fim > periodo_inicio + interval '169 hours' then
        recusa := 'entrada_invalida';
      end if;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      recusa := 'entrada_invalida';
    end;
  end if;

  if recusa is null then
    with vinculos as materialized (
      select a.paciente_id from cadastro.acesso_paciente a
      where perfil = 'profissional' and a.usuario_id = ator and a.revogada_em is null
    ), escala as (
      select e.escala_id as id, e.paciente_id,
        coalesce(e.profissional_assumiu_usuario_id, e.profissional_previsto_usuario_id) as profissional_id,
        e.inicio_previsto as inicio, e.fim_previsto as fim, 'previsto'::text as tipo,
        null::timestamptz as observado_em
      from cadastro.turno_escala_versao e
      where e.inicio_previsto < periodo_fim and e.fim_previsto > periodo_inicio
        and (paciente is null or e.paciente_id = paciente)
        and (perfil = 'administrador' or e.paciente_id in (select v.paciente_id from vinculos v))
        and not exists (
          select 1 from cadastro.turno_escala_versao seguinte
          where seguinte.escala_id = e.escala_id and seguinte.versao > e.versao
        )
    ), itens as materialized (
      select e.* from escala e where profissional is null or e.profissional_id = profissional
      union all
      select t.id, t.paciente_id, t.profissional_usuario_id, t.aberto_em, t.encerrado_em, t.situacao,
        case when t.encerrado_em is null then instante_leitura end
      from cadastro.turno t
      where t.aberto_em < periodo_fim
        and ((t.encerrado_em is null and t.aberto_em <= instante_leitura and instante_leitura >= periodo_inicio)
          or t.encerrado_em > periodo_inicio
          or (t.encerrado_em = t.aberto_em and t.aberto_em >= periodo_inicio))
        and (paciente is null or t.paciente_id = paciente)
        and (profissional is null or t.profissional_usuario_id = profissional)
        and (perfil = 'administrador' or t.paciente_id in (select v.paciente_id from vinculos v))
      order by inicio, tipo, id
      limit 501
    )
    select case
      when perfil = 'profissional' and paciente is not null
        and not exists (select 1 from vinculos v where v.paciente_id = paciente)
        then '{"erro":{"codigo":"sem_permissao"}}'::jsonb
      when (select count(*) from itens) > 500
        then '{"erro":{"codigo":"limite_excedido"}}'::jsonb
      else jsonb_build_object(
        'itens', (select coalesce(jsonb_agg(to_jsonb(i) order by i.inicio, i.tipo, i.id), '[]') from itens i),
        'pacientes', (select coalesce(jsonb_agg(jsonb_build_object(
          'paciente_id', p.id, 'nome', p.nome_cifrado,
          'nome_preferencia', p.nome_preferencia_cifrado, 'versao', p.versao
        )), '[]') from cadastro.paciente p where p.id in (select i.paciente_id from itens i)),
        'profissionais', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', ids.profissional_id,
          'nome', case when g.operacao_id is not null
            then jsonb_build_object('id', g.operacao_id, 'campo', 'nome', 'conteudo', g.nome_cifrado)
            when c.id is not null then jsonb_build_object('id', c.id, 'campo', 'email', 'conteudo', c.email_cifrado) end
        )), '[]')
        from (select distinct i.profissional_id from itens i) ids
        left join lateral (
          select x.operacao_id, x.nome_cifrado from identidade.acesso_gerenciado x
          where x.usuario_id = ids.profissional_id and x.estado = 'ativo'
          order by x.operacao_id limit 1
        ) g on true
        left join lateral (
          select x.id, x.email_cifrado from identidade.concessao_equipe x
          where g.operacao_id is null and x.usuario_id = ids.profissional_id
            and x.estado = 'vinculada' and x.metodo = 'google_workspace'
          order by x.id limit 1
        ) c on true)
      )
    end into dados;
    recusa := dados#>>'{erro,codigo}';
    if recusa is null and expira <= clock_timestamp() then recusa := 'nao_autenticado'; end if;
  end if;

  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id, rota)
    values (gen_random_uuid(), ator, 'api.agenda_periodo', 'agenda',
      case when recusa is null then 'permitido' else 'negado' end, p_request_id, 'GET /api/agenda');
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return dados;
end $$;
select set_config('role', current_setting('ffcmapp.agenda_sem_trava_migrador'), true);

set local role ffcmapp_compromissos_caso_owner;
create or replace function operacao.compromissos_autenticar(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb, p_operacao text, p_familia boolean,
  out ator uuid, out perfil text, out erro text
) language plpgsql set search_path = '' as $$
declare
  sessao jsonb;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
begin
  ator := auth_privado.uid();
  if p_sessao_id is null or p_request_id is null or ator is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    erro := 'nao_autenticado'; return;
  end if;
  -- Leituras (ação atestada da entrada: `listar` e `remarcacoes` do caso, `listar` da família)
  -- conferem a sessão pela porta revisada sem trava (D2), com a rota do contrato HTTP. As escritas
  -- (`criar`, `alterar`, `decidir`, `pedir`) mantêm a porta com trava até o commit (D3). A mesma
  -- `acao` decide a operação executada e é verificada pelo atestado logo abaixo.
  if (p_operacao = 'api.compromissos_caso' and entrada->>'acao' in ('listar', 'remarcacoes'))
    or (p_operacao = 'api.compromissos_familia' and entrada->>'acao' = 'listar') then
    sessao := api.consultar_sessao_pedido_nativa(p_request_id, case
      when p_operacao = 'api.compromissos_familia' then 'GET /api/familiar/pacientes/~/acompanhamento'
      when entrada->>'acao' = 'remarcacoes' then 'GET /api/agenda/remarcacoes'
      else 'GET /api/agenda/compromissos' end, p_familia);
  else
    sessao := api.consultar_sessao_nativa(p_request_id);
    if sessao is null and p_familia then
      sessao := api.consultar_sessao_familiar_nativa(p_request_id);
    end if;
  end if;
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    erro := 'nao_autenticado'; return;
  end if;
  if pg_column_size(p_comando) > 16384
    or jsonb_typeof(entrada) is distinct from 'object'
    or jsonb_typeof(atestado) is distinct from 'object'
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from p_operacao
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    erro := 'sem_permissao'; return;
  end if;
  begin
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
  exception when others then
    erro := 'sem_permissao'; return;
  end;
  if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
    or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
    or expira - emitido > interval '30 seconds' then
    erro := 'sem_permissao';
  end if;
end $$;
select set_config('role', current_setting('ffcmapp.agenda_sem_trava_migrador'), true);

do $$
declare papel text;
begin
  if current_setting('ffcmapp.agenda_sem_trava_create_ag') = 'false' then
    revoke create on schema operacao from ffcmapp_agenda_operacao_owner;
  end if;
  if current_setting('ffcmapp.agenda_sem_trava_create_co') = 'false' then
    revoke create on schema operacao from ffcmapp_compromissos_caso_owner;
  end if;
  foreach papel in array current_setting('ffcmapp.agenda_sem_trava_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
