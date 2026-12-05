-- B4 · FR-117. Grau de alcance dos objetivos (escala de −2 a +2) registrado na revisão do plano (J9).
-- A medida do objetivo (linha de base, resultado esperado, prazo, indicador) segue no envelope cifrado
-- versionado do próprio objetivo; aqui ficam só os níveis, ligados à revisão que os registrou.
begin;
set local lock_timeout = '5s';

create table cadastro.nivel_objetivo (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente (id),
  objetivo_id uuid not null references cadastro.objetivo_cuidado (id),
  revisao_versao integer not null,
  nivel smallint not null check (nivel between -2 and 2),
  observacao_cifrada jsonb,
  -- Audiência na hora do registro; a leitura familiar exige também a versão vigente pública.
  publicado boolean not null,
  registrado_em timestamptz not null,
  ator_usuario_id uuid not null references public.usuario (id),
  auditoria_id uuid not null references auditoria.evento (id),
  constraint nivel_objetivo_por_revisao_uq unique (objetivo_id, revisao_versao),
  constraint nivel_objetivo_revisao_fk foreign key (paciente_id, revisao_versao)
    references cadastro.revisao_plano (paciente_id, versao),
  constraint nivel_objetivo_envelope_chk check (observacao_cifrada is null or (
    jsonb_typeof(observacao_cifrada) = 'object'
    and observacao_cifrada - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and observacao_cifrada -> 'formato' = '1'::jsonb
    and jsonb_typeof(observacao_cifrada -> 'key_id') = 'string'
    and jsonb_typeof(observacao_cifrada -> 'nonce') = 'string'
    and jsonb_typeof(observacao_cifrada -> 'ciphertext') = 'string'
    and jsonb_typeof(observacao_cifrada -> 'tag') = 'string'
    and nullif(observacao_cifrada ->> 'key_id', '') is not null
    and nullif(observacao_cifrada ->> 'nonce', '') is not null
    and nullif(observacao_cifrada ->> 'ciphertext', '') is not null
    and nullif(observacao_cifrada ->> 'tag', '') is not null
  ) is true)
);
alter table cadastro.nivel_objetivo enable row level security;
alter table cadastro.nivel_objetivo force row level security;
revoke all on cadastro.nivel_objetivo from public, anon, authenticated, service_role;

create role ffcmapp_progresso_objetivo_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_progresso_objetivo_owner to current_user with inherit false, set true;
grant usage, create on schema api, operacao to ffcmapp_progresso_objetivo_owner;
grant usage on schema cadastro, public, identidade, auth_privado, auditoria to ffcmapp_progresso_objetivo_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), cadastro.case_manager_atual(uuid)
  to ffcmapp_progresso_objetivo_owner;

-- Concessões emitidas pelos donos, inclusive no migrador sem SUPERUSER (mesmo padrão da J9).
select set_config('ffcmapp.b4_migrador', current_user, true);
do $$
declare dono text;
  concedidos text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_sessao_familiar_owner',
      'ffcmapp_atestado_verificador_owner', 'ffcmapp_revisao_plano_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      if exists (
        select 1 from pg_auth_members m where m.roleid = dono::regrole
          and m.member = current_user::regrole and m.grantor = current_user::regrole
      ) then
        raise exception 'MEMBERSHIP_B4_PREEXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.b4_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_progresso_objetivo_owner;
select set_config('role', current_setting('ffcmapp.b4_migrador'), true);
set local role ffcmapp_sessao_familiar_owner;
grant execute on function api.consultar_sessao_familiar_nativa(uuid) to ffcmapp_progresso_objetivo_owner;
select set_config('role', current_setting('ffcmapp.b4_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text, text, jsonb, jsonb, text)
  to ffcmapp_progresso_objetivo_owner;
select set_config('role', current_setting('ffcmapp.b4_migrador'), true);
-- O registro dos níveis reutiliza a revisão da J9 na mesma transação, sem duplicar suas regras.
set local role ffcmapp_revisao_plano_owner;
grant execute on function api.revisao_plano(uuid, uuid, text, jsonb) to ffcmapp_progresso_objetivo_owner;
select set_config('role', current_setting('ffcmapp.b4_migrador'), true);

grant select (id, ativo, perfil) on public.usuario to ffcmapp_progresso_objetivo_owner;
grant select (id) on cadastro.paciente to ffcmapp_progresso_objetivo_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_progresso_objetivo_owner;
grant select (id, paciente_id) on cadastro.objetivo_cuidado to ffcmapp_progresso_objetivo_owner;
grant select (id, objetivo_id, versao, conteudo_cifrado, visibilidade, criado_em)
  on cadastro.objetivo_cuidado_versao to ffcmapp_progresso_objetivo_owner;
grant select (paciente_id, versao, ator_usuario_id) on cadastro.revisao_plano to ffcmapp_progresso_objetivo_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_progresso_objetivo_owner;
grant select, insert on cadastro.nivel_objetivo to ffcmapp_progresso_objetivo_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_progresso_objetivo_owner;

create policy b4_usuario on public.usuario for select to ffcmapp_progresso_objetivo_owner
  using (id = (select auth_privado.uid()) and ativo);
create policy b4_acesso on cadastro.acesso_paciente for select to ffcmapp_progresso_objetivo_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy b4_paciente on cadastro.paciente for select to ffcmapp_progresso_objetivo_owner
  using (exists (select 1 from public.usuario u where u.perfil = 'administrador')
    or exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id));
create policy b4_objetivo on cadastro.objetivo_cuidado for select to ffcmapp_progresso_objetivo_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
-- A versão vigente é escolhida entre todas; o filtro de audiência fica depois, na função.
create policy b4_objetivo_versao on cadastro.objetivo_cuidado_versao for select to ffcmapp_progresso_objetivo_owner
  using (exists (select 1 from cadastro.objetivo_cuidado o where o.id = objetivo_id));
create policy b4_revisao on cadastro.revisao_plano for select to ffcmapp_progresso_objetivo_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy b4_flag on identidade.configuracao_sistema for select to ffcmapp_progresso_objetivo_owner
  using (chave = 'ffcm.plano.ativo');
create policy b4_nivel_leitura on cadastro.nivel_objetivo for select to ffcmapp_progresso_objetivo_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id)
    and (publicado or exists (select 1 from public.usuario u where u.perfil in ('administrador', 'profissional'))));
create policy b4_nivel_gravacao on cadastro.nivel_objetivo for insert to ffcmapp_progresso_objetivo_owner
  with check (ator_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = nivel_objetivo.paciente_id)
    and exists (select 1 from cadastro.case_manager_atual(paciente_id) c where c.usuario_id = ator_usuario_id)
    and exists (select 1 from cadastro.objetivo_cuidado o
      where o.id = objetivo_id and o.paciente_id = nivel_objetivo.paciente_id)
    and exists (select 1 from cadastro.revisao_plano r where r.paciente_id = nivel_objetivo.paciente_id
      and r.versao = revisao_versao and r.ator_usuario_id = nivel_objetivo.ator_usuario_id));
create policy b4_auditoria on auditoria.evento for insert to ffcmapp_progresso_objetivo_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'paciente'
    and acao in ('api.progresso_objetivos.consultar', 'api.progresso_objetivos.familia',
                 'api.progresso_objetivos.registrar'));

set local role ffcmapp_progresso_objetivo_owner;

-- Objetivos vigentes do caso com os níveis em ordem de revisão. A família recebe só o publicado,
-- sem observação nem autor.
create function operacao.progresso_objetivos_leitura(p_paciente uuid, p_familia boolean)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('objetivos', coalesce(jsonb_agg(jsonb_build_object(
      'objetivo_id', x.objetivo_id, 'registro_id', x.registro_id, 'versao', x.versao,
      'conteudo', x.conteudo_cifrado, 'publico', x.visibilidade = 'publica',
      'niveis', x.niveis) order by x.ordem), '[]'::jsonb))
  from (
    select row_number() over (order by criacao.criado_em, o.id) as ordem, o.id as objetivo_id, v.id as registro_id, v.versao, v.conteudo_cifrado, v.visibilidade,
      (select coalesce(jsonb_agg(jsonb_build_object('revisao_versao', n.revisao_versao, 'nivel', n.nivel,
          'registrado_em', n.registrado_em)
          || case when p_familia then '{}'::jsonb else jsonb_build_object('id', n.id,
            'autor_usuario_id', n.ator_usuario_id, 'observacao', n.observacao_cifrada) end
          order by n.revisao_versao), '[]'::jsonb)
        from (select * from cadastro.nivel_objetivo y
          where y.objetivo_id = o.id and (not p_familia or y.publicado)
          order by y.revisao_versao desc limit 24) n) as niveis
    from cadastro.objetivo_cuidado o
    cross join lateral (
      select w.id, w.versao, w.conteudo_cifrado, w.visibilidade from cadastro.objetivo_cuidado_versao w
      where w.objetivo_id = o.id order by w.versao desc limit 1
    ) v
    cross join lateral (
      select w.criado_em from cadastro.objetivo_cuidado_versao w
      where w.objetivo_id = o.id and w.versao = 1
    ) criacao
    where o.paciente_id = p_paciente and (not p_familia or v.visibilidade = 'publica')
    -- Ordem de criação do objetivo, a mesma em que a equipe o conhece.
    order by criacao.criado_em, o.id limit 100
  ) x;
$$;
revoke all on function operacao.progresso_objetivos_leitura(uuid, boolean) from public, anon, authenticated, service_role;

create function api.progresso_objetivos(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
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
  revisao jsonb;
  nova integer;
  item jsonb;
  objetivo uuid;
  vigente text;
  recusa text;
  auditoria_id uuid := gen_random_uuid();
  acao text := 'api.progresso_objetivos.' || p_operacao;
  gravar boolean := p_operacao = 'registrar';
  familia boolean := p_operacao = 'familia';
begin
  if not exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.plano.ativo' and valor = 'true') then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if ator is null or p_sessao_id is null or p_request_id is null
    or auth_privado.jwt()->>'session_id' is distinct from p_sessao_id::text then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if p_operacao is null or p_operacao not in ('consultar','familia','registrar')
    or jsonb_typeof(p_comando) is distinct from 'object' or pg_column_size(p_comando) > 98304 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  select u.perfil into perfil from public.usuario u where u.id = ator;
  sessao := api.consultar_sessao_nativa(p_request_id);
  if sessao is null and perfil = 'familia' then
    sessao := api.consultar_sessao_familiar_nativa(p_request_id);
  end if;
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,perfil}' is distinct from perfil then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if perfil is null or (familia and perfil <> 'familia')
    or (not familia and perfil not in ('administrador','profissional')) then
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
      if versao is null or versao < 0 or versao >= 2147483646
        or jsonb_typeof(entrada->'niveis') is distinct from 'array'
        or jsonb_array_length(entrada->'niveis') not between 1 and 20
        or entrada - array['paciente_id','versao','niveis','request_id','atestado'] <> '{}'::jsonb
        or (entrada ? 'request_id' and entrada->>'request_id' is distinct from p_request_id::text)
        -- A revisão assinada para a J9 tem de ser a mesma deste registro.
        or p_comando#>>'{revisao,entrada,paciente_id}' is distinct from entrada->>'paciente_id'
        or p_comando#>>'{revisao,entrada,versao}' is distinct from entrada->>'versao' then
        return '{"erro":{"codigo":"entrada_invalida"}}';
      end if;
    end if;
    paciente := (entrada->>'paciente_id')::uuid;
    if paciente is null then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;
  exception when invalid_text_representation or numeric_value_out_of_range
    or invalid_datetime_format or datetime_field_overflow then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end;

  perform 1 from cadastro.paciente p where p.id = paciente;
  if not found then
    recusa := 'sem_permissao';
  elsif perfil <> 'administrador' or gravar then
    perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and gravar
    and not exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator) then
    recusa := 'sem_permissao';
  end if;

  if recusa is null and gravar then
    begin
      insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values (auditoria_id, ator, acao, 'paciente', paciente, 'permitido', p_request_id);
      revisao := api.revisao_plano(p_sessao_id, p_request_id, 'registrar', p_comando->'revisao');
      if revisao ? 'erro' then
        recusa := revisao#>>'{erro,codigo}';
        raise exception using errcode = 'P0001', message = 'B4_REVISAO_RECUSADA';
      end if;
      nova := (revisao->>'revisao_versao')::integer;
      if nova is distinct from versao + 1 then
        recusa := 'conflito_versao';
        raise exception using errcode = 'P0001', message = 'B4_REVISAO_INESPERADA';
      end if;
      for item in select value from jsonb_array_elements(entrada->'niveis') loop
        if jsonb_typeof(item) is distinct from 'object'
          or item - array['id','objetivo_id','nivel','observacao'] <> '{}'::jsonb
          or jsonb_typeof(item->'nivel') is distinct from 'number'
          or (item->>'nivel')::numeric not in (-2, -1, 0, 1, 2)
          or (item ? 'observacao' and jsonb_typeof(item->'observacao') is distinct from 'object') then
          raise exception using errcode = 'P0001', message = 'B4_ITEM_INVALIDO';
        end if;
        objetivo := (item->>'objetivo_id')::uuid;
        select w.visibilidade into vigente
          from cadastro.objetivo_cuidado o join cadastro.objetivo_cuidado_versao w on w.objetivo_id = o.id
          where o.id = objetivo and o.paciente_id = paciente order by w.versao desc limit 1;
        if not found then raise exception using errcode = 'P0001', message = 'B4_OBJETIVO_DE_OUTRO_CASO'; end if;
        insert into cadastro.nivel_objetivo values ((item->>'id')::uuid, paciente, objetivo, nova,
          (item->>'nivel')::numeric::smallint, item->'observacao', vigente = 'publica',
          statement_timestamp(), ator, auditoria_id);
      end loop;
      -- Uma escrita que venceu durante o processamento reverte.
      if expira <= clock_timestamp() then
        recusa := 'sem_permissao';
        raise exception using errcode = 'P0001', message = 'B4_ATESTADO_VENCIDO';
      end if;
    exception when raise_exception or unique_violation or check_violation or not_null_violation
      or foreign_key_violation or invalid_text_representation or numeric_value_out_of_range then
      recusa := coalesce(recusa, 'entrada_invalida');
    end;
  end if;

  if not gravar or recusa is not null then
    insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, acao, 'paciente', case when recusa is null then paciente end,
        case when recusa is null then 'permitido' else 'negado' end, p_request_id);
    if not found then raise exception using errcode = '55000', message = 'AUDITORIA_INDISPONIVEL'; end if;
  end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  if gravar then
    return jsonb_build_object('revisao', revisao, 'progresso', operacao.progresso_objetivos_leitura(paciente, false));
  end if;
  return operacao.progresso_objetivos_leitura(paciente, familia);
end $$;
revoke all on function api.progresso_objetivos(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.progresso_objetivos(uuid, uuid, text, jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.b4_migrador'), true);
revoke create on schema api, operacao from ffcmapp_progresso_objetivo_owner;
revoke ffcmapp_progresso_objetivo_owner from current_user;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.b4_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
