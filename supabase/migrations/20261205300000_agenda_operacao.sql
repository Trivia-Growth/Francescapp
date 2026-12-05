-- VIS-036. Somente metadados operacionais e envelopes de nome.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.agenda_migrador', current_user, true);

create role ffcmapp_agenda_operacao_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_agenda_operacao_owner to current_user with inherit false, set true;
grant usage on schema public, cadastro, identidade, auditoria, auth_privado to ffcmapp_agenda_operacao_owner;
grant usage, create on schema api, operacao to ffcmapp_agenda_operacao_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt() to ffcmapp_agenda_operacao_owner;

-- Os dois owners das funções existentes concedem somente EXECUTE.
do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner'] loop
    if not pg_has_role(current_user, papel, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
      concedidos := array_append(concedidos, papel);
    end if;
  end loop;
  perform set_config('ffcmapp.agenda_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_agenda_operacao_owner;
select set_config('role', current_setting('ffcmapp.agenda_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_agenda_operacao_owner;
select set_config('role', current_setting('ffcmapp.agenda_migrador'), true);

grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_agenda_operacao_owner;
grant select (id, nome_cifrado, nome_preferencia_cifrado, versao)
  on cadastro.paciente to ffcmapp_agenda_operacao_owner;
grant select (escala_id, versao, paciente_id, inicio_previsto, fim_previsto,
  profissional_previsto_usuario_id, profissional_assumiu_usuario_id)
  on cadastro.turno_escala_versao to ffcmapp_agenda_operacao_owner;
grant select (id, paciente_id, profissional_usuario_id, aberto_em, encerrado_em, situacao)
  on cadastro.turno to ffcmapp_agenda_operacao_owner;
grant select (operacao_id, usuario_id, nome_cifrado, estado) on identidade.acesso_gerenciado
  to ffcmapp_agenda_operacao_owner;
grant select (id, usuario_id, email_cifrado, metodo, estado) on identidade.concessao_equipe
  to ffcmapp_agenda_operacao_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, resultado, request_id, rota)
  on auditoria.evento to ffcmapp_agenda_operacao_owner;

create policy agenda_operacao_vinculo on cadastro.acesso_paciente for select to ffcmapp_agenda_operacao_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
-- O papel é exclusivo das funções abaixo e não pode iniciar sessão.
-- As linhas operacionais entram na projeção somente a partir de casos autorizados.
create policy agenda_operacao_paciente on cadastro.paciente for select to ffcmapp_agenda_operacao_owner using (true);
create policy agenda_operacao_escala on cadastro.turno_escala_versao for select to ffcmapp_agenda_operacao_owner using (true);
create policy agenda_operacao_turno on cadastro.turno for select to ffcmapp_agenda_operacao_owner using (true);
create policy agenda_operacao_nome on identidade.acesso_gerenciado for select to ffcmapp_agenda_operacao_owner using (estado = 'ativo');
create policy agenda_operacao_email on identidade.concessao_equipe for select to ffcmapp_agenda_operacao_owner
  using (estado = 'vinculada' and metodo = 'google_workspace');
create policy agenda_operacao_auditoria on auditoria.evento for insert to ffcmapp_agenda_operacao_owner with check (
  ator_usuario_id = (select auth_privado.uid()) and acao = 'api.agenda_periodo' and tipo_objeto = 'agenda'
  and objeto_id is null and rota = 'GET /api/agenda'
);

set local role ffcmapp_agenda_operacao_owner;
create function operacao.agenda_periodo(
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
  sessao := api.consultar_sessao_nativa(p_request_id);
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
revoke all on function operacao.agenda_periodo(uuid,uuid,jsonb) from public, anon, authenticated, service_role;

-- PostgREST expõe api. A implementação operacional continua num schema privado.
create function api.agenda_periodo(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language sql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
  select operacao.agenda_periodo(p_sessao_id, p_request_id, p_comando)
$$;
revoke all on function api.agenda_periodo(uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.agenda_periodo(uuid,uuid,jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.agenda_migrador'), true);
revoke create on schema api, operacao from ffcmapp_agenda_operacao_owner;
revoke ffcmapp_agenda_operacao_owner from current_user;
do $$
declare papel text;
begin
  foreach papel in array current_setting('ffcmapp.agenda_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
