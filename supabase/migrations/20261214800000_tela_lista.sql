-- Lista de casos em um pedido (bff-lista, grupo 1; coordenação 06/12/2026).
--
-- 1. `identidade.casos_enriquecidos`: o miolo do enriquecimento da Lista vira função interna única,
--    chamada por `api.enriquecer_lista_casos` (sem mudar resposta, grants nem auditoria dela) e pela
--    tela. Confere `p_ator = uid`, perfil e, para Profissional, o vínculo vigente com todos os casos.
-- 2. `api.tela_lista`: owner próprio sem BYPASSRLS; atestado da tela; perfil pela porta sem trava;
--    interruptor `ffcm.telas.lista.perfis` (nasce vazio); página, enriquecimento, etapas, resumo e
--    distribuição na mesma transação, cada um num subbloco com estado próprio, pelas RPCs de sempre
--    (mesma regra e auditoria das rotas separadas, com o mesmo `request_id`).
-- Reversão: esvaziar o interruptor; se preciso, `drop function api.tela_lista` e do owner. O miolo
-- extraído pode ficar (a rota rica o usa).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.tela_lista_migrador', current_user, true);

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (gen_random_uuid(), 'ffcm.telas.lista.perfis', '[]', 'lista',
  'Lista de casos em um pedido (perfis)',
  'Perfis da equipe que abrem a Lista de casos pela tela agregada (um pedido). Vazio mantém a Lista pelos pedidos atuais.',
  'servidor')
on conflict (chave) do nothing;

create role ffcmapp_tela_lista_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_tela_lista_owner to current_user with inherit false, set true;
grant usage on schema public, identidade, auditoria, auth_privado to ffcmapp_tela_lista_owner;
grant usage, create on schema api to ffcmapp_tela_lista_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes() to ffcmapp_tela_lista_owner;

do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner',
    'ffcmapp_carteira_owner', 'ffcmapp_api_carteira_owner', 'ffcmapp_etapas_owner'] loop
    if not pg_has_role(current_user, papel, 'SET') then
      if exists (select 1 from pg_auth_members m where m.roleid = papel::regrole
          and m.member = current_user::regrole and m.grantor = current_user::regrole) then
        raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
      concedidos := array_append(concedidos, papel);
    end if;
  end loop;
  perform set_config('ffcmapp.tela_lista_owners_temporarios', concedidos::text, true);
  perform set_config('ffcmapp.tela_lista_create_identidade',
    has_schema_privilege('ffcmapp_carteira_owner', 'identidade', 'CREATE')::text, true);
  if not has_schema_privilege('ffcmapp_carteira_owner', 'identidade', 'CREATE') then
    grant create on schema identidade to ffcmapp_carteira_owner;
  end if;
  perform set_config('ffcmapp.tela_lista_create_api',
    has_schema_privilege('ffcmapp_carteira_owner', 'api', 'CREATE')::text, true);
  if not has_schema_privilege('ffcmapp_carteira_owner', 'api', 'CREATE') then
    grant create on schema api to ffcmapp_carteira_owner;
  end if;
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean) to ffcmapp_tela_lista_owner;
select set_config('role', current_setting('ffcmapp.tela_lista_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text, text, jsonb, jsonb, text) to ffcmapp_tela_lista_owner;
select set_config('role', current_setting('ffcmapp.tela_lista_migrador'), true);
set local role ffcmapp_api_carteira_owner;
grant execute on function api.listar_pacientes(jsonb) to ffcmapp_tela_lista_owner;
select set_config('role', current_setting('ffcmapp.tela_lista_migrador'), true);
set local role ffcmapp_etapas_owner;
grant execute on function api.etapas_caso(uuid, uuid, text, jsonb) to ffcmapp_tela_lista_owner;
select set_config('role', current_setting('ffcmapp.tela_lista_migrador'), true);

set local role ffcmapp_carteira_owner;
create function identidade.casos_enriquecidos(
  p_ator uuid, p_perfil text, p_ids uuid[], p_detalhar boolean, p_eventos text[]
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set plan_cache_mode = force_generic_plan as $$
-- Miolo único do enriquecimento da Lista (bff-lista): usado por `api.enriquecer_lista_casos`
-- (depois do atestado e da admissão dela) e por `api.tela_lista`. Devolve {"dados": [...]},
-- {"dados": null} acima de 400 objetivos ou tarefas, ou {"erro": "sem_permissao"}.
declare
  clinico boolean;
  pagina jsonb;
begin
  if p_ator is null or p_ator is distinct from auth_privado.uid()
    or p_perfil is null or p_perfil not in ('administrador', 'profissional')
    or p_ids is null or cardinality(p_ids) not between 1 and 50
    or cardinality(p_ids) <> (select count(distinct id) from unnest(p_ids) as t(id)) then
    raise insufficient_privilege;
  end if;
  if p_perfil = 'profissional' then
    perform 1 from cadastro.acesso_paciente x
      where x.usuario_id = p_ator and x.paciente_id = any(p_ids) and x.revogada_em is null
      order by x.paciente_id for share of x;
    if (select count(*) from cadastro.acesso_paciente x where x.usuario_id = p_ator
      and x.paciente_id = any(p_ids) and x.revogada_em is null) <> cardinality(p_ids) then
      return '{"erro":"sem_permissao"}'::jsonb;
    end if;
  end if;

  clinico := (identidade.contexto_acesso_vigente(false)->>'perfil' = p_perfil) is true;
  with casos as materialized (
    select p.id, p.codigo_caso, i.ordem
    from unnest(p_ids) with ordinality as i(id, ordem)
    join cadastro.paciente p on p.id = i.id
  ), objetivos as materialized (
    select o.paciente_id, v.id, o.id as raiz, v.versao, v.conteudo_cifrado
    from casos c join cadastro.objetivo_cuidado o on o.paciente_id = c.id
    cross join lateral (
      select x.id, x.versao, x.conteudo_cifrado from cadastro.objetivo_cuidado_versao x
      where x.objetivo_id = o.id order by x.versao desc limit 1
    ) v
    where p_detalhar and clinico
    limit 401
  ), tarefas as materialized (
    select t.paciente_id, v.id, t.id as raiz, v.versao, v.conteudo_cifrado
    from casos c join cadastro.tarefa_cuidado t on t.paciente_id = c.id
    cross join lateral (
      select x.id, x.versao, x.conteudo_cifrado from cadastro.tarefa_cuidado_versao x
      where x.tarefa_id = t.id order by x.versao desc limit 1
    ) v
    where p_detalhar and clinico
    limit 401
  ), vinculos_agenda as materialized (
    select c.id as paciente_id, v.evento_id, r.situacao, r.registrado_em
    from casos c join identidade.agenda_google_vinculo_paciente v on v.paciente_id = c.id
    left join lateral (
      select x.situacao, x.registrado_em from cadastro.realizacao_compromisso x
      where (x.usuario_id, x.subject_google, x.evento_id) = (v.usuario_id, v.subject_google, v.evento_id)
      order by x.versao desc limit 1
    ) r on true
    where p_detalhar and clinico and v.usuario_id = p_ator
  ), agenda_futura as materialized (
    select paciente_id, evento_id from vinculos_agenda
    where situacao is null and evento_id = any(p_eventos)
  ), agenda_limite as (
    select count(*) > 50 as excedido from (select 1 from agenda_futura limit 51) limite
  ), agenda_por_caso as (
    select paciente_id,
      case when not (select excedido from agenda_limite)
        then jsonb_agg(evento_id order by evento_id) end as p_ids,
      (select excedido from agenda_limite) as indisponivel
    from agenda_futura group by paciente_id
  ), contatos as (
    select c.id as paciente_id, 'diario'::text as tipo, max(d.criado_em) as em
    from casos c join cadastro.diario_registro d on d.paciente_id = c.id
    cross join lateral (
      select x.estado from cadastro.diario_registro_versao x
      where x.diario_registro_id = d.id and x.estado in ('publicado','retificado')
      order by x.versao desc limit 1
    ) vigente
    where p_detalhar and clinico
    group by c.id
    union all
    select c.id, 'turno', max(t.encerrado_em)
    from casos c join cadastro.turno t on t.paciente_id = c.id and t.profissional_usuario_id = p_ator
    where p_detalhar and clinico and t.encerrado_em is not null group by c.id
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
      'agenda_eventos', coalesce(ag.p_ids, '[]'::jsonb),
      'agenda_requer_consulta', p_eventos is null and exists (
        select 1 from vinculos_agenda v where v.paciente_id = c.id and v.situacao is null
      ),
      'agenda_indisponivel', coalesce(ag.indisponivel, false),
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
    where clinico and p_perfil = 'administrador' and a.paciente_id = c.id
    order by a.versao desc limit 1
  ) ac on true
  left join lateral (
    select x.operacao_id, x.nome_cifrado from identidade.acesso_gerenciado x
    where x.usuario_id = ac.responsavel_usuario_id and x.estado = 'ativo'
    order by x.operacao_id limit 1
  ) g on true
  left join identidade.concessao_equipe ce on g.operacao_id is null
    and ce.usuario_id = ac.responsavel_usuario_id and ce.estado = 'vinculada';

  return jsonb_build_object('dados', pagina);
end $$;
revoke all on function identidade.casos_enriquecidos(uuid, text, uuid[], boolean, text[]) from public, anon, authenticated, service_role;
grant execute on function identidade.casos_enriquecidos(uuid, text, uuid[], boolean, text[]) to ffcmapp_tela_lista_owner;
grant execute on function identidade.perfil_leitura_carteira(uuid, uuid), api.consultar_resumo_carteira(uuid, uuid)
  to ffcmapp_tela_lista_owner;

create or replace function api.enriquecer_lista_casos(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set plan_cache_mode = force_generic_plan as $$
declare
  e jsonb := p_transporte->'entrada';
  a jsonb := e->'atestado';
  ator uuid := auth_privado.uid();
  sessao uuid;
  req uuid;
  inicio timestamptz;
  fim timestamptz;
  ids uuid[];
  eventos_futuros text[];
  perfil text;
  clinico boolean;
  detalhar boolean;
  pagina jsonb;
  resultado jsonb;
  acao constant text := 'api.enriquecer_lista_casos';
begin
  if jsonb_typeof(e->'pacientes') is distinct from 'array'
      or jsonb_typeof(e->'detalhar') is distinct from 'boolean'
      or jsonb_typeof(a) is distinct from 'object'
      or e - array['pacientes','detalhar','eventos_futuros','request_id','atestado'] <> '{}'::jsonb then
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
  if e ? 'eventos_futuros' then
    if not detalhar or jsonb_typeof(e->'eventos_futuros') is distinct from 'array' then
      raise insufficient_privilege;
    end if;
    if jsonb_array_length(e->'eventos_futuros') > 1000 then
      raise insufficient_privilege;
    end if;
    select coalesce(array_agg(v), '{}'::text[]) into eventos_futuros
      from jsonb_array_elements_text(e->'eventos_futuros') as dados(v);
    if exists (select 1 from unnest(eventos_futuros) as dados(v)
      where v is null or length(v) > 1024 or v !~ '^[A-Za-z0-9_-]+$') then
      raise insufficient_privilege;
    end if;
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

  delete from operacao.lista_casos_atestado where expira_em <= clock_timestamp();
  insert into operacao.lista_casos_atestado(request_id, expira_em)
    values (req, fim) on conflict do nothing;
  if not found then
    return identidade.negar_leitura_carteira(req, acao, 'carteira', null, 'sem_permissao');
  end if;

  perfil := identidade.perfil_leitura_carteira(sessao, req);
  if perfil is null or perfil not in ('administrador', 'profissional') then
    return identidade.negar_leitura_carteira(req, acao, 'carteira', null,
      case when perfil is null then 'nao_autenticado' else 'sem_permissao' end);
  end if;

  resultado := identidade.casos_enriquecidos(ator, perfil, ids, detalhar, eventos_futuros);
  if resultado ? 'erro' then
    return identidade.negar_leitura_carteira(req, acao, 'carteira', null, resultado->>'erro');
  end if;
  pagina := resultado->'dados';
  if jsonb_typeof(pagina) is distinct from 'array' then pagina := null; end if;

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
select set_config('role', current_setting('ffcmapp.tela_lista_migrador'), true);

grant select (id) on public.usuario to ffcmapp_tela_lista_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_tela_lista_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, resultado, request_id) on auditoria.evento to ffcmapp_tela_lista_owner;
create policy tela_lista_usuario on public.usuario for select to ffcmapp_tela_lista_owner
  using (id = (select auth_privado.uid()));
create policy tela_lista_config on identidade.configuracao_sistema for select to ffcmapp_tela_lista_owner
  using (chave = 'ffcm.telas.lista.perfis');
create policy tela_lista_auditoria on auditoria.evento for insert to ffcmapp_tela_lista_owner with check (
  ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'carteira'
  and acao in ('api.tela_lista', 'api.enriquecer_lista_casos'));

set local role ffcmapp_tela_lista_owner;
create function api.tela_lista(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set plan_cache_mode = force_generic_plan as $$
-- Lista de casos em um pedido (bff-lista). Uma transação: atestado da tela, perfil pela porta sem
-- trava (D2), interruptor, e as leituras de sempre, cada uma num subbloco com estado próprio:
-- página (`api.listar_pacientes`, com o transporte assinado pela Edge), enriquecimento
-- (`identidade.casos_enriquecidos`, o miolo único da rota rica), etapas (`api.etapas_caso` lote),
-- resumo (`api.consultar_resumo_carteira`) e distribuição (`api.etapas_caso` distribuicao, só a
-- Administradora). Cada RPC chamada mantém a própria autorização e auditoria.
declare
  ator uuid := auth_privado.uid();
  e jsonb := p_comando->'entrada';
  a jsonb := e->'atestado';
  emitido timestamptz;
  expira timestamptz;
  perfil text;
  perfis jsonb;
  pagina_r jsonb;
  ids uuid[];
  enriquecimento jsonb;
  etapas_r jsonb;
  resumo_r jsonb;
  distribuicao_r jsonb;
  b_pagina jsonb;
  b_enriquecimento jsonb := '{"estado":"indisponivel"}';
  b_etapas jsonb := '{"estado":"indisponivel"}';
  b_resumo jsonb;
  b_distribuicao jsonb := '{"estado":"sem_permissao"}';
  recusa text;
begin
  if ator is null or p_sessao_id is null or p_request_id is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  begin
    emitido := (a->>'emitido_em')::timestamptz;
    expira := (a->>'expira_em')::timestamptz;
  exception when others then
    recusa := 'sem_permissao';
  end;
  if recusa is null and (pg_column_size(p_comando) > 16384
    or jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(a) is distinct from 'object'
    or e - array['limite','filtros','request_id','atestado'] <> '{}'::jsonb
    or e->>'request_id' is distinct from p_request_id::text
    or a->>'operacao' is distinct from 'api.tela_lista'
    or a->>'usuario_id' is distinct from ator::text
    or a->>'session_id' is distinct from p_sessao_id::text
    or a->>'request_id' is distinct from p_request_id::text
    or emitido is null or expira is null or emitido > clock_timestamp() or expira <= clock_timestamp()
    or expira <= emitido or expira - emitido > interval '30 seconds'
    or identidade.verificar_assinatura_atestado(p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
      e - 'atestado', a - 'mac', a->>'mac') is distinct from true
    -- A página vem no transporte próprio da carteira; ele tem de pedir o mesmo recorte da tela.
    or p_comando#>'{carteira,entrada,request_id}' is distinct from to_jsonb(p_request_id::text)
    or p_comando#>'{carteira,entrada,limite}' is distinct from e->'limite'
    or coalesce(p_comando#>'{carteira,entrada,filtros}', '{}'::jsonb) is distinct from coalesce(e->'filtros', '{}'::jsonb)
    or p_comando#>'{carteira,entrada}' ? 'cursor') then
    recusa := 'sem_permissao';
  end if;
  if recusa is null then
    perfil := identidade.perfil_leitura_carteira(p_sessao_id, p_request_id);
    if perfil is null then recusa := 'nao_autenticado';
    elsif perfil not in ('administrador', 'profissional') then recusa := 'sem_permissao';
    end if;
  end if;
  if recusa is not null then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    select gen_random_uuid(), ator, 'api.tela_lista', 'carteira', 'negado', p_request_id
    where exists (select 1 from public.usuario u where u.id = ator);
    return jsonb_build_object('erro', jsonb_build_object('codigo', recusa));
  end if;

  select c.valor into perfis from identidade.configuracao_sistema c where c.chave = 'ffcm.telas.lista.perfis';
  if jsonb_typeof(perfis) is distinct from 'array' or not perfis ? perfil then
    return '{"erro":{"codigo":"indisponivel"}}';
  end if;

  -- Página. Sem ela, a tela não tem o que mostrar: a recusa da página é a recusa do pedido.
  begin
    pagina_r := api.listar_pacientes(p_comando->'carteira');
  exception when others then
    pagina_r := null;
  end;
  if pagina_r is null or pagina_r->>'ok' is distinct from 'true' then
    if pagina_r#>>'{erro,codigo}' in ('sem_permissao', 'nao_autenticado', 'entrada_invalida') then
      return jsonb_build_object('erro', jsonb_build_object('codigo', pagina_r#>>'{erro,codigo}'));
    end if;
    b_pagina := '{"estado":"erro"}';
  else
    b_pagina := jsonb_build_object('estado', 'ok', 'dados', pagina_r->'dados');
    select coalesce(array_agg((i->>'paciente_id')::uuid order by n), '{}') into ids
      from jsonb_array_elements(pagina_r#>'{dados,itens}') with ordinality x(i, n);
  end if;

  if cardinality(ids) > 0 then
    -- Enriquecimento com a mesma decisão auditada da rota separada (`api.enriquecer_lista_casos`):
    -- recusa do miolo, teto de 400 objetivos/tarefas ou quantidade diferente da pedida gravam
    -- `negado`; só a resposta completa grava `permitido`.
    begin
      enriquecimento := identidade.casos_enriquecidos(ator, perfil, ids, true, null);
      b_enriquecimento := case
        when enriquecimento ? 'erro' then jsonb_build_object('estado', enriquecimento->>'erro')
        when jsonb_typeof(enriquecimento->'dados') is distinct from 'array' then '{"estado":"erro"}'
        when jsonb_array_length(enriquecimento->'dados') <> cardinality(ids) then '{"estado":"sem_permissao"}'
        else jsonb_build_object('estado', 'ok', 'dados', enriquecimento->'dados') end;
    exception when others then
      b_enriquecimento := '{"estado":"erro"}';
    end;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (gen_random_uuid(), ator, 'api.enriquecer_lista_casos', 'carteira',
      case when b_enriquecimento->>'estado' = 'ok' then 'permitido' else 'negado' end, p_request_id);
    if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
    -- Etapas só quando algum caso veio com código (leitura clínica), como na rota rica: a sessão
    -- técnica passa pela carteira, mas sem código não recebe etapa por caso.
    if b_enriquecimento->>'estado' = 'ok' and exists (
      select 1 from jsonb_array_elements(b_enriquecimento->'dados') d where d->>'codigo' is not null) then
      begin
        etapas_r := api.etapas_caso(p_sessao_id, p_request_id, 'lote', jsonb_build_object('paciente_ids', to_jsonb(ids)));
        b_etapas := case
          when etapas_r#>>'{erro,codigo}' = 'nao_encontrado' then '{"estado":"indisponivel"}'
          when etapas_r#>>'{erro,codigo}' = 'nao_autenticado' then '{"estado":"nao_autenticado"}'
          when etapas_r#>>'{erro,codigo}' = 'sem_permissao' then '{"estado":"sem_permissao"}'
          when etapas_r ? 'erro' then '{"estado":"erro"}'
          else jsonb_build_object('estado', 'ok', 'dados', etapas_r) end;
      exception when others then
        b_etapas := '{"estado":"erro"}';
      end;
    end if;
  end if;

  begin
    resumo_r := api.consultar_resumo_carteira(p_sessao_id, p_request_id);
    b_resumo := case
      when resumo_r ? 'erro' or resumo_r->>'ok' = 'false' then
        jsonb_build_object('estado', case coalesce(resumo_r#>>'{erro,codigo}', '')
          when 'sem_permissao' then 'sem_permissao' when 'nao_autenticado' then 'nao_autenticado' else 'erro' end)
      else jsonb_build_object('estado', 'ok', 'dados', resumo_r) end;
  exception when others then
    b_resumo := '{"estado":"erro"}';
  end;

  if perfil = 'administrador' then
    begin
      distribuicao_r := api.etapas_caso(p_sessao_id, p_request_id, 'distribuicao', '{}'::jsonb);
      b_distribuicao := case
        when distribuicao_r#>>'{erro,codigo}' = 'nao_encontrado' then '{"estado":"indisponivel"}'
        when distribuicao_r#>>'{erro,codigo}' = 'nao_autenticado' then '{"estado":"nao_autenticado"}'
        when distribuicao_r#>>'{erro,codigo}' = 'sem_permissao' then '{"estado":"sem_permissao"}'
        when distribuicao_r ? 'erro' then '{"estado":"erro"}'
        else jsonb_build_object('estado', 'ok', 'dados', distribuicao_r) end;
    exception when others then
      b_distribuicao := '{"estado":"erro"}';
    end;
  end if;

  -- Uma leitura que perdeu a sessão no meio recusa o pedido inteiro com 401, como a rota dela.
  if 'nao_autenticado' in (b_etapas->>'estado', b_resumo->>'estado', b_distribuicao->>'estado') then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if expira <= clock_timestamp() or not exists (select 1 from auth_privado.sessoes() s
    where s.id = p_sessao_id and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  return jsonb_build_object('versao', 1, 'perfil', perfil, 'request_id', p_request_id,
    'pagina', b_pagina, 'enriquecimento', b_enriquecimento, 'etapas', b_etapas,
    'resumo', b_resumo, 'distribuicao_etapas', b_distribuicao);
end $$;

revoke all on function api.tela_lista(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.tela_lista(uuid, uuid, jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.tela_lista_migrador'), true);
revoke create on schema api from ffcmapp_tela_lista_owner;
revoke ffcmapp_tela_lista_owner from current_user;

do $$
declare papel text;
begin
  if current_setting('ffcmapp.tela_lista_create_identidade') = 'false' then
    revoke create on schema identidade from ffcmapp_carteira_owner;
  end if;
  if current_setting('ffcmapp.tela_lista_create_api') = 'false' then
    revoke create on schema api from ffcmapp_carteira_owner;
  end if;
  foreach papel in array current_setting('ffcmapp.tela_lista_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
