-- Leituras da lista de casos sem trava de sessão (análise da lista, 06/12/2026).
--
-- Achado aberto de `consulta-sessao-por-pedido` (design, "Achados"): as RPCs de leitura da lista
-- conferiam a sessão pela porta antiga `api.consultar_sessao_nativa`, que no ramo Google faz
-- `FOR UPDATE` na concessão e `FOR SHARE` em usuário e sessão DENTRO da transação da RPC. Numa
-- rajada da mesma pessoa (página da carteira, enriquecimento, Etapas, resumo), as RPCs se
-- enfileiravam nessa linha: na pilha local, a leitura da concessão levou 17,9 ms de média numa
-- tabela de poucas linhas, quase tudo espera de trava.
--
-- Muda só a conferência de sessão das LEITURAS para a porta revisada sem trava
-- (`api.consultar_sessao_pedido_nativa`, D2): mesmas condições, mesmo JSON (prova de paridade da
-- mudança anterior), um evento `consultar_sessao_pedido` por consulta com a rota declarada.
--   * `identidade.perfil_leitura_carteira` (enriquecimento da lista, resumo da carteira,
--     confirmação de vínculo): só equipe, como antes (`p_aceitar_familiar = false`);
--   * `api.etapas_caso`, operações de leitura (consultar, historico, lote, distribuicao,
--     andamento): equipe e família, como antes (`p_aceitar_familiar = true`).
-- A escrita `api.etapas_caso('registrar')` continua com a porta com trava (D3). Autorização de
-- caso, vínculo, atestado e auditoria de cada RPC não mudam.
--
-- Reversão: recriar as duas funções com a chamada a `api.consultar_sessao_nativa` (definições
-- de `20261202170000_leituras_carteira_redesign.sql` e `20261202210000_etapas_e_andamento.sql`).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.lista_sem_trava_migrador', current_user, true);
select set_config('ffcmapp.lista_sem_trava_create_identidade',
  has_schema_privilege('ffcmapp_carteira_owner', 'identidade', 'CREATE')::text, true);
select set_config('ffcmapp.lista_sem_trava_create_api',
  has_schema_privilege('ffcmapp_etapas_owner', 'api', 'CREATE')::text, true);
do $$
declare
  papel text;
  migrador oid := current_user::regrole;
  concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_carteira_owner', 'ffcmapp_etapas_owner'] loop
    if pg_has_role(current_user, papel, 'SET') then continue; end if;
    if exists (select 1 from pg_auth_members m
      where m.roleid = papel::regrole and m.member = migrador and m.grantor = migrador) then
      raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I',
      papel, current_user, current_user);
    concedidos := array_append(concedidos, papel);
  end loop;
  perform set_config('ffcmapp.lista_sem_trava_owners_temporarios', concedidos::text, true);
  if current_setting('ffcmapp.lista_sem_trava_create_identidade') = 'false' then
    grant create on schema identidade to ffcmapp_carteira_owner;
  end if;
  if current_setting('ffcmapp.lista_sem_trava_create_api') = 'false' then
    grant create on schema api to ffcmapp_etapas_owner;
  end if;
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean)
  to ffcmapp_carteira_owner, ffcmapp_etapas_owner;
select set_config('role', current_setting('ffcmapp.lista_sem_trava_migrador'), true);

set local role ffcmapp_carteira_owner;
create or replace function identidade.perfil_leitura_carteira(p_sessao_id uuid, p_request_id uuid)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  contexto jsonb;
begin
  -- A sessão indicada na requisição deve ser a mesma da credencial apresentada.
  if p_sessao_id is null or p_request_id is null
     or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return null;
  end if;
  -- Porta revisada sem trava (D2): leituras da carteira não seguram a concessão até o commit.
  contexto := api.consultar_sessao_pedido_nativa(p_request_id, 'GET /api/carteira/leitura', false);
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
select set_config('role', current_setting('ffcmapp.lista_sem_trava_migrador'), true);

set local role ffcmapp_etapas_owner;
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
      when 'lote' then
        with vinculos as materialized (
          select a.paciente_id from cadastro.acesso_paciente a where perfil <> 'administrador'
            and a.usuario_id = ator and a.paciente_id = any(pacientes) and a.revogada_em is null
          order by a.paciente_id for share
        )
        select jsonb_build_object('itens', coalesce(jsonb_agg(
          jsonb_build_object('paciente_id', p.id, 'etapa', t.etapa) order by p.id
        ), '[]'::jsonb)),
          count(*), sha256(convert_to(coalesce(string_agg(p.id::text, ',' order by p.id), ''), 'UTF8'))
        into resposta, quantidade_lida, hash_ids_lidos
        from unnest(pacientes) solicitado(id) join cadastro.paciente p on p.id = solicitado.id
        left join lateral (
          select e.etapa from cadastro.etapa_caso_transicao e where e.paciente_id = p.id
          order by e.versao desc limit 1
        ) t on true
        where perfil = 'administrador' or exists (select 1 from vinculos v where v.paciente_id = p.id);
      when 'distribuicao' then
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
select set_config('role', current_setting('ffcmapp.lista_sem_trava_migrador'), true);

do $$
declare papel text;
begin
  if current_setting('ffcmapp.lista_sem_trava_create_identidade') = 'false' then
    revoke create on schema identidade from ffcmapp_carteira_owner;
  end if;
  if current_setting('ffcmapp.lista_sem_trava_create_api') = 'false' then
    revoke create on schema api from ffcmapp_etapas_owner;
  end if;
  foreach papel in array current_setting('ffcmapp.lista_sem_trava_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
