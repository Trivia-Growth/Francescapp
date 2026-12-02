-- VIS-036. Somente projeção e código estável. Nenhum texto clínico passa ao cliente.
begin;
set local lock_timeout = '5s';

-- O vínculo pertence ao owner da Agenda. RLS preserva o acesso desse dono e
-- restringe o novo leitor. Restaurar a membership temporária antes de continuar.
select set_config('ffcmapp.casos_agenda_migrador', current_user, true),
  set_config('ffcmapp.casos_agenda_set',
    pg_has_role(current_user, 'ffcmapp_agenda_google_owner', 'SET')::text, true);
do $$
begin
  if current_setting('ffcmapp.casos_agenda_set') = 'false' then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_agenda_google_owner'::regrole
        and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_AGENDA_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_agenda_google_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
end $$;
set local role ffcmapp_agenda_google_owner;
grant select (usuario_id, subject_google, evento_id, paciente_id, retirado_em)
  on identidade.agenda_google_vinculo_paciente to ffcmapp_carteira_owner;
grant select (usuario_id, subject_google)
  on identidade.agenda_google_credencial to ffcmapp_carteira_owner;
alter table identidade.agenda_google_credencial enable row level security;
create policy casos_credencial_agenda on identidade.agenda_google_credencial for select to ffcmapp_carteira_owner using (
  usuario_id = (select auth_privado.uid())
);
alter table identidade.agenda_google_vinculo_paciente enable row level security;
create policy casos_vinculo_agenda on identidade.agenda_google_vinculo_paciente for select to ffcmapp_carteira_owner using (
  usuario_id = (select auth_privado.uid())
  and (select identidade.contexto_acesso_vigente(false)->>'metodo') = 'google_workspace'
  and (select identidade.contexto_acesso_vigente(false)->>'perfil') = 'profissional'
  and retirado_em is null
  and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
  and exists (
    select 1 from identidade.concessao_equipe c
    join identidade.agenda_google_credencial g on (g.usuario_id, g.subject_google) = (c.usuario_id, c.subject_google)
    where c.usuario_id = agenda_google_vinculo_paciente.usuario_id
      and c.subject_google = agenda_google_vinculo_paciente.subject_google
      and c.estado = 'vinculada' and c.metodo = 'google_workspace'
  )
);
select set_config('role', current_setting('ffcmapp.casos_agenda_migrador'), true);
do $$
begin
  if current_setting('ffcmapp.casos_agenda_set') = 'false' then
    execute format('revoke ffcmapp_agenda_google_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;

alter table cadastro.paciente
  add column codigo_caso bigint generated always as identity unique;
grant select (codigo_caso) on cadastro.paciente to ffcmapp_carteira_owner;

grant select (id, paciente_id) on cadastro.objetivo_cuidado, cadastro.tarefa_cuidado,
  cadastro.diario_registro to ffcmapp_carteira_owner;
grant select (id, objetivo_id, versao, conteudo_cifrado) on cadastro.objetivo_cuidado_versao to ffcmapp_carteira_owner;
grant select (id, tarefa_id, versao, conteudo_cifrado) on cadastro.tarefa_cuidado_versao to ffcmapp_carteira_owner;
grant select (criado_em) on cadastro.diario_registro to ffcmapp_carteira_owner;
grant select (diario_registro_id, versao, estado) on cadastro.diario_registro_versao to ffcmapp_carteira_owner;
grant select (paciente_id, profissional_usuario_id, encerrado_em) on cadastro.turno to ffcmapp_carteira_owner;
grant select (operacao_id, usuario_id, estado, funcao, nome_cifrado)
  on identidade.acesso_gerenciado to ffcmapp_carteira_owner;
grant select (email_cifrado) on identidade.concessao_equipe to ffcmapp_carteira_owner;
grant select (usuario_id, subject_google, evento_id, versao, situacao, registrado_em)
  on cadastro.realizacao_compromisso to ffcmapp_carteira_owner;

create policy casos_objetivo on cadastro.objetivo_cuidado for select to ffcmapp_carteira_owner using (
  (select identidade.contexto_acesso_vigente(false)->>'perfil') in ('administrador', 'profissional')
  and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
);
create policy casos_objetivo_versao on cadastro.objetivo_cuidado_versao for select to ffcmapp_carteira_owner using (
  exists (select 1 from cadastro.objetivo_cuidado o where o.id = objetivo_id)
);
create policy casos_tarefa on cadastro.tarefa_cuidado for select to ffcmapp_carteira_owner using (
  (select identidade.contexto_acesso_vigente(false)->>'perfil') = 'profissional'
  and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
);
create policy casos_tarefa_versao on cadastro.tarefa_cuidado_versao for select to ffcmapp_carteira_owner using (
  exists (select 1 from cadastro.tarefa_cuidado t where t.id = tarefa_id)
);
create policy casos_diario on cadastro.diario_registro for select to ffcmapp_carteira_owner using (
  (select identidade.contexto_acesso_vigente(false)->>'perfil') in ('administrador', 'profissional')
  and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
);
create policy casos_diario_versao on cadastro.diario_registro_versao for select to ffcmapp_carteira_owner using (
  exists (select 1 from cadastro.diario_registro d where d.id = diario_registro_id)
);
-- A fonte Meu turno é individual. A consulta por caso não torna turnos alheios visíveis.
create policy casos_turno on cadastro.turno for select to ffcmapp_carteira_owner using (
  (select identidade.contexto_acesso_vigente(false)->>'perfil') = 'profissional'
  and profissional_usuario_id = (select auth_privado.uid())
  and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
);
create policy casos_responsavel_gerenciado on identidade.acesso_gerenciado for select to ffcmapp_carteira_owner using (
  (select identidade.contexto_acesso_vigente(false)->>'perfil') = 'administrador'
  and estado = 'ativo' and funcao in ('administrador', 'case_manager', 'profissional')
);
create policy casos_responsavel_concessao on identidade.concessao_equipe for select to ffcmapp_carteira_owner using (
  (select identidade.contexto_acesso_vigente(false)->>'perfil') = 'administrador'
  and estado = 'vinculada'
);
create policy casos_realizacao on cadastro.realizacao_compromisso for select to ffcmapp_carteira_owner using (
  usuario_id = (select auth_privado.uid()) and exists (
    select 1 from identidade.agenda_google_vinculo_paciente v
    where (v.usuario_id, v.subject_google, v.evento_id) =
      (realizacao_compromisso.usuario_id, realizacao_compromisso.subject_google, realizacao_compromisso.evento_id)
  )
);
create policy casos_auth_nao_admitido on auditoria.evento for insert to ffcmapp_carteira_owner with check (
  ator_usuario_id is null and operador_restrito is null and ator_auth_id = (select auth_privado.uid())
  and acao = 'api.enriquecer_lista_casos' and tipo_objeto = 'carteira' and objeto_id is null
  and resultado = 'negado' and not exists (select 1 from public.usuario u where u.id = (select auth_privado.uid()))
);

select set_config('ffcmapp.casos_migrador', current_user, true),
  set_config('ffcmapp.casos_set', pg_has_role(current_user, 'ffcmapp_carteira_owner', 'SET')::text, true),
  set_config('ffcmapp.casos_create', has_schema_privilege('ffcmapp_carteira_owner', 'api', 'CREATE')::text, true);
do $$
begin
  if current_setting('ffcmapp.casos_set') = 'false' then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_carteira_owner'::regrole
        and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CARTEIRA_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_carteira_owner to %I with inherit false, set true granted by %I', current_user, current_user);
  end if;
  if current_setting('ffcmapp.casos_create') = 'false' then
    grant create on schema api to ffcmapp_carteira_owner;
  end if;
end $$;

set local role ffcmapp_carteira_owner;
create function api.enriquecer_lista_casos(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  e jsonb := p_transporte->'entrada';
  a jsonb := e->'atestado';
  ator uuid := auth_privado.uid();
  sessao uuid;
  req uuid;
  inicio timestamptz;
  fim timestamptz;
  ids uuid[];
  perfil text;
  clinico boolean;
  detalhar boolean;
  pagina jsonb;
  acao constant text := 'api.enriquecer_lista_casos';
begin
  if jsonb_typeof(e->'pacientes') is distinct from 'array'
      or jsonb_typeof(e->'detalhar') is distinct from 'boolean'
      or jsonb_typeof(a) is distinct from 'object'
      or e - array['pacientes','detalhar','request_id','atestado'] <> '{}'::jsonb then
    raise insufficient_privilege;
  end if;
  detalhar := (e->>'detalhar')::boolean;
  if jsonb_array_length(e->'pacientes') not between 1 and (case when detalhar then 20 else 50 end) then
    raise insufficient_privilege;
  end if;
  select array_agg(j.id::uuid order by j.ordem) into ids
    from jsonb_array_elements_text(e->'pacientes') with ordinality as j(id, ordem);
  if cardinality(ids) <> (select count(distinct id) from unnest(ids) as t(id)) then
    raise insufficient_privilege;
  end if;
  sessao := (a->>'session_id')::uuid;
  req := (e->>'request_id')::uuid;
  inicio := (a->>'emitido_em')::timestamptz;
  fim := (a->>'expira_em')::timestamptz;
  if ator is null or sessao is null or req is null or inicio is null or fim is null
      or a->>'usuario_id' is distinct from ator::text
      or a->>'request_id' is distinct from req::text
      or a->>'operacao' is distinct from acao
      or sessao::text is distinct from auth_privado.jwt()->>'session_id'
      or inicio > clock_timestamp() or fim <= clock_timestamp() or fim <= inicio
      or fim - inicio > interval '30 seconds'
      or identidade.verificar_assinatura_atestado(
        p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos', e-'atestado', a-'mac', a->>'mac'
      ) is distinct from true then
    raise insufficient_privilege;
  end if;

  perfil := identidade.perfil_leitura_carteira(sessao, req);
  if perfil is null or perfil not in ('administrador', 'profissional') then
    return identidade.negar_leitura_carteira(req, acao, 'carteira', null,
      case when perfil is null then 'nao_autenticado' else 'sem_permissao' end);
  end if;

  if perfil = 'profissional' then
    perform 1 from cadastro.acesso_paciente x
      where x.usuario_id = ator and x.paciente_id = any(ids) and x.revogada_em is null
      order by x.paciente_id for share of x;
    if (select count(*) from cadastro.acesso_paciente x where x.usuario_id = ator
      and x.paciente_id = any(ids) and x.revogada_em is null) <> cardinality(ids) then
      return identidade.negar_leitura_carteira(req, acao, 'carteira', null, 'sem_permissao');
    end if;
  end if;

  clinico := (identidade.contexto_acesso_vigente(false)->>'perfil' = perfil) is true;
  with casos as materialized (
    select p.id, p.codigo_caso, i.ordem
    from unnest(ids) with ordinality as i(id, ordem)
    join cadastro.paciente p on p.id = i.id
  ), objetivos as materialized (
    select o.paciente_id, v.id, o.id as raiz, v.versao, v.conteudo_cifrado
    from casos c join cadastro.objetivo_cuidado o on o.paciente_id = c.id
    cross join lateral (
      select x.id, x.versao, x.conteudo_cifrado from cadastro.objetivo_cuidado_versao x
      where x.objetivo_id = o.id order by x.versao desc limit 1
    ) v
    where detalhar and clinico
    limit 401
  ), tarefas as materialized (
    select t.paciente_id, v.id, t.id as raiz, v.versao, v.conteudo_cifrado
    from casos c join cadastro.tarefa_cuidado t on t.paciente_id = c.id
    cross join lateral (
      select x.id, x.versao, x.conteudo_cifrado from cadastro.tarefa_cuidado_versao x
      where x.tarefa_id = t.id order by x.versao desc limit 1
    ) v
    where detalhar and clinico
    limit 401
  ), vinculos_agenda as materialized (
    select c.id as paciente_id, v.evento_id, r.situacao, r.registrado_em
    from casos c join identidade.agenda_google_vinculo_paciente v on v.paciente_id = c.id
    left join lateral (
      select x.situacao, x.registrado_em from cadastro.realizacao_compromisso x
      where (x.usuario_id, x.subject_google, x.evento_id) = (v.usuario_id, v.subject_google, v.evento_id)
      order by x.versao desc limit 1
    ) r on true
    where detalhar and clinico and v.usuario_id = ator
  ), agenda_por_caso as (
    select paciente_id, jsonb_agg(evento_id order by evento_id) as ids
    from (select paciente_id, evento_id from vinculos_agenda where situacao is null limit 51) v
    group by paciente_id
    having (select count(*) from (select 1 from vinculos_agenda where situacao is null limit 51) limite) <= 50
  ), contatos as (
    select c.id as paciente_id, 'diario'::text as tipo, max(d.criado_em) as em
    from casos c join cadastro.diario_registro d on d.paciente_id = c.id
    cross join lateral (
      select x.estado from cadastro.diario_registro_versao x
      where x.diario_registro_id = d.id and x.estado in ('publicado','retificado')
      order by x.versao desc limit 1
    ) vigente
    where detalhar and clinico
    group by c.id
    union all
    select c.id, 'turno', max(t.encerrado_em)
    from casos c join cadastro.turno t on t.paciente_id = c.id and t.profissional_usuario_id = ator
    where detalhar and clinico and t.encerrado_em is not null group by c.id
    union all
    select paciente_id, 'compromisso', max(registrado_em)
    from vinculos_agenda where situacao = 'realizado' group by paciente_id
  ), recente as (
    select distinct on (paciente_id) paciente_id, tipo, em from contatos
    order by paciente_id, em desc, case tipo when 'diario' then 0 when 'turno' then 1 else 2 end
  ), objetivo_por_caso as (
    select paciente_id, jsonb_agg(jsonb_build_object('id', id, 'raiz', raiz, 'versao', versao, 'conteudo', conteudo_cifrado)) dados
    from objetivos group by paciente_id
  ), tarefa_por_caso as (
    select paciente_id, jsonb_agg(jsonb_build_object('id', id, 'raiz', raiz, 'versao', versao, 'conteudo', conteudo_cifrado)) dados
    from tarefas group by paciente_id
  )
  select case when (select count(*) from objetivos) > 400 or (select count(*) from tarefas) > 400
    then null
    else coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'codigo', case when clinico then 'CASO-' || lpad(c.codigo_caso::text, greatest(4, length(c.codigo_caso::text)), '0') end,
      'responsavel', case when g.operacao_id is not null
        then jsonb_build_object('id', g.operacao_id, 'campo', 'nome', 'conteudo', g.nome_cifrado)
        when ce.id is not null then jsonb_build_object('id', ce.id, 'campo', 'email', 'conteudo', ce.email_cifrado) end,
      'ultimo_contato', case when r.em is not null then jsonb_build_object('tipo', r.tipo, 'em', r.em) end,
      'agenda_eventos', coalesce(ag.ids, '[]'::jsonb),
      'objetivos', coalesce(o.dados, '[]'::jsonb),
      'tarefas', coalesce(t.dados, '[]'::jsonb)
    ) order by c.ordem), '[]'::jsonb) end
  into pagina
  from casos c
  left join agenda_por_caso ag on ag.paciente_id = c.id
  left join recente r on r.paciente_id = c.id
  left join objetivo_por_caso o on o.paciente_id = c.id
  left join tarefa_por_caso t on t.paciente_id = c.id
  left join lateral (
    select a.responsavel_usuario_id from cadastro.acompanhamento_caso a
    where clinico and perfil = 'administrador' and a.paciente_id = c.id
    order by a.versao desc limit 1
  ) ac on true
  left join lateral (
    select x.operacao_id, x.nome_cifrado from identidade.acesso_gerenciado x
    where x.usuario_id = ac.responsavel_usuario_id and x.estado = 'ativo'
    order by x.operacao_id limit 1
  ) g on true
  left join identidade.concessao_equipe ce on g.operacao_id is null
    and ce.usuario_id = ac.responsavel_usuario_id and ce.estado = 'vinculada';

  if pagina is null then
    return identidade.negar_leitura_carteira(req, acao, 'carteira', null, 'servico_indisponivel');
  end if;
  if jsonb_array_length(pagina) <> cardinality(ids) then
    return identidade.negar_leitura_carteira(req, acao, 'carteira', null, 'sem_permissao');
  end if;
  if fim <= clock_timestamp() or not exists (
    select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())
  ) then
    return identidade.negar_leitura_carteira(req, acao, 'carteira', null, 'nao_autenticado');
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (gen_random_uuid(), ator, acao, 'carteira', 'permitido', req);
  if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  return jsonb_build_object('dados', pagina, 'request_id', req);
end $$;

revoke all on function api.enriquecer_lista_casos(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.enriquecer_lista_casos(jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.casos_migrador'), true);
do $$
begin
  if current_setting('ffcmapp.casos_create') = 'false' then
    revoke create on schema api from ffcmapp_carteira_owner;
  end if;
  if current_setting('ffcmapp.casos_set') = 'false' then
    execute format('revoke ffcmapp_carteira_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
