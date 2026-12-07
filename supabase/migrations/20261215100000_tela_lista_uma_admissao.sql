-- Tela da Lista com uma admissão por pedido (tela-lista-uma-admissao; coordenação 07/12/2026).
--
-- Medição em produção (07/12): a RPC da tela é ~87% do pedido. Além da admissão própria, ela
-- conferia a sessão de novo dentro de `api.etapas_caso` (lote e distribuição) e de
-- `api.consultar_resumo_carteira`, cada conferência com o seu evento de sessão.
-- 1. `identidade.resumo_carteira_dados`: miolo único do resumo, usado pela RPC do resumo (depois da
--    admissão dela, que audita) e pela tela (que pede ao miolo o evento de negócio).
-- 2. `identidade.etapas_leitura_carteira`: miolo único de Etapas `lote` e `distribuicao`, usado
--    por `api.etapas_caso` e pela tela, com o mesmo evento e o mesmo recorte de auditoria.
-- 3. `api.tela_lista` admite uma vez e chama os miolos; o interruptor de Etapas passa a ser
--    conferido na própria tela. Página e enriquecimento seguem como estavam.
-- Os miolos conferem `p_ator = uid` e o perfil; não conferem sessão (quem chama admite).
-- Reversão: recriar `api.tela_lista`, `api.etapas_caso` e `api.consultar_resumo_carteira` pelas
-- definições de 20261214800000, 20261214350000 e 20261202170000 (+ plano genérico de 20261214600000).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.uma_admissao_migrador', current_user, true);
do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_carteira_owner', 'ffcmapp_etapas_owner', 'ffcmapp_tela_lista_owner'] loop
    if pg_has_role(current_user, papel, 'SET') then continue; end if;
    if exists (select 1 from pg_auth_members m where m.roleid = papel::regrole
        and m.member = current_user::regrole and m.grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
    concedidos := array_append(concedidos, papel);
  end loop;
  perform set_config('ffcmapp.uma_admissao_owners_temporarios', concedidos::text, true);
  perform set_config('ffcmapp.uma_admissao_create_carteira', has_schema_privilege('ffcmapp_carteira_owner', 'identidade', 'CREATE')::text, true);
  perform set_config('ffcmapp.uma_admissao_create_carteira_api', has_schema_privilege('ffcmapp_carteira_owner', 'api', 'CREATE')::text, true);
  perform set_config('ffcmapp.uma_admissao_create_etapas', has_schema_privilege('ffcmapp_etapas_owner', 'identidade', 'CREATE')::text, true);
  perform set_config('ffcmapp.uma_admissao_create_etapas_api', has_schema_privilege('ffcmapp_etapas_owner', 'api', 'CREATE')::text, true);
  perform set_config('ffcmapp.uma_admissao_create_tela', has_schema_privilege('ffcmapp_tela_lista_owner', 'api', 'CREATE')::text, true);
  if not has_schema_privilege('ffcmapp_carteira_owner', 'identidade', 'CREATE') then grant create on schema identidade to ffcmapp_carteira_owner; end if;
  if not has_schema_privilege('ffcmapp_carteira_owner', 'api', 'CREATE') then grant create on schema api to ffcmapp_carteira_owner; end if;
  if not has_schema_privilege('ffcmapp_etapas_owner', 'identidade', 'CREATE') then grant create on schema identidade to ffcmapp_etapas_owner; end if;
  if not has_schema_privilege('ffcmapp_etapas_owner', 'api', 'CREATE') then grant create on schema api to ffcmapp_etapas_owner; end if;
  if not has_schema_privilege('ffcmapp_tela_lista_owner', 'api', 'CREATE') then grant create on schema api to ffcmapp_tela_lista_owner; end if;
end $$;

set local role ffcmapp_carteira_owner;
create function identidade.resumo_carteira_dados(p_ator uuid, p_perfil text, p_request_auditoria uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set plan_cache_mode = force_generic_plan set lock_timeout = '5s' as $$
-- Miolo único do resumo da Carteira (tela-lista-uma-admissao): `api.consultar_resumo_carteira`
-- (depois da própria admissão, sem auditar aqui) e `api.tela_lista` (que passa o pedido para o
-- evento de negócio ser gravado aqui, como a rota grava). Não confere sessão: quem chama admite.
declare
  admin boolean := p_perfil = 'administrador';
  retornos_disponiveis boolean;
  fuso constant text := 'America/Sao_Paulo';
  inicio date := date_trunc('week', statement_timestamp() at time zone fuso)::date;
  fim date := inicio + 7;
  resposta jsonb;
begin
  if p_ator is null or p_ator is distinct from auth_privado.uid()
    or p_perfil is null or p_perfil not in ('administrador', 'profissional') then
    raise insufficient_privilege;
  end if;
  -- A sessão técnica pode ler a Carteira. Encaminhamentos requerem o contexto vigente Google
  -- Workspace ou interno gerenciado, como na leitura da seção.
  retornos_disponiveis := (( select identidade.contexto_acesso_vigente(false))->>'perfil' = p_perfil) is true;
  with vinculos as materialized (
    select x.paciente_id
    from cadastro.acesso_paciente x
    where not admin and x.usuario_id = p_ator and x.revogada_em is null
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
  if p_request_auditoria is not null then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (gen_random_uuid(), p_ator, 'api.consultar_resumo_carteira', 'carteira', 'permitido', p_request_auditoria);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return resposta;
end $$;
revoke all on function identidade.resumo_carteira_dados(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function identidade.resumo_carteira_dados(uuid, text, uuid) to ffcmapp_tela_lista_owner;
create or replace function api.consultar_resumo_carteira(p_sessao_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set plan_cache_mode = force_generic_plan as $$
declare
  ator uuid := auth_privado.uid();
  perfil text := identidade.perfil_leitura_carteira(p_sessao_id, p_request_id);
  resposta jsonb;
begin
  if perfil is null or perfil not in ('administrador','profissional') then
    return identidade.negar_leitura_carteira(p_request_id, 'api.consultar_resumo_carteira', 'carteira', null,
      case when perfil is null then 'nao_autenticado' else 'sem_permissao' end);
  end if;
  resposta := identidade.resumo_carteira_dados(ator, perfil, null);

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
revoke execute on function api.consultar_resumo_carteira(uuid, uuid) from ffcmapp_tela_lista_owner;
select set_config('role', current_setting('ffcmapp.uma_admissao_migrador'), true);

set local role ffcmapp_etapas_owner;
create function identidade.etapas_leitura_carteira(
  p_ator uuid, p_perfil text, p_operacao text, p_ids uuid[], p_request_auditoria uuid
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set plan_cache_mode = force_generic_plan set lock_timeout = '5s' as $$
-- Miolo único das leituras de Etapas da carteira (`lote` e `distribuicao`), usado por
-- `api.etapas_caso` (depois da própria admissão, que audita) e por `api.tela_lista` (que passa o
-- pedido para o evento e o recorte serem gravados aqui, como a rota grava). Não confere sessão
-- nem o interruptor de Etapas: quem chama admite e decide. Devolve {resposta, quantidade, hash}.
declare
  etapas constant text[] := array['diagnostico','planejamento','implementacao','coordenacao','monitoramento'];
  resposta jsonb;
  quantidade_lida bigint;
  hash_ids_lidos bytea;
  audit_id uuid := gen_random_uuid();
begin
  if p_ator is null or p_ator is distinct from auth_privado.uid()
    or p_perfil is null or p_perfil not in ('administrador', 'profissional')
    or p_operacao not in ('lote', 'distribuicao')
    or (p_operacao = 'distribuicao' and p_perfil <> 'administrador')
    or (p_operacao = 'lote' and (p_ids is null or cardinality(p_ids) not between 1 and 100
      or cardinality(p_ids) <> (select count(distinct id) from unnest(p_ids) as t(id)))) then
    raise insufficient_privilege;
  end if;
  if p_operacao = 'lote' then
        with vinculos as materialized (
          select a.paciente_id from cadastro.acesso_paciente a where p_perfil <> 'administrador'
            and a.usuario_id = p_ator and a.paciente_id = any(p_ids) and a.revogada_em is null
          order by a.paciente_id for share
        )
        select jsonb_build_object('itens', coalesce(jsonb_agg(
          jsonb_build_object('paciente_id', p.id, 'etapa', t.etapa) order by p.id
        ), '[]'::jsonb)),
          count(*), sha256(convert_to(coalesce(string_agg(p.id::text, ',' order by p.id), ''), 'UTF8'))
        into resposta, quantidade_lida, hash_ids_lidos
        from unnest(p_ids) solicitado(id) join cadastro.paciente p on p.id = solicitado.id
        left join lateral (
          select e.etapa from cadastro.etapa_caso_transicao e where e.paciente_id = p.id
          order by e.versao desc limit 1
        ) t on true
        where p_perfil = 'administrador' or exists (select 1 from vinculos v where v.paciente_id = p.id);
  else
        with casos as materialized (
          select p.id, t.etapa
          from cadastro.paciente p left join lateral (
            select e.etapa from cadastro.etapa_caso_transicao e where e.paciente_id = p.id
            order by e.versao desc limit 1
          ) t on true
        ), contagens as (
          select etapa, count(*) as quantidade from casos group by etapa
        ), recorte as (
          select count(*) as quantidade,
            sha256(convert_to(coalesce(string_agg(id::text, ',' order by id), ''), 'UTF8')) as hash_ids
          from casos
        )
        select jsonb_build_object(
          'total', r.quantidade,
          'sem_etapa', (select coalesce(sum(quantidade), 0) from contagens where etapa is null),
          'etapas', jsonb_agg(jsonb_build_object('etapa', grupo.etapa, 'quantidade', coalesce(c.quantidade, 0))
                            order by grupo.ordem)
        ), r.quantidade, r.hash_ids into resposta, quantidade_lida, hash_ids_lidos
        from unnest(etapas) with ordinality as grupo(etapa, ordem)
        left join contagens c on c.etapa = grupo.etapa
        cross join recorte r
        group by r.quantidade, r.hash_ids;
  end if;
  if p_request_auditoria is not null then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (audit_id, p_ator, 'api.etapas.' || p_operacao, 'carteira', 'permitido', p_request_auditoria);
    if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
    insert into auditoria.etapas_recorte_leitura(evento_id, quantidade, hash_ids)
    values (audit_id, quantidade_lida, hash_ids_lidos);
    if not found then raise exception 'RECORTE_AUDITORIA_NAO_INSERIDO'; end if;
  end if;
  return jsonb_build_object('resposta', resposta, 'quantidade', quantidade_lida, 'hash', encode(hash_ids_lidos, 'hex'));
end $$;
revoke all on function identidade.etapas_leitura_carteira(uuid, text, text, uuid[], uuid) from public, anon, authenticated, service_role;
grant execute on function identidade.etapas_leitura_carteira(uuid, text, text, uuid[], uuid) to ffcmapp_tela_lista_owner;
create or replace function api.etapas_caso(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_entrada jsonb)
-- O prazo local à função vale também fora da transação da migration e é restaurado na saída.
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  etapas constant text[] := array['diagnostico','planejamento','implementacao','coordenacao','monitoramento'];
  ator uuid := auth_privado.uid();
  contexto jsonb;
  perfil text;
  acao text := 'api.etapas.' || p_operacao;
  paciente uuid;
  pacientes uuid[];
  cursor_versao integer;
  atual_etapa text;
  atual_versao integer;
  pode_alterar boolean;
  resposta jsonb;
  recusa text;
  audit_id uuid := gen_random_uuid();
  quantidade_lida bigint;
  hash_ids_lidos bytea;
  entrada jsonb := p_entrada;
  atestado jsonb;
  expira timestamptz;
  emitido timestamptz;
  versao_esperada integer;
  anterior cadastro.etapa_caso_transicao;
  registro uuid;
  etapa_nova text;
  chave text;
  digest text;
begin
  if not exists (select 1 from identidade.configuracao_sistema c
      where c.chave = 'ffcm.etapas_caso.ativo' and c.valor = 'true'::jsonb for share) then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if ator is null or p_sessao_id is null or p_request_id is null
     or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if p_operacao is null or p_operacao not in ('consultar','historico','registrar','lote','distribuicao','andamento')
     or jsonb_typeof(p_entrada) is distinct from 'object' or pg_column_size(p_entrada) > 16384 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;

  -- Leituras conferem a sessão pela porta revisada sem trava (consulta-sessao-por-pedido, D2):
  -- sem FOR UPDATE na concessão, as leituras paralelas da mesma pessoa deixam de se enfileirar.
  -- A escrita (registrar) mantém a porta com trava até o commit (D3).
  if p_operacao = 'registrar' then
    contexto := api.consultar_sessao_nativa(p_request_id);
    if contexto is null then
      contexto := api.consultar_sessao_familiar_nativa(p_request_id);
    end if;
  else
    contexto := api.consultar_sessao_pedido_nativa(p_request_id, 'GET /api/etapas/' || p_operacao, true);
  end if;
  if contexto->>'session_id' is distinct from p_sessao_id::text
     or contexto#>>'{usuario,id}' is distinct from ator::text
     or contexto#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  perfil := contexto#>>'{usuario,perfil}';
  if perfil is null or perfil not in ('administrador','profissional','familia') then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if (p_operacao = 'distribuicao' and perfil is distinct from 'administrador')
     or (p_operacao <> 'consultar' and perfil not in ('administrador','profissional')) then
    recusa := 'sem_permissao';
  end if;

  if recusa is null then
    begin
      if p_operacao = 'registrar' then
        entrada := p_entrada->'entrada';
        atestado := entrada->'atestado';
        expira := (atestado->>'expira_em')::timestamptz;
        emitido := (atestado->>'emitido_em')::timestamptz;
        registro := (entrada->>'transicao_id')::uuid;
        etapa_nova := entrada->>'etapa';
        versao_esperada := (entrada->>'versao_esperada')::integer;
        chave := entrada->>'chave_idempotencia';
        digest := entrada->>'digest_idempotencia';
        if registro is null or etapa_nova is null or not etapa_nova = any(etapas)
          or versao_esperada is null or versao_esperada not between 0 and 2147483646
          or coalesce(length(chave) between 16 and 200, false) is not true
          or coalesce(digest, '') !~ '^[A-Za-z0-9_-]{43}$' then
          return '{"erro":{"codigo":"entrada_invalida"}}';
        end if;
        if atestado->>'operacao' is distinct from acao
          or atestado->>'usuario_id' is distinct from ator::text
          or atestado->>'session_id' is distinct from p_sessao_id::text
          or atestado->>'request_id' is distinct from p_request_id::text
          or entrada->>'request_id' is distinct from p_request_id::text
          or emitido is null or expira is null or emitido > clock_timestamp()
          or expira <= clock_timestamp() or expira <= emitido or expira - emitido > interval '30 seconds'
          or identidade.verificar_assinatura_atestado(
            p_entrada->>'entrada_canonica', p_entrada->>'dados_canonicos',
            entrada - 'atestado', atestado - 'mac', atestado->>'mac'
          ) is distinct from true then
          recusa := 'sem_permissao';
        end if;
      elsif p_operacao = 'lote' then
        if jsonb_typeof(entrada->'paciente_ids') is distinct from 'array'
          or jsonb_array_length(entrada->'paciente_ids') not between 1 and 100 then
          return '{"erro":{"codigo":"entrada_invalida"}}';
        end if;
        pacientes := array(select distinct id::uuid from jsonb_array_elements_text(entrada->'paciente_ids') id);
        if array_position(pacientes, null) is not null then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;
      elsif p_operacao = 'historico' then
        cursor_versao := (entrada->>'antes_da_versao')::integer;
        if cursor_versao <= 0 then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;
      end if;
      if p_operacao not in ('lote','distribuicao') then
        paciente := (entrada->>'paciente_id')::uuid;
        if paciente is null then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range or
      invalid_datetime_format or datetime_field_overflow then
      return '{"erro":{"codigo":"entrada_invalida"}}';
    end;
  end if;

  if recusa is null and paciente is not null then
    -- A mesma trava da edição do responsável e da revogação do acesso. Adquira
    -- antes da trava de vínculo para manter a ordem da mutação existente.
    if p_operacao = 'registrar' then
      perform 1 from cadastro.paciente p where p.id = paciente for update;
    else
      perform 1 from cadastro.paciente p where p.id = paciente;
    end if;
    if not found then
      recusa := 'sem_permissao';
    elsif perfil <> 'administrador' then
      perform 1 from cadastro.acesso_paciente a
      where a.paciente_id = paciente and a.usuario_id = ator and a.revogada_em is null for share;
      if not found then recusa := 'sem_permissao'; end if;
    end if;
  end if;

  if recusa is null and p_operacao in ('consultar','registrar') then
    select t.etapa, t.versao into atual_etapa, atual_versao from cadastro.etapa_caso_transicao t
    where t.paciente_id = paciente order by t.versao desc limit 1;
    atual_versao := coalesce(atual_versao, 0);
    pode_alterar := perfil = 'administrador' or (perfil = 'profissional' and exists (
      select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator
    ));
  end if;

  if recusa is null then
    case p_operacao
      when 'consultar' then
        resposta := jsonb_build_object('etapa', atual_etapa);
        if perfil <> 'familia' then
          resposta := resposta || jsonb_build_object('versao', atual_versao, 'pode_alterar', pode_alterar,
            'motivos_atencao', identidade.resumir_sinal_carteira(cadastro.sinal_operacional_caso(paciente))->'motivos');
        end if;
      when 'lote', 'distribuicao' then
        -- Miolo único (`identidade.etapas_leitura_carteira`), compartilhado com a tela da Lista.
        resposta := identidade.etapas_leitura_carteira(ator, perfil, p_operacao,
          case when p_operacao = 'lote' then pacientes end, null);
        quantidade_lida := (resposta->>'quantidade')::bigint;
        hash_ids_lidos := decode(resposta->>'hash', 'hex');
        resposta := resposta->'resposta';
      when 'historico' then
        with pagina as (
          select id, versao, etapa, etapa_anterior, motivo_cifrado, ator_usuario_id, criada_em
          from cadastro.etapa_caso_transicao t where t.paciente_id = paciente
          and (cursor_versao is null or t.versao < cursor_versao)
          order by t.versao desc limit 21
        ), numerada as (
          select *, row_number() over(order by versao desc) as posicao from pagina
        )
        select jsonb_build_object(
          'itens', coalesce(jsonb_agg(to_jsonb(n) - 'posicao' order by versao desc)
            filter (where posicao <= 20), '[]'::jsonb),
          'proxima_versao', case when count(*) = 21 then max(versao) filter (where posicao = 20) end
        ) into resposta from numerada n;
      when 'andamento' then
        if not exists (select 1 from identidade.configuracao_sistema c
                       where c.chave = 'ffcm.plano.ativo' and c.valor = 'true'::jsonb) then
          recusa := 'nao_encontrado';
        else
          resposta := '{"permitido":true}';
        end if;
      when 'registrar' then
        if not pode_alterar then
          recusa := 'sem_permissao';
        else
          select * into anterior from cadastro.etapa_caso_transicao t
          where t.ator_usuario_id = ator and t.chave_idempotencia = chave;
          if found then
            if anterior.paciente_id <> paciente or anterior.digest_entrada <> digest then
              recusa := 'conflito_idempotencia';
            else
              resposta := jsonb_build_object('etapa', anterior.etapa, 'versao', anterior.versao);
            end if;
          elsif atual_versao <> versao_esperada or atual_etapa = etapa_nova then
            recusa := 'conflito_versao';
          end if;
        end if;
    end case;
  end if;

  if (expira is not null and expira <= clock_timestamp()) or not exists (
    select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
    and (s.not_after is null or s.not_after > clock_timestamp())
  ) then
    recusa := 'nao_autenticado';
  end if;

  -- Um evento permitido acompanha cada leitura/registro. Recusas não expõem no log
  -- IDs de casos sem vínculo. A FK torna obrigatório o evento da primeira escrita.
  begin
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (audit_id, ator, acao, case when paciente is null then 'carteira' else 'paciente' end,
      case when recusa is null then paciente end, case when recusa is null then 'permitido' else 'negado' end, p_request_id);
    if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
    if recusa is null and p_operacao in ('lote', 'distribuicao') then
      insert into auditoria.etapas_recorte_leitura(evento_id, quantidade, hash_ids)
      values (audit_id, quantidade_lida, hash_ids_lidos);
      if not found then raise exception 'RECORTE_AUDITORIA_NAO_INSERIDO'; end if;
    end if;
    if recusa is null and p_operacao = 'registrar' and resposta is null then
      insert into cadastro.etapa_caso_transicao
        (id, paciente_id, versao, etapa_anterior, etapa, motivo_cifrado, ator_usuario_id, chave_idempotencia, digest_entrada, auditoria_id)
      values (registro, paciente, atual_versao + 1, atual_etapa, etapa_nova, entrada->'motivo_cifrado',
        ator, chave, digest, audit_id);
      if not found then raise exception 'TRANSICAO_NAO_INSERIDA'; end if;
      resposta := jsonb_build_object('etapa', etapa_nova, 'versao', atual_versao + 1);
    end if;
  exception when unique_violation then
    -- O lock do caso serializa a mesma intenção. A constraint também cobre
    -- reuso concorrente da chave do mesmo ator em casos diferentes.
    if p_operacao <> 'registrar' or recusa is not null or resposta is not null then raise; end if;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
      values (audit_id, ator, acao, 'paciente', 'negado', p_request_id);
    if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
    recusa := 'conflito_idempotencia';
  end;

  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return resposta;
end;
$$;
revoke execute on function api.etapas_caso(uuid, uuid, text, jsonb) from ffcmapp_tela_lista_owner;
select set_config('role', current_setting('ffcmapp.uma_admissao_migrador'), true);

alter policy tela_lista_config on identidade.configuracao_sistema
  using (chave in ('ffcm.telas.lista.perfis', 'ffcm.etapas_caso.ativo'));

set local role ffcmapp_tela_lista_owner;
create or replace function api.tela_lista(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set plan_cache_mode = force_generic_plan as $$
-- Lista de casos em um pedido (bff-lista; uma admissão desde tela-lista-uma-admissao). Uma
-- transação: atestado da tela, perfil pela porta sem trava (D2) UMA vez, interruptores, e as
-- leituras pelos miolos únicos, cada uma num subbloco com estado próprio: página
-- (`api.listar_pacientes`, com o transporte assinado pela Edge), enriquecimento
-- (`identidade.casos_enriquecidos`), etapas e distribuição (`identidade.etapas_leitura_carteira`)
-- e resumo (`identidade.resumo_carteira_dados`). Os miolos gravam os mesmos eventos de negócio das
-- rotas separadas, no mesmo `request_id`.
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
  etapas_ativas boolean;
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
  -- Filtro da Administradora (responsável, situação) pedido por Profissional: recusa do pedido
  -- inteiro, com evento `negado`, antes de qualquer leitura (a carteira o recusaria com 22023).
  if perfil <> 'administrador' and (e->'filtros' ? 'responsavel' or e->'filtros' ? 'situacao') then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (gen_random_uuid(), ator, 'api.tela_lista', 'carteira', 'negado', p_request_id);
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  -- Interruptor de Etapas, como `api.etapas_caso` confere: desligado, sem etapa nem distribuição.
  etapas_ativas := exists (select 1 from identidade.configuracao_sistema c
    where c.chave = 'ffcm.etapas_caso.ativo' and c.valor = 'true'::jsonb);

  -- Página. Sem ela, a tela não tem o que mostrar: a recusa da página é a recusa do pedido.
  begin
    pagina_r := api.listar_pacientes(p_comando->'carteira');
  exception when sqlstate '22023' then
    pagina_r := '{"ok":false,"erro":{"codigo":"entrada_invalida"}}';
  when others then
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
        if etapas_ativas then
          etapas_r := identidade.etapas_leitura_carteira(ator, perfil, 'lote', ids, p_request_id);
          b_etapas := jsonb_build_object('estado', 'ok', 'dados', etapas_r->'resposta');
        end if;
      exception when others then
        b_etapas := '{"estado":"erro"}';
      end;
    end if;
  end if;

  begin
    resumo_r := identidade.resumo_carteira_dados(ator, perfil, p_request_id);
    b_resumo := jsonb_build_object('estado', 'ok', 'dados', resumo_r);
  exception when others then
    b_resumo := '{"estado":"erro"}';
  end;

  if perfil = 'administrador' then
    begin
      if etapas_ativas then
        distribuicao_r := identidade.etapas_leitura_carteira(ator, perfil, 'distribuicao', null, p_request_id);
        b_distribuicao := jsonb_build_object('estado', 'ok', 'dados', distribuicao_r->'resposta');
      else
        b_distribuicao := '{"estado":"indisponivel"}';
      end if;
    exception when others then
      b_distribuicao := '{"estado":"erro"}';
    end;
  end if;

  if expira <= clock_timestamp() or not exists (select 1 from auth_privado.sessoes() s
    where s.id = p_sessao_id and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  return jsonb_build_object('versao', 1, 'perfil', perfil, 'request_id', p_request_id,
    'pagina', b_pagina, 'enriquecimento', b_enriquecimento, 'etapas', b_etapas,
    'resumo', b_resumo, 'distribuicao_etapas', b_distribuicao);
end $$;
select set_config('role', current_setting('ffcmapp.uma_admissao_migrador'), true);

do $$
declare papel text;
begin
  if current_setting('ffcmapp.uma_admissao_create_carteira') = 'false' then revoke create on schema identidade from ffcmapp_carteira_owner; end if;
  if current_setting('ffcmapp.uma_admissao_create_carteira_api') = 'false' then revoke create on schema api from ffcmapp_carteira_owner; end if;
  if current_setting('ffcmapp.uma_admissao_create_etapas') = 'false' then revoke create on schema identidade from ffcmapp_etapas_owner; end if;
  if current_setting('ffcmapp.uma_admissao_create_etapas_api') = 'false' then revoke create on schema api from ffcmapp_etapas_owner; end if;
  if current_setting('ffcmapp.uma_admissao_create_tela') = 'false' then revoke create on schema api from ffcmapp_tela_lista_owner; end if;
  foreach papel in array current_setting('ffcmapp.uma_admissao_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
