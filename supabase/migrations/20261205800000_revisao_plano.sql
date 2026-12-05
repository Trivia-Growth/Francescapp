-- J9 · FR-107. Apenas metadados de revisão; o plano clínico permanece no seu domínio.
begin;
set local lock_timeout = '5s';

create table cadastro.cadencia_revisao_plano (
  paciente_id uuid not null references cadastro.paciente (id),
  versao integer not null check (versao > 0),
  intervalo_dias integer not null check (intervalo_dias > 0),
  vigente_desde timestamptz not null,
  ator_usuario_id uuid not null references public.usuario (id),
  auditoria_id uuid not null references auditoria.evento (id),
  primary key (paciente_id, versao)
);
create table cadastro.revisao_plano (
  paciente_id uuid not null references cadastro.paciente (id),
  versao integer not null check (versao > 0),
  id uuid not null unique,
  registrada_em timestamptz not null,
  publicada_a_familia boolean not null,
  ator_usuario_id uuid not null references public.usuario (id),
  auditoria_id uuid not null references auditoria.evento (id),
  primary key (paciente_id, versao)
);
alter table cadastro.cadencia_revisao_plano enable row level security;
alter table cadastro.cadencia_revisao_plano force row level security;
alter table cadastro.revisao_plano enable row level security;
alter table cadastro.revisao_plano force row level security;
revoke all on cadastro.cadencia_revisao_plano, cadastro.revisao_plano from public, anon, authenticated, service_role;

create role ffcmapp_revisao_plano_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_revisao_plano_owner to current_user with inherit false, set true;
grant usage, create on schema api, operacao to ffcmapp_revisao_plano_owner;
grant usage on schema cadastro, public, identidade, auth_privado, auditoria to ffcmapp_revisao_plano_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), cadastro.case_manager_atual(uuid)
  to ffcmapp_revisao_plano_owner;

-- Concessões emitidas pelos donos, inclusive no migrador sem SUPERUSER.
select set_config('ffcmapp.j9_migrador', current_user, true);
do $$
declare dono text;
  concedidos text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      if exists (
        select 1 from pg_auth_members m where m.roleid = dono::regrole
          and m.member = current_user::regrole and m.grantor = current_user::regrole
      ) then
        raise exception 'MEMBERSHIP_J9_PREEXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.j9_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_revisao_plano_owner;
select set_config('role', current_setting('ffcmapp.j9_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text, text, jsonb, jsonb, text)
  to ffcmapp_revisao_plano_owner;
select set_config('role', current_setting('ffcmapp.j9_migrador'), true);

grant select (id, ativo, perfil) on public.usuario to ffcmapp_revisao_plano_owner;
grant select (id, criado_em, nome_cifrado, nome_preferencia_cifrado, versao), update (versao)
  on cadastro.paciente to ffcmapp_revisao_plano_owner;
grant select (paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_revisao_plano_owner;
grant select (paciente_id, situacao, criado_em, versao)
  on cadastro.acompanhamento_caso to ffcmapp_revisao_plano_owner;
grant select (id, paciente_id) on cadastro.objetivo_cuidado to ffcmapp_revisao_plano_owner;
grant select (objetivo_id, versao, criado_em, visibilidade)
  on cadastro.objetivo_cuidado_versao to ffcmapp_revisao_plano_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_revisao_plano_owner;
grant select, insert on cadastro.cadencia_revisao_plano, cadastro.revisao_plano to ffcmapp_revisao_plano_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_revisao_plano_owner;

create policy j9_usuario on public.usuario for select to ffcmapp_revisao_plano_owner
  using (id = (select auth_privado.uid()) and ativo);
create policy j9_acesso on cadastro.acesso_paciente for select to ffcmapp_revisao_plano_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy j9_acesso_lock on cadastro.acesso_paciente for update to ffcmapp_revisao_plano_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);
create policy j9_paciente on cadastro.paciente for select to ffcmapp_revisao_plano_owner
  using (exists (select 1 from public.usuario u where u.perfil = 'administrador')
    or exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id));
create policy j9_paciente_lock on cadastro.paciente for update to ffcmapp_revisao_plano_owner
  using (true) with check (false);
create policy j9_acompanhamento on cadastro.acompanhamento_caso for select to ffcmapp_revisao_plano_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j9_objetivo on cadastro.objetivo_cuidado for select to ffcmapp_revisao_plano_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j9_objetivo_versao on cadastro.objetivo_cuidado_versao for select to ffcmapp_revisao_plano_owner
  using (exists (select 1 from cadastro.objetivo_cuidado o where o.id = objetivo_id));
create policy j9_flag on identidade.configuracao_sistema for select to ffcmapp_revisao_plano_owner
  using (chave = 'ffcm.plano.ativo');
create policy j9_cadencia_leitura on cadastro.cadencia_revisao_plano for select to ffcmapp_revisao_plano_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j9_revisao_leitura on cadastro.revisao_plano for select to ffcmapp_revisao_plano_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j9_cadencia_gravacao on cadastro.cadencia_revisao_plano for insert to ffcmapp_revisao_plano_owner
  with check (ator_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
    and (exists (select 1 from public.usuario u where u.perfil = 'administrador')
      or exists (select 1 from cadastro.case_manager_atual(paciente_id) c where c.usuario_id = ator_usuario_id)));
create policy j9_revisao_gravacao on cadastro.revisao_plano for insert to ffcmapp_revisao_plano_owner
  with check (ator_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
    and exists (select 1 from cadastro.case_manager_atual(paciente_id) c where c.usuario_id = ator_usuario_id));
create policy j9_auditoria on auditoria.evento for insert to ffcmapp_revisao_plano_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'paciente'
    and acao in ('api.revisao_plano.consultar', 'api.revisao_plano.lembretes',
                 'api.revisao_plano.ajustar', 'api.revisao_plano.registrar'));

-- J8 fornece a origem do Portal, com a mesma flag já usada para a equipe.
do $$
begin
  if to_regprocedure('api.origens_avisos_familia(uuid,text[])') is not null then
    grant usage on schema operacao to ffcmapp_portal_familia_owner;
    create policy j9_flag_plano_portal on identidade.configuracao_sistema for select to ffcmapp_portal_familia_owner
      using (chave = 'ffcm.plano.ativo');
  end if;
end $$;

set local role ffcmapp_revisao_plano_owner;

-- A mesma data civil vale para o Plano, o lembrete e a Central.
create function operacao.prazo_revisao_plano(p_paciente uuid)
returns table (intervalo_dias integer, cadencia_versao integer, revisao_versao integer,
  ultima_revisao date, proxima_revisao date, situacao text, estado text)
language sql stable security invoker set search_path = '' as $$
  select d.dias, coalesce(c.versao, 0), coalesce(r.versao, 0), base.revisada,
    base.data_base + d.dias, s.situacao,
    case when base.data_base + d.dias < hoje.data then 'vencida'
         when base.data_base + d.dias <= hoje.data + 7 then 'proxima'
         else 'em_dia' end
  from cadastro.paciente p
  left join lateral (
    select x.intervalo_dias, x.versao from cadastro.cadencia_revisao_plano x
    where x.paciente_id = p.id order by x.versao desc limit 1
  ) c on true
  left join lateral (
    select x.registrada_em, x.versao from cadastro.revisao_plano x
    where x.paciente_id = p.id order by x.versao desc limit 1
  ) r on true
  left join lateral (
    select x.situacao from cadastro.acompanhamento_caso x
    where x.paciente_id = p.id order by x.versao desc limit 1
  ) s on true
  cross join lateral (select coalesce(c.intervalo_dias, 30) as dias) d
  cross join lateral (select (statement_timestamp() at time zone 'America/Sao_Paulo')::date as data) hoje
  cross join lateral (
    select (r.registrada_em at time zone 'America/Sao_Paulo')::date as revisada,
      (coalesce(r.registrada_em,
        (select a.criado_em
          from (
            select x.criado_em, x.versao, x.situacao,
              lag(x.situacao) over (order by x.versao) as anterior
            from cadastro.acompanhamento_caso x where x.paciente_id = p.id
          ) a
          where a.situacao = 'ativo' and a.anterior is distinct from 'ativo'
          order by a.versao desc limit 1),
        (select min(v.criado_em) from cadastro.objetivo_cuidado o join cadastro.objetivo_cuidado_versao v
          on v.objetivo_id = o.id and v.versao = 1 where o.paciente_id = p.id),
        p.criado_em) at time zone 'America/Sao_Paulo')::date as data_base
  ) base
  where p.id = p_paciente;
$$;

-- Verifica a versão vigente antes de filtrar a audiência; uma retirada é respeitada.
create function operacao.plano_tem_objetivo_publico(p_paciente uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from cadastro.objetivo_cuidado o
    cross join lateral (
      select v.visibilidade from cadastro.objetivo_cuidado_versao v
      where v.objetivo_id = o.id order by v.versao desc limit 1
    ) vigente where o.paciente_id = p_paciente and vigente.visibilidade = 'publica'
  );
$$;

create function operacao.revisoes_plano_publicadas(p_paciente uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language sql stable security definer set search_path = '' set row_security = on as $$
  select r.id, r.versao, r.registrada_em
  from cadastro.revisao_plano r
  where r.paciente_id = p_paciente and r.publicada_a_familia
    and exists (select 1 from public.usuario u where u.perfil = 'familia')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente)
    and exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.plano.ativo' and valor = 'true')
    and operacao.plano_tem_objetivo_publico(p_paciente);
$$;
revoke all on function operacao.plano_tem_objetivo_publico(uuid), operacao.revisoes_plano_publicadas(uuid)
  from public, anon, authenticated, service_role;

create function operacao.proximas_revisoes_plano(p_paciente_ids uuid[])
returns table (paciente_id uuid, proxima_revisao date, estado text)
language sql stable security definer set search_path = '' set row_security = on as $$
  select p.id, x.proxima_revisao, x.estado
  from cadastro.paciente p cross join lateral operacao.prazo_revisao_plano(p.id) x
  where cardinality(p_paciente_ids) <= 2000 and p.id = any(p_paciente_ids)
    and exists (select 1 from public.usuario u where u.perfil in ('administrador', 'profissional'))
    and coalesce(x.situacao, 'ativo') not in ('encerrado', 'transferido')
    and exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.plano.ativo' and valor = 'true');
$$;

create function operacao.planos_vencidos(p_paciente_ids uuid[])
returns table (paciente_id uuid, desde date)
language sql stable security definer set search_path = '' set row_security = on as $$
  select x.paciente_id, x.proxima_revisao + 1
  from operacao.proximas_revisoes_plano(p_paciente_ids) x
  where x.estado = 'vencida';
$$;
revoke all on function operacao.prazo_revisao_plano(uuid), operacao.planos_vencidos(uuid[]),
  operacao.proximas_revisoes_plano(uuid[])
  from public, anon, authenticated, service_role;

create function api.revisao_plano(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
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
  sessao := api.consultar_sessao_nativa(p_request_id);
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
revoke all on function api.revisao_plano(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.revisao_plano(uuid, uuid, text, jsonb) to authenticated;

-- Consumidores anteriores a J9 recebem EXECUTE. A fatia também roda isoladamente.
do $$
begin
  if to_regrole('ffcmapp_central_atencao_owner') is not null then
    grant execute on function operacao.planos_vencidos(uuid[]) to ffcmapp_central_atencao_owner;
  end if;
  if to_regprocedure('api.origens_avisos_familia(uuid,text[])') is not null then
    grant execute on function operacao.revisoes_plano_publicadas(uuid) to ffcmapp_portal_familia_owner;
  end if;
  if to_regrole('ffcmapp_meus_casos_owner') is not null then
    grant execute on function operacao.proximas_revisoes_plano(uuid[]) to ffcmapp_meus_casos_owner;
  end if;
end $$;
select set_config('role', current_setting('ffcmapp.j9_migrador'), true);
revoke create on schema api, operacao from ffcmapp_revisao_plano_owner;
revoke ffcmapp_revisao_plano_owner from current_user;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.j9_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
