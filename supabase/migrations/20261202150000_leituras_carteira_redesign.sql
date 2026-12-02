-- VIS-034 e SC-VIS-026-C. O dono da Carteira reutiliza suas policies de paciente,
-- situação e vínculo. A única leitura adicional é de metadados de encaminhamento.
-- Para reverter após commit, remova as duas RPCs e os helpers em identidade
-- em uma transação. Remova as três policies abaixo e revogue os SELECTs de
-- colunas. Como dono da função de sessão, revogue o novo EXECUTE de
-- api.consultar_sessao_nativa(uuid) concedido ao dono da Carteira.
-- Preserve os eventos de auditoria já gravados.
begin;
set local lock_timeout = '5s';

grant select (id, paciente_id) on cadastro.encaminhamento to ffcmapp_carteira_owner;
grant select (encaminhamento_id, versao, etapa) on cadastro.encaminhamento_versao to ffcmapp_carteira_owner;
create policy carteira_encaminhamento on cadastro.encaminhamento
  for select to ffcmapp_carteira_owner using (
    (select identidade.contexto_acesso_vigente(false)->>'perfil') in ('administrador','profissional')
    and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
  );
create policy carteira_encaminhamento_versao on cadastro.encaminhamento_versao
  for select to ffcmapp_carteira_owner using (
    exists (select 1 from cadastro.encaminhamento e where e.id = encaminhamento_id)
  );
create policy leituras_carteira_auth_nao_admitido on auditoria.evento
  for insert to ffcmapp_carteira_owner with check (
    ator_usuario_id is null and operador_restrito is null
    and ator_auth_id = (select auth_privado.uid()) and resultado = 'negado'
    and (
      (acao = 'api.consultar_resumo_carteira' and tipo_objeto = 'carteira' and objeto_id is null)
      or (acao = 'api.confirmar_vinculo_paciente' and tipo_objeto = 'paciente')
    )
    and not exists (select 1 from public.usuario u where u.id = (select auth_privado.uid()))
  );

-- Roles já acessíveis por SET e privilégios de schema existentes são preservados.
select set_config('ffcmapp.leituras_carteira_migrador', current_user, true);
select set_config('ffcmapp.leituras_carteira_create_api',
  has_schema_privilege('ffcmapp_carteira_owner', 'api', 'CREATE')::text, true);
select set_config('ffcmapp.leituras_carteira_create_identidade',
  has_schema_privilege('ffcmapp_carteira_owner', 'identidade', 'CREATE')::text, true);
do $$
declare
  papel text;
  migrador oid := current_user::regrole;
  concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_carteira_owner'] loop
    if pg_has_role(current_user, papel, 'SET') then continue; end if;
    if exists (select 1 from pg_auth_members m
      where m.roleid = papel::regrole and m.member = migrador and m.grantor = migrador) then
      raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I',
      papel, current_user, current_user);
    concedidos := array_append(concedidos, papel);
  end loop;
  perform set_config('ffcmapp.leituras_carteira_owners_temporarios', concedidos::text, true);
  if current_setting('ffcmapp.leituras_carteira_create_api') = 'false' then
    grant create on schema api to ffcmapp_carteira_owner;
  end if;
  if current_setting('ffcmapp.leituras_carteira_create_identidade') = 'false' then
    grant create on schema identidade to ffcmapp_carteira_owner;
  end if;
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_carteira_owner;
select set_config('role', current_setting('ffcmapp.leituras_carteira_migrador'), true);

set local role ffcmapp_carteira_owner;

create function identidade.perfil_leitura_carteira(p_sessao_id uuid, p_request_id uuid)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  contexto jsonb;
begin
  -- A sessão indicada na requisição deve ser a mesma da credencial apresentada.
  if p_sessao_id is null or p_request_id is null
     or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return null;
  end if;
  contexto := api.consultar_sessao_nativa(p_request_id);
  if contexto->>'session_id' is distinct from p_sessao_id::text
     or contexto#>>'{usuario,id}' is distinct from auth_privado.uid()::text
     or contexto#>>'{usuario,ativo}' is distinct from 'true' then
    return null;
  end if;
  return contexto#>>'{usuario,perfil}';
end;
$$;
revoke all on function identidade.perfil_leitura_carteira(uuid, uuid)
  from public, anon, authenticated, service_role;

-- Retornar a recusa mantém o evento na mesma transação do RPC. O handler
-- traduz o código para HTTP sem publicar metadados internos da auditoria.
create function identidade.negar_leitura_carteira(
  p_request_id uuid, p_acao text, p_tipo_objeto text, p_objeto_id uuid, p_codigo text
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  ator uuid := auth_privado.uid();
begin
  if ator is not null and p_request_id is not null then
    if exists (select 1 from public.usuario u where u.id = ator) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, p_acao, p_tipo_objeto, p_objeto_id, 'negado', p_request_id);
    else
      insert into auditoria.evento(id, ator_auth_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, p_acao, p_tipo_objeto, p_objeto_id, 'negado', p_request_id);
    end if;
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return jsonb_build_object('erro', jsonb_build_object('codigo', p_codigo));
end;
$$;
revoke all on function identidade.negar_leitura_carteira(uuid, text, text, uuid, text)
  from public, anon, authenticated, service_role;

create function api.consultar_resumo_carteira(p_sessao_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  perfil text := identidade.perfil_leitura_carteira(p_sessao_id, p_request_id);
  admin boolean := perfil = 'administrador';
  retornos_disponiveis boolean;
  fuso constant text := 'America/Sao_Paulo';
  inicio date := date_trunc('week', statement_timestamp() at time zone fuso)::date;
  fim date := inicio + 7;
  resposta jsonb;
begin
  if perfil is null or perfil not in ('administrador','profissional') then
    return identidade.negar_leitura_carteira(p_request_id, 'api.consultar_resumo_carteira', 'carteira', null,
      case when perfil is null then 'nao_autenticado' else 'sem_permissao' end);
  end if;
  -- A sessão técnica pode ler a Carteira. Encaminhamentos requerem o contexto
  -- vigente Google Workspace ou interno gerenciado, como na leitura da seção.
  retornos_disponiveis := (identidade.contexto_acesso_vigente(false)->>'perfil' = perfil) is true;

  -- O recorte profissional trava apenas suas linhas vigentes, como na lista.
  with vinculos as materialized (
    select x.paciente_id
    from cadastro.acesso_paciente x
    where not admin and x.usuario_id = ator and x.revogada_em is null
    order by x.paciente_id
    for share of x
  ), casos as materialized (
    select p.id, p.criado_em
    from cadastro.paciente p
    where admin or exists (select 1 from vinculos x where x.paciente_id = p.id)
  ), situacoes as (
    select coalesce(v.situacao, 'a_completar') as situacao, count(*) as quantidade
    from casos c
    left join lateral (
      select a.situacao from cadastro.acompanhamento_caso a
      where a.paciente_id = c.id order by a.versao desc limit 1
    ) v on true
    where admin
    group by 1
  ), totais as (
    select
      count(*) as total_casos,
      count(*) filter (where c.criado_em >= (inicio::timestamp at time zone fuso)
                         and c.criado_em < (fim::timestamp at time zone fuso)) as cadastros_na_semana,
      count(*) filter (where exists (
        select 1 from jsonb_array_elements(cadastro.sinal_operacional_caso(c.id)->'pendencias') p
        where p->>'estado' <> 'resolvida'
      )) as casos_com_pendencia_aberta,
      count(*) filter (where case when retornos_disponiveis then exists (
        select 1 from cadastro.encaminhamento e
        join lateral (
          select v.etapa from cadastro.encaminhamento_versao v
          where v.encaminhamento_id = e.id order by v.versao desc limit 1
        ) vigente on vigente.etapa = 'retorno_pendente'
        where e.paciente_id = c.id
      ) else false end) as casos_aguardando_retorno
    from casos c
  )
  select jsonb_build_object(
    'escopo', 'carteira_autorizada',
    'total_casos', t.total_casos,
    'cadastros_na_semana', t.cadastros_na_semana,
    'semana', jsonb_build_object('inicio', to_char(inicio, 'YYYY-MM-DD'),
      'fim_exclusivo', to_char(fim, 'YYYY-MM-DD'), 'fuso', fuso),
    'casos_com_pendencia_aberta', t.casos_com_pendencia_aberta,
    'casos_aguardando_retorno', case when retornos_disponiveis then t.casos_aguardando_retorno end,
    'casos_ativos', case when admin then coalesce((select s.quantidade from situacoes s where s.situacao = 'ativo'), 0) end,
    'distribuicao_por_situacao', case when admin then coalesce((
      select jsonb_agg(jsonb_build_object('situacao', s.situacao, 'quantidade', s.quantidade) order by s.situacao)
      from situacoes s
    ), '[]'::jsonb) end
  ) into resposta
  from totais t;

  if not exists (select 1 from auth_privado.sessoes() s
    where s.id = p_sessao_id and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    return identidade.negar_leitura_carteira(p_request_id, 'api.consultar_resumo_carteira', 'carteira', null, 'nao_autenticado');
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
  values (gen_random_uuid(), ator, 'api.consultar_resumo_carteira', 'carteira', 'permitido', p_request_id);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  return resposta;
end;
$$;

create function api.confirmar_vinculo_paciente(p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  perfil text := identidade.perfil_leitura_carteira(p_sessao_id, p_request_id);
  permitido boolean;
begin
  if perfil is null or perfil not in ('administrador','profissional') then
    return identidade.negar_leitura_carteira(p_request_id, 'api.confirmar_vinculo_paciente', 'paciente', p_paciente_id,
      case when perfil is null then 'nao_autenticado' else 'sem_permissao' end);
  end if;

  -- O lock do vínculo serializa a prova com a revogação. A consulta de paciente
  -- ainda passa pela policy da Carteira e seleciona somente a existência da linha.
  if perfil = 'profissional' then
    perform 1 from cadastro.acesso_paciente x
    where x.paciente_id = p_paciente_id and x.usuario_id = ator and x.revogada_em is null
    for share;
    permitido := found;
  else
    permitido := true;
  end if;
  permitido := permitido and exists (select 1 from cadastro.paciente p where p.id = p_paciente_id);

  if not exists (select 1 from auth_privado.sessoes() s
    where s.id = p_sessao_id and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    return identidade.negar_leitura_carteira(p_request_id, 'api.confirmar_vinculo_paciente', 'paciente', p_paciente_id, 'nao_autenticado');
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  values (gen_random_uuid(), ator, 'api.confirmar_vinculo_paciente', 'paciente', p_paciente_id,
    case when permitido then 'permitido' else 'negado' end, p_request_id);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  if not permitido then return null; end if;
  return jsonb_build_object('paciente_id', p_paciente_id);
end;
$$;

revoke all on function api.consultar_resumo_carteira(uuid, uuid),
  api.confirmar_vinculo_paciente(uuid, uuid, uuid) from public, anon, authenticated, service_role;
-- PostgREST autenticado pode executar diretamente, como na Carteira. As RPCs
-- vinculam o SID ao JWT e aplicam sessão, perfil, RLS e auditoria no banco.
grant execute on function api.consultar_resumo_carteira(uuid, uuid),
  api.confirmar_vinculo_paciente(uuid, uuid, uuid) to authenticated;

select set_config('role', current_setting('ffcmapp.leituras_carteira_migrador'), true);
do $$
declare
  papel text;
begin
  if current_setting('ffcmapp.leituras_carteira_create_api') = 'false' then
    revoke create on schema api from ffcmapp_carteira_owner;
  end if;
  if current_setting('ffcmapp.leituras_carteira_create_identidade') = 'false' then
    revoke create on schema identidade from ffcmapp_carteira_owner;
  end if;
  foreach papel in array current_setting('ffcmapp.leituras_carteira_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;

commit;
