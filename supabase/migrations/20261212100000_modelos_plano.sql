-- FR-119. Biblioteca sem dados de paciente.
begin;
set local lock_timeout = '5s';
create table cadastro.modelo_plano (
  id uuid not null, versao integer not null check (versao between 1 and 2147483646),
  conteudo jsonb not null, arquivado boolean not null default false, primary key (id, versao)
);

insert into cadastro.modelo_plano (id, versao, conteudo)
select gen_random_uuid(), 1, jsonb_build_object('nome', nome, 'revisado', false,
  'objetivos', jsonb_build_array(jsonb_build_object('descricao', objetivo, 'area', area,
    'indicador', indicador, 'medida', jsonb_build_object('resultadoEsperado', resultado))),
  'tarefas', jsonb_build_array(jsonb_build_object('descricao', tarefa)))
from (values
  ('Acompanhamento de pessoa com TEA', 'Comunicação',
    'Registrar preferências de comunicação para a equipe', 'Preferências pactuadas e registradas na ficha',
    'Resumo revisado pela pessoa e pela equipe responsável',
    'Combinar com a pessoa e sua rede como registrar preferências de comunicação'),
  ('Acompanhamento de idoso com demência', 'Coordenação do cuidado',
    'Organizar a comunicação da rotina entre os cuidadores', 'Rotina de referência registrada e revisada com cuidadores',
    'Pontos de contato e rotina compartilhados com os cuidadores autorizados',
    'Conferir a lista de cuidadores e registrar a rotina pactuada pela equipe'),
  ('Acompanhamento em saúde mental', 'Rede de cuidado',
    'Registrar os canais de contato pactuados para o acompanhamento', 'Contatos conferidos com a pessoa e sua rede',
    'Contatos atualizados e disponíveis para a equipe autorizada',
    'Revisar a lista de contatos autorizados com a pessoa acompanhada')
) s(nome, area, objetivo, indicador, resultado, tarefa);

alter table cadastro.modelo_plano enable row level security;
alter table cadastro.modelo_plano force row level security;
revoke all on cadastro.modelo_plano from public, anon, authenticated, service_role;
create role ffcmapp_modelos_plano_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_modelos_plano_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_modelos_plano_owner;
grant usage on schema cadastro, public, identidade, auth_privado, auditoria to ffcmapp_modelos_plano_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), cadastro.case_manager_atual(uuid)
  to ffcmapp_modelos_plano_owner;

select set_config('ffcmapp.b6_migrador', current_user, true);
do $$
declare
  dono text;
  concedidos text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      if exists (select 1 from pg_auth_members m where m.roleid = dono::regrole
        and m.member = current_user::regrole and m.grantor = current_user::regrole) then
        raise exception 'MEMBERSHIP_B6_PREEXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.b6_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_modelos_plano_owner;
select set_config('role', current_setting('ffcmapp.b6_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_modelos_plano_owner;
select set_config('role', current_setting('ffcmapp.b6_migrador'), true);

grant select, insert on cadastro.modelo_plano to ffcmapp_modelos_plano_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_modelos_plano_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_modelos_plano_owner;
grant select (paciente_id, versao, situacao) on cadastro.acompanhamento_caso to ffcmapp_modelos_plano_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_modelos_plano_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_modelos_plano_owner;
create policy b6_usuario on public.usuario for select to ffcmapp_modelos_plano_owner
  using (id = (select auth_privado.uid()) and ativo);
create policy b6_acesso on cadastro.acesso_paciente for select to ffcmapp_modelos_plano_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy b6_acompanhamento on cadastro.acompanhamento_caso for select to ffcmapp_modelos_plano_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = acompanhamento_caso.paciente_id));
create policy b6_flag on identidade.configuracao_sistema for select to ffcmapp_modelos_plano_owner
  using (chave = 'ffcm.plano.ativo');
create policy b6_leitura on cadastro.modelo_plano for select to ffcmapp_modelos_plano_owner
  using (exists (select 1 from public.usuario u where u.perfil in ('administrador','profissional')));
create policy b6_gravacao on cadastro.modelo_plano for insert to ffcmapp_modelos_plano_owner
  with check (exists (select 1 from public.usuario u where u.perfil = 'administrador'));
create policy b6_auditoria on auditoria.evento for insert to ffcmapp_modelos_plano_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'modelo_plano'
    and acao in ('api.modelos_plano.criar','api.modelos_plano.editar','api.modelos_plano.arquivar'));

set local role ffcmapp_modelos_plano_owner;
create function api.modelos_plano(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  dados jsonb := p_comando;
  atestado jsonb;
  emitido timestamptz;
  expira timestamptz;
  acao text := 'api.modelos_plano.' || p_operacao;
  gravar boolean := p_operacao in ('criar','editar','arquivar');
  modelo_id uuid;
  paciente uuid;
  esperada integer;
  ultimo cadastro.modelo_plano;
  conteudo jsonb;
  arquivar boolean := p_operacao = 'arquivar';
begin
  if ator is null or p_sessao_id is null or p_request_id is null
    or auth_privado.jwt()->>'session_id' is distinct from p_sessao_id::text then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if perfil is null or perfil not in ('administrador','profissional')
    or (gravar and perfil <> 'administrador') then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  if p_operacao is null or p_operacao not in ('listar','rascunho','criar','editar','arquivar')
    or jsonb_typeof(p_comando) is distinct from 'object' or octet_length(p_comando::text) > 70000 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;

  if p_operacao = 'listar' then
    return (
      select coalesce(jsonb_agg(x.conteudo || jsonb_build_object(
        'id', x.id, 'versao', x.versao, 'arquivado', x.arquivado)
        order by x.conteudo->>'nome', x.id), '[]'::jsonb)
      from (select distinct on (m.id) m.* from cadastro.modelo_plano m order by m.id, m.versao desc) x
      -- A decisão usa a última versão, inclusive quando ela retira a anterior da seleção.
      where perfil = 'administrador' or (not x.arquivado and x.conteudo->'revisado' = 'true'::jsonb)
    );
  end if;
  if gravar then
    dados := p_comando->'entrada';
    atestado := dados->'atestado';
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
    if atestado->>'operacao' is distinct from acao or atestado->>'usuario_id' is distinct from ator::text
      or atestado->>'session_id' is distinct from p_sessao_id::text
      or atestado->>'request_id' is distinct from p_request_id::text
      or emitido is null or expira is null or emitido > clock_timestamp()
      or expira <= clock_timestamp() or expira <= emitido or expira - emitido > interval '30 seconds'
      or identidade.verificar_assinatura_atestado(
        p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
        dados - 'atestado', atestado - 'mac', atestado->>'mac'
      ) is distinct from true then
      return '{"erro":{"codigo":"sem_permissao"}}';
    end if;
  end if;

  modelo_id := (dados->>'id')::uuid;
  esperada := case when p_operacao = 'criar' then 0 else (dados->>'versao')::integer end;
  if modelo_id is null or esperada is null or esperada not between 0 and 2147483645 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if p_operacao = 'rascunho' then
    paciente := (dados->>'paciente_id')::uuid;
    if not exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.plano.ativo' and valor = 'true')
      or not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente)
      or not exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
      or (select a.situacao from cadastro.acompanhamento_caso a where a.paciente_id = paciente
        order by a.versao desc limit 1) in ('encerrado','transferido') then
      return '{"erro":{"codigo":"sem_permissao"}}';
    end if;
  end if;

  select * into ultimo from cadastro.modelo_plano m where m.id = modelo_id order by m.versao desc limit 1;
  if coalesce(ultimo.versao, 0) <> esperada then
    return '{"erro":{"codigo":"conflito_versao"}}';
  end if;
  if p_operacao <> 'criar' and (ultimo.id is null or ultimo.arquivado) then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if p_operacao = 'rascunho' then
    if ultimo.conteudo->'revisado' is distinct from 'true'::jsonb then
      return '{"erro":{"codigo":"sem_permissao"}}';
    end if;
    return ultimo.conteudo || jsonb_build_object('id', ultimo.id, 'versao', ultimo.versao, 'arquivado', false);
  end if;

  -- O contrato da Edge valida o conteúdo antes de assinar. A API usa o mesmo envelope
  -- de atestação empregado na revisão do plano.
  conteudo := case when arquivar then ultimo.conteudo else dados->'modelo' end;
  if jsonb_typeof(conteudo) is distinct from 'object' or octet_length(conteudo::text) > 8500 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if expira <= clock_timestamp() then return '{"erro":{"codigo":"sem_permissao"}}'; end if;
  insert into cadastro.modelo_plano (id, versao, conteudo, arquivado)
    values (modelo_id, esperada + 1, conteudo, arquivar) on conflict do nothing;
  if not found then return '{"erro":{"codigo":"conflito_versao"}}'; end if;
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, acao, 'modelo_plano', modelo_id, 'permitido', p_request_id);
  return conteudo || jsonb_build_object('id', modelo_id, 'versao', esperada + 1, 'arquivado', arquivar);
exception when invalid_text_representation or numeric_value_out_of_range
  or invalid_datetime_format or datetime_field_overflow then
  return '{"erro":{"codigo":"entrada_invalida"}}';
end $$;
revoke all on function api.modelos_plano(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.modelos_plano(uuid,uuid,text,jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.b6_migrador'), true);
revoke create on schema api from ffcmapp_modelos_plano_owner;

do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.b6_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;
commit;
