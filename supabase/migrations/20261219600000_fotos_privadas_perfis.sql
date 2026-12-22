begin;
set local lock_timeout = '2s';

-- Só a miniatura vigente, cifrada. A revisão sobrevive à remoção para barrar retry atrasado.
create table identidade.foto_perfil (
  usuario_id uuid references public.usuario(id) on delete cascade,
  paciente_id uuid references cadastro.paciente(id) on delete cascade,
  escopo text generated always as (
    case when usuario_id is not null then 'equipe' else 'paciente' end
  ) stored,
  alvo_id uuid generated always as (coalesce(usuario_id, paciente_id)) stored,
  revisao uuid not null,
  conteudo jsonb,
  primary key (escopo, alvo_id),
  unique (usuario_id),
  unique (paciente_id),
  check ((usuario_id is null) <> (paciente_id is null)),
  check (conteudo is null or (jsonb_typeof(conteudo) = 'object' and pg_column_size(conteudo) <= 25000))
);
alter table identidade.foto_perfil enable row level security;
alter table identidade.foto_perfil force row level security;
revoke all on identidade.foto_perfil from public, anon, authenticated, service_role;

create role ffcmapp_foto_perfil_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_foto_perfil_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_foto_perfil_owner;
grant usage on schema public, identidade, cadastro, auditoria, auth_privado
  to ffcmapp_foto_perfil_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt()
  to ffcmapp_foto_perfil_owner;

select set_config('ffcmapp.foto_perfil_migrador', current_user, true);
do $$
declare dono text; temporarios text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true', dono, current_user);
      temporarios := array_append(temporarios, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.foto_perfil_owners_temporarios', temporarios::text, true);
end $$;

set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_foto_perfil_owner;
select set_config('role', current_setting('ffcmapp.foto_perfil_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_foto_perfil_owner;
select set_config('role', current_setting('ffcmapp.foto_perfil_migrador'), true);

grant select (id, perfil) on public.usuario to ffcmapp_foto_perfil_owner;
grant select (id) on cadastro.paciente to ffcmapp_foto_perfil_owner;
grant select (usuario_id) on identidade.concessao_equipe to ffcmapp_foto_perfil_owner;
grant select, insert (usuario_id, paciente_id, revisao, conteudo), update (revisao, conteudo)
  on identidade.foto_perfil to ffcmapp_foto_perfil_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_foto_perfil_owner;

create policy foto_perfil_usuario on public.usuario for select to ffcmapp_foto_perfil_owner
  using (perfil in ('administrador', 'profissional', 'financeiro'));
create policy foto_perfil_alvo_caso on cadastro.paciente for select to ffcmapp_foto_perfil_owner
  using (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.perfil = 'administrador'));
create policy foto_perfil_alvo_equipe on identidade.concessao_equipe for select to ffcmapp_foto_perfil_owner
  using (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.perfil = 'administrador'));
create policy foto_perfil_por_alvo on identidade.foto_perfil for all to ffcmapp_foto_perfil_owner
  using (usuario_id = (select auth_privado.uid()) or exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.perfil = 'administrador'))
  with check (usuario_id = (select auth_privado.uid()) or exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.perfil = 'administrador'));
create policy foto_perfil_auditoria on auditoria.evento for insert to ffcmapp_foto_perfil_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto in ('usuario','paciente')
    and acao in ('api.foto_perfil.ler', 'api.foto_perfil.gravar', 'api.foto_perfil.remover'));

set local role ffcmapp_foto_perfil_owner;
create function api.foto_perfil_privada(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on set lock_timeout = '5s'
as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  ator uuid := auth_privado.uid();
  sessao_id uuid;
  pedido_id uuid;
  alvo uuid;
  operacao uuid;
  esperada uuid;
  novo jsonb := nullif(entrada->'conteudo', 'null'::jsonb);
  escopo_pedido text := entrada->>'escopo';
  tipo text;
  acao text;
  emitido timestamptz;
  expira timestamptz;
  sessao jsonb;
  atual uuid;
  conteudo_atual jsonb;
  gravou boolean := false;
begin
  if ator is null then return '{"erro":{"codigo":"nao_autenticado"}}'; end if;
  if jsonb_typeof(entrada) is distinct from 'object'
    or jsonb_typeof(atestado) is distinct from 'object'
    or pg_column_size(p_transporte) > 65536
    or not entrada ?& array['request_id', 'escopo', 'alvo', 'operacao_id', 'revisao_esperada', 'conteudo']
    or entrada - array['request_id', 'escopo', 'alvo', 'operacao_id', 'revisao_esperada', 'conteudo', 'atestado'] <> '{}'::jsonb
    or escopo_pedido is null or escopo_pedido not in ('propria', 'equipe', 'paciente') then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  begin
    sessao_id := (atestado->>'session_id')::uuid;
    pedido_id := (entrada->>'request_id')::uuid;
    alvo := (entrada->>'alvo')::uuid;
    operacao := (entrada->>'operacao_id')::uuid;
    esperada := (entrada->>'revisao_esperada')::uuid;
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end;
  if sessao_id is null or sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if alvo is null or pedido_id is null
    or (operacao is null and (esperada is not null or novo is not null))
    or (novo is not null and (jsonb_typeof(novo) <> 'object' or pg_column_size(novo) > 25000)) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  acao := case when operacao is null then 'api.foto_perfil.ler' else 'api.foto_perfil.gravar' end;
  if atestado->>'operacao' is distinct from acao
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'request_id' is distinct from pedido_id::text
    or emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
    or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
    or expira - emitido > interval '30 seconds'
    or identidade.verificar_assinatura_atestado(
      p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;

  -- Porta nativa vigente, com trava de sessão e conferência de concessão.
  sessao := api.consultar_sessao_nativa(pedido_id);
  if sessao->>'session_id' is distinct from sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if not coalesce(sessao#>>'{usuario,perfil}' in ('administrador', 'profissional', 'financeiro'), false)
    or (escopo_pedido = 'propria' and alvo <> ator)
    or (escopo_pedido <> 'propria' and (
      sessao#>>'{usuario,perfil}' is distinct from 'administrador'
      or not coalesce((sessao->'capacidades') ? (case
        when escopo_pedido = 'paciente' then 'administrar_cadastro' else 'administrar_concessoes' end), false)
    )) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  tipo := case when escopo_pedido = 'paciente' then 'paciente' else 'equipe' end;
  if (tipo = 'paciente' and not exists (select 1 from cadastro.paciente p where p.id = alvo))
    or (tipo = 'equipe' and not exists (select 1 from public.usuario u where u.id = alvo))
    or (escopo_pedido = 'equipe' and not exists (select 1 from identidade.concessao_equipe c where c.usuario_id = alvo)) then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if expira <= clock_timestamp() then return '{"erro":{"codigo":"sem_permissao"}}'; end if;

  if operacao is null then
    select f.revisao, f.conteudo into atual, conteudo_atual
      from identidade.foto_perfil f where f.escopo = tipo and f.alvo_id = alvo;
  else
    if esperada is null then
      insert into identidade.foto_perfil (usuario_id, paciente_id, revisao, conteudo)
      values (case when tipo = 'equipe' then alvo end, case when tipo = 'paciente' then alvo end, operacao, novo)
      on conflict (escopo, alvo_id) do nothing
      returning revisao, conteudo into atual, conteudo_atual;
    else
      update identidade.foto_perfil f
      set revisao = operacao, conteudo = novo
      where f.escopo = tipo and f.alvo_id = alvo and f.revisao = esperada and operacao <> esperada
      returning f.revisao, f.conteudo into atual, conteudo_atual;
    end if;
    gravou := found;
    if not gravou then
      -- Mesmo comando depois de um timeout retorna o estado já gravado. Uma revisão
      -- posterior, inclusive remoção, torna o comando antigo obsoleto.
      select f.revisao, f.conteudo into atual, conteudo_atual
        from identidade.foto_perfil f where f.escopo = tipo and f.alvo_id = alvo;
      if atual is distinct from operacao then return '{"erro":{"codigo":"conflito_versao"}}'; end if;
    end if;
  end if;

  if operacao is null or gravou then
    insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator,
        case when gravou and novo is null then 'api.foto_perfil.remover' else acao end,
        case when tipo = 'paciente' then 'paciente' else 'usuario' end,
        alvo, 'permitido', pedido_id);
    if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return jsonb_build_object('revisao', atual, 'conteudo', conteudo_atual);
end $$;
revoke all on function api.foto_perfil_privada(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.foto_perfil_privada(jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.foto_perfil_migrador'), true);
revoke create on schema api from ffcmapp_foto_perfil_owner;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.foto_perfil_owners_temporarios')::text[] loop
    execute format('revoke %I from %I', dono, current_user);
  end loop;
end $$;
revoke ffcmapp_foto_perfil_owner from current_user;
commit;
