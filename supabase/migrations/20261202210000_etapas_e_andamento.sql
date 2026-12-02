-- Backlog C 2–3. Na primeira instalação, a flag nasce fechada também em PostgREST.
begin;
set local lock_timeout = '5s';

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (gen_random_uuid(), 'ffcm.etapas_caso.ativo', 'false', 'booleano', 'Etapas do Case Management',
  'Disponibiliza a etapa atual, o histórico e os indicadores de andamento e distribuição.', 'servidor')
on conflict (chave) do nothing;

create table cadastro.etapa_caso_transicao (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente (id),
  versao integer not null check (versao > 0),
  etapa_anterior text check (etapa_anterior in ('diagnostico', 'planejamento', 'implementacao', 'coordenacao', 'monitoramento')),
  etapa text not null check (etapa in ('diagnostico', 'planejamento', 'implementacao', 'coordenacao', 'monitoramento')),
  motivo_cifrado jsonb,
  ator_usuario_id uuid not null references public.usuario (id),
  chave_idempotencia text not null,
  digest_entrada text not null,
  auditoria_id uuid not null references auditoria.evento (id),
  criada_em timestamptz not null default clock_timestamp(),
  unique (paciente_id, versao),
  unique (ator_usuario_id, chave_idempotencia),
  check (motivo_cifrado is null or ((
    jsonb_typeof(motivo_cifrado) = 'object'
    and motivo_cifrado - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and motivo_cifrado->'formato' = '1'::jsonb
    and nullif(motivo_cifrado->>'key_id', '') is not null
    and nullif(motivo_cifrado->>'nonce', '') is not null
    and nullif(motivo_cifrado->>'ciphertext', '') is not null
    and nullif(motivo_cifrado->>'tag', '') is not null
  ) is true)),
  check (etapa is distinct from etapa_anterior),
  check ((versao = 1) = (etapa_anterior is null))
);
alter table cadastro.etapa_caso_transicao enable row level security;
revoke all on cadastro.etapa_caso_transicao from public, anon, authenticated, service_role;

-- Prova do conjunto observado por uma leitura agregada sem persistir a lista de IDs.
create table auditoria.etapas_recorte_leitura (
  evento_id uuid primary key references auditoria.evento (id),
  quantidade bigint not null check (quantidade >= 0),
  hash_ids bytea not null check (octet_length(hash_ids) = 32)
);
alter table auditoria.etapas_recorte_leitura enable row level security;
revoke all on auditoria.etapas_recorte_leitura from public, anon, authenticated, service_role;

create role ffcmapp_etapas_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_etapas_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_etapas_owner;
grant usage on schema cadastro, public, identidade, auth_privado, auditoria to ffcmapp_etapas_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(),
  cadastro.case_manager_atual(uuid)
  to ffcmapp_etapas_owner;

-- Alguns migradores têm CREATEROLE sem SUPERUSER. Preserve memberships preexistentes.
select set_config('ffcmapp.etapas_migrador', current_user, true);
do $$
declare
  dono text;
  concedidos text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_sessao_familiar_owner',
    'ffcmapp_sinal_operacional_owner', 'ffcmapp_atestado_verificador_owner', 'ffcmapp_carteira_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      if exists (select 1 from pg_auth_members where roleid = dono::regrole
                 and member = current_user::regrole and grantor = current_user::regrole) then
        raise exception 'MEMBERSHIP_PREEXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.etapas_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_etapas_owner;
select set_config('role', current_setting('ffcmapp.etapas_migrador'), true);
set local role ffcmapp_sessao_familiar_owner;
grant execute on function api.consultar_sessao_familiar_nativa(uuid) to ffcmapp_etapas_owner;
select set_config('role', current_setting('ffcmapp.etapas_migrador'), true);
set local role ffcmapp_sinal_operacional_owner;
grant execute on function cadastro.sinal_operacional_caso(uuid) to ffcmapp_etapas_owner;
select set_config('role', current_setting('ffcmapp.etapas_migrador'), true);
set local role ffcmapp_carteira_owner;
grant execute on function identidade.resumir_sinal_carteira(jsonb) to ffcmapp_etapas_owner;
select set_config('role', current_setting('ffcmapp.etapas_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text, text, jsonb, jsonb, text)
  to ffcmapp_etapas_owner;
select set_config('role', current_setting('ffcmapp.etapas_migrador'), true);

grant select (id, ativo, perfil) on public.usuario to ffcmapp_etapas_owner;
grant select (id), update (versao) on cadastro.paciente to ffcmapp_etapas_owner;
grant select (paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_etapas_owner;
grant select (chave, valor), update (valor) on identidade.configuracao_sistema to ffcmapp_etapas_owner;
grant select, insert on cadastro.etapa_caso_transicao to ffcmapp_etapas_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_etapas_owner;
grant insert on auditoria.etapas_recorte_leitura to ffcmapp_etapas_owner;

create policy etapas_usuario on public.usuario for select to ffcmapp_etapas_owner
  using (id = (select auth_privado.uid()));
create policy etapas_acesso on cadastro.acesso_paciente for select to ffcmapp_etapas_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy etapas_acesso_lock on cadastro.acesso_paciente for update to ffcmapp_etapas_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);

create policy etapas_paciente on cadastro.paciente for select to ffcmapp_etapas_owner using (
  exists (select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'administrador')
  or exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id
             and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null)
);
create policy etapas_paciente_lock on cadastro.paciente for update to ffcmapp_etapas_owner
  using (true) with check (false);

create policy etapas_config on identidade.configuracao_sistema for select to ffcmapp_etapas_owner
  using (chave in ('ffcm.etapas_caso.ativo', 'ffcm.plano.ativo'));
create policy etapas_config_lock on identidade.configuracao_sistema for update to ffcmapp_etapas_owner
  using (chave = 'ffcm.etapas_caso.ativo') with check (false);

create policy etapas_transicao_select on cadastro.etapa_caso_transicao for select to ffcmapp_etapas_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy etapas_transicao_insert on cadastro.etapa_caso_transicao for insert to ffcmapp_etapas_owner
  with check (
    ator_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
    and (exists (select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'administrador')
         or exists (select 1 from cadastro.case_manager_atual(paciente_id) c where c.usuario_id = (select auth_privado.uid()))
      and exists (select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'profissional'))
  );
create policy etapas_auditoria on auditoria.evento for insert to ffcmapp_etapas_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null and ator_auth_id is null
    and acao in ('api.etapas.consultar', 'api.etapas.historico', 'api.etapas.registrar',
                 'api.etapas.lote', 'api.etapas.distribuicao', 'api.etapas.andamento'));
create policy etapas_recorte_auditoria on auditoria.etapas_recorte_leitura
  for insert to ffcmapp_etapas_owner with check (true);

set local role ffcmapp_etapas_owner;

create function api.etapas_caso(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_entrada jsonb)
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

  contexto := api.consultar_sessao_nativa(p_request_id);
  if contexto is null then
    contexto := api.consultar_sessao_familiar_nativa(p_request_id);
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
revoke all on function api.etapas_caso(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.etapas_caso(uuid, uuid, text, jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.etapas_migrador'), true);
revoke create on schema api from ffcmapp_etapas_owner;
revoke ffcmapp_etapas_owner from current_user;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.etapas_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;
commit;
