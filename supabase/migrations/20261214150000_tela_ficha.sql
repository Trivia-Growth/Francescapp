-- bff-ficha, fatia 1 (servidor): a ficha do caso montada num pedido e numa transação.
--
-- `api.tela_ficha` (primeira dobra) e `api.tela_ficha_blocos` (abaixo da dobra, sob demanda)
-- admitem a sessão UMA vez, pela porta revisada `api.consultar_sessao_pedido_nativa` (leitura
-- sem trava, um evento de sessão por pedido), verificam UM atestado da Edge e leem os blocos
-- com a mesma projeção das rotas por bloco. Autorização vigente, provada contra as rotas por
-- bloco em `supabase/tests/tela_ficha_matriz_producao.sql` (tarefa 1.1):
--   * caso: Administradora em qualquer caso; Profissional (e CM) só com vínculo vigente;
--     Financeiro, Família e caso inexistente recusados antes de qualquer bloco;
--   * `situacao` (leitura de edição): só Administradora;
--   * `tarefas`: só Profissional com vínculo;
--   * `anamnese`: Administradora sem vínculo lê com `pode_editar = false` (D5).
-- Auditoria por paridade: cada bloco grava o mesmo evento (ação, resultado, objeto) da rota
-- dele, com o `request_id` do pedido; a recusa do caso grava um evento `api.tela_ficha`
-- negado, sem identificar o caso. Campos clínicos saem cifrados; a Edge decifra.
-- Interruptor `ffcm.telas.ficha.perfis` (lista de perfis; nasce vazia = desligado).
--
-- Aditiva: as rotas e funções por bloco não mudam. Reversão: esvaziar o interruptor; depois,
-- drop das funções abaixo, das policies `tela_ficha_*`, do papel e da chave de configuração.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.tela_ficha_migrador', current_user, true);

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (gen_random_uuid(), 'ffcm.telas.ficha.perfis', '[]', 'lista',
  'Ficha do caso em um pedido (perfis)',
  'Perfis da equipe que abrem a ficha do caso pela tela agregada (um pedido por tela). Vazio mantém a ficha pelos pedidos por bloco.',
  'servidor')
on conflict (chave) do nothing;

create role ffcmapp_tela_ficha_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_tela_ficha_owner to current_user with inherit false, set true;
grant usage on schema public, cadastro, identidade, auditoria, auth_privado to ffcmapp_tela_ficha_owner;
grant usage, create on schema api, operacao to ffcmapp_tela_ficha_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt() to ffcmapp_tela_ficha_owner;
grant execute on function cadastro.case_manager_atual(uuid) to ffcmapp_tela_ficha_owner;

-- Os owners das funções reaproveitadas concedem somente EXECUTE.
do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner',
    'ffcmapp_sinal_operacional_owner', 'ffcmapp_linha_tempo_owner', 'ffcmapp_diario_owner',
    'ffcmapp_carteira_owner'] loop
    if not pg_has_role(current_user, papel, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
      concedidos := array_append(concedidos, papel);
    end if;
  end loop;
  perform set_config('ffcmapp.tela_ficha_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean) to ffcmapp_tela_ficha_owner;
select set_config('role', current_setting('ffcmapp.tela_ficha_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text, text, jsonb, jsonb, text) to ffcmapp_tela_ficha_owner;
select set_config('role', current_setting('ffcmapp.tela_ficha_migrador'), true);
set local role ffcmapp_sinal_operacional_owner;
grant execute on function cadastro.sinal_operacional_caso(uuid) to ffcmapp_tela_ficha_owner;
select set_config('role', current_setting('ffcmapp.tela_ficha_migrador'), true);
set local role ffcmapp_linha_tempo_owner;
grant execute on function cadastro.linha_tempo_caso(uuid, uuid, boolean, timestamptz, timestamptz, text[], uuid,
  timestamptz, uuid, integer, text[], uuid) to ffcmapp_tela_ficha_owner;
select set_config('role', current_setting('ffcmapp.tela_ficha_migrador'), true);
set local role ffcmapp_diario_owner;
grant execute on function cadastro.previa_relato_equipe(uuid) to ffcmapp_tela_ficha_owner;
select set_config('role', current_setting('ffcmapp.tela_ficha_migrador'), true);
set local role ffcmapp_carteira_owner;
grant execute on function identidade.resumir_sinal_carteira(jsonb) to ffcmapp_tela_ficha_owner;
select set_config('role', current_setting('ffcmapp.tela_ficha_migrador'), true);

-- Só as colunas que as projeções dos blocos leem. Nenhuma escrita além do evento de auditoria.
grant select (id, ativo, perfil) on public.usuario to ffcmapp_tela_ficha_owner;
grant select (id, nome_cifrado, nome_preferencia_cifrado, data_nascimento_cifrada, versao) on cadastro.paciente to ffcmapp_tela_ficha_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_tela_ficha_owner;
grant select (paciente_id, versao, situacao, responsavel_usuario_id, ator_usuario_id, criado_em, auditoria_id)
  on cadastro.acompanhamento_caso to ffcmapp_tela_ficha_owner;
grant select (id, paciente_id, tipo, valor_cifrado, versao, criado_em) on cadastro.contato_paciente to ffcmapp_tela_ficha_owner;
grant select (paciente_id, versao, etapa) on cadastro.etapa_caso_transicao to ffcmapp_tela_ficha_owner;
grant select (id, paciente_id, tipo, visivel, revisao_id, conteudo) on cadastro.portal_familia_publicacao to ffcmapp_tela_ficha_owner;
grant select (id, documento_id, paciente_id, versao, categoria, origem, data_documento, audiencia, estado,
  conteudo_cifrado, criado_por_usuario_id, criado_em) on cadastro.documento_caso_versao to ffcmapp_tela_ficha_owner;
grant select (id, paciente_id) on cadastro.objetivo_cuidado to ffcmapp_tela_ficha_owner;
grant select (id, objetivo_id, versao, conteudo_cifrado, visibilidade) on cadastro.objetivo_cuidado_versao to ffcmapp_tela_ficha_owner;
grant select (registro_id, aprovador_usuario_id, aprovado_em) on cadastro.objetivo_cuidado_aprovacao to ffcmapp_tela_ficha_owner;
grant select (id, paciente_id, versao, conteudo_cifrado) on cadastro.rede_cuidado_versao to ffcmapp_tela_ficha_owner;
grant select (id, paciente_id) on cadastro.tarefa_cuidado to ffcmapp_tela_ficha_owner;
grant select (id, tarefa_id, versao, conteudo_cifrado) on cadastro.tarefa_cuidado_versao to ffcmapp_tela_ficha_owner;
grant select (id, paciente_id, versao, conteudo_cifrado) on cadastro.anamnese_versao to ffcmapp_tela_ficha_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_tela_ficha_owner;
grant select (id, motivo_cifrado) on auditoria.evento to ffcmapp_tela_ficha_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_tela_ficha_owner;

-- A autorização é a da função (gate abaixo); as policies só abrem as linhas ao owner exclusivo.
create policy tela_ficha_usuario on public.usuario for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_paciente on cadastro.paciente for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_vinculo on cadastro.acesso_paciente for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_acompanhamento on cadastro.acompanhamento_caso for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_contato on cadastro.contato_paciente for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_etapa on cadastro.etapa_caso_transicao for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_publicacao on cadastro.portal_familia_publicacao for select to ffcmapp_tela_ficha_owner
  using (tipo = 'identidade');
create policy tela_ficha_documento on cadastro.documento_caso_versao for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_objetivo on cadastro.objetivo_cuidado for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_objetivo_versao on cadastro.objetivo_cuidado_versao for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_objetivo_aprovacao on cadastro.objetivo_cuidado_aprovacao for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_rede on cadastro.rede_cuidado_versao for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_tarefa on cadastro.tarefa_cuidado for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_tarefa_versao on cadastro.tarefa_cuidado_versao for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_anamnese on cadastro.anamnese_versao for select to ffcmapp_tela_ficha_owner using (true);
create policy tela_ficha_config on identidade.configuracao_sistema for select to ffcmapp_tela_ficha_owner
  using (chave in ('ffcm.telas.ficha.perfis', 'ffcm.etapas_caso.ativo', 'ffcm.plano.ativo',
    'ffcm.portal_familia.ativo', 'ffcm.diario.ativo'));
-- Só o motivo das mudanças de acompanhamento, que a leitura de edição projeta.
create policy tela_ficha_motivo_acompanhamento on auditoria.evento for select to ffcmapp_tela_ficha_owner
  using (exists (select 1 from cadastro.acompanhamento_caso a where a.auditoria_id = evento.id));
create policy tela_ficha_auditoria on auditoria.evento for insert to ffcmapp_tela_ficha_owner with check (
  ator_usuario_id = auth_privado.uid() and tipo_objeto = 'paciente'
  and acao in ('api.tela_ficha', 'api.tela_ficha_blocos', 'api.ficha_equipe_retrato', 'api.ficha_equipe_relatos', 'api.etapas.consultar',
    'api.etapas.andamento', 'api.listar_pendencias', 'api.ler_linha_tempo', 'api.ler_documentos',
    'api.consultar_paciente_edicao', 'api.ler_plano_cuidado', 'api.ler_rede_cuidado', 'api.ler_tarefas_cuidado',
    'api.ler_anamnese'));

set local role ffcmapp_tela_ficha_owner;

-- Atestado único da operação, sobre a entrada canônica do pedido. Devolve o código de recusa
-- ou null. Mesmas condições de `operacao.central_admitir`.
create function operacao.tela_ficha_atestado(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb, p_operacao text, p_campos text[]
) returns text
language plpgsql stable security definer set search_path = '' set row_security = on as $$
declare
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
begin
  if jsonb_typeof(p_comando) is distinct from 'object' or pg_column_size(p_comando) > 8192
    or p_comando - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(entrada) is distinct from 'object' or jsonb_typeof(atestado) is distinct from 'object'
    or entrada - (p_campos || array['atestado', 'request_id']) <> '{}'::jsonb
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from p_operacao
    or atestado->>'usuario_id' is distinct from auth_privado.uid()::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    return 'sem_permissao';
  end if;
  begin
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    return 'sem_permissao';
  end;
  if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
    or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
    or expira - emitido > interval '30 seconds' then
    return 'sem_permissao';
  end if;
  return null;
end $$;
revoke all on function operacao.tela_ficha_atestado(uuid, uuid, jsonb, text, text[]) from public, anon, authenticated, service_role;

-- Um bloco, já com o caso admitido: aplica a regra própria do bloco, lê com a projeção da rota
-- dele e grava o evento da rota dele. Devolve {estado, dados?}.
create function operacao.tela_ficha_bloco(
  p_bloco text, p_ator uuid, p_perfil text, p_paciente uuid, p_vinculado boolean, p_request_id uuid
) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  acao text;
  dados jsonb;
  ativo boolean := true;
  permitido boolean := true;
begin
  -- Defesa: só o ator do token, e o caso precisa estar admitido para ele.
  if p_ator is distinct from auth_privado.uid() or p_paciente is null
    or p_perfil not in ('administrador', 'profissional')
    or (p_perfil = 'profissional' and p_vinculado is not true) then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  acao := case p_bloco
    when 'retrato' then 'api.ficha_equipe_retrato' when 'relatos' then 'api.ficha_equipe_relatos'
    when 'etapa' then 'api.etapas.consultar' when 'andamento' then 'api.etapas.andamento'
    when 'pendencias' then 'api.listar_pendencias' when 'linha_tempo' then 'api.ler_linha_tempo'
    when 'documentos' then 'api.ler_documentos' when 'situacao' then 'api.consultar_paciente_edicao'
    when 'plano' then 'api.ler_plano_cuidado' when 'rede' then 'api.ler_rede_cuidado'
    when 'tarefas' then 'api.ler_tarefas_cuidado' when 'anamnese' then 'api.ler_anamnese' end;
  if acao is null then raise exception using errcode = '22023', message = 'BLOCO_INVALIDO'; end if;

  -- Fatias desligadas respondem como as rotas: indisponível, sem leitura nem evento.
  ativo := case p_bloco
    when 'relatos' then exists (select 1 from identidade.configuracao_sistema c where c.chave = 'ffcm.diario.ativo' and c.valor = 'true'::jsonb)
    when 'etapa' then exists (select 1 from identidade.configuracao_sistema c where c.chave = 'ffcm.etapas_caso.ativo' and c.valor = 'true'::jsonb)
    when 'andamento' then exists (select 1 from identidade.configuracao_sistema c where c.chave = 'ffcm.etapas_caso.ativo' and c.valor = 'true'::jsonb)
      and exists (select 1 from identidade.configuracao_sistema c where c.chave = 'ffcm.plano.ativo' and c.valor = 'true'::jsonb)
    when 'plano' then exists (select 1 from identidade.configuracao_sistema c where c.chave = 'ffcm.plano.ativo' and c.valor = 'true'::jsonb)
    else true end;
  if not ativo then return '{"estado":"indisponivel"}'; end if;

  permitido := case p_bloco
    when 'situacao' then p_perfil = 'administrador'
    when 'tarefas' then p_perfil = 'profissional'
    else true end;
  if not permitido then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), p_ator, acao, 'paciente', p_paciente, 'negado', p_request_id);
    return '{"estado":"sem_permissao"}';
  end if;

  case p_bloco
    when 'retrato' then
      if exists (select 1 from identidade.configuracao_sistema c where c.chave = 'ffcm.portal_familia.ativo' and c.valor = 'true'::jsonb) then
        select jsonb_build_object('revisao_id', p.revisao_id, 'conteudo', p.conteudo) into dados
        from cadastro.portal_familia_publicacao p
        where p.id = p_paciente and p.paciente_id = p_paciente and p.tipo = 'identidade' and p.visivel;
      end if;
      dados := jsonb_build_object('paciente_id', p_paciente, 'dados', dados);
    when 'relatos' then
      dados := jsonb_build_object('paciente_id', p_paciente, 'dados', cadastro.previa_relato_equipe(p_paciente));
    when 'etapa' then
      select jsonb_build_object('etapa', t.etapa, 'versao', t.versao) into dados from cadastro.etapa_caso_transicao t
      where t.paciente_id = p_paciente order by t.versao desc limit 1;
      dados := jsonb_build_object('etapa', dados->'etapa', 'versao', coalesce((dados->>'versao')::integer, 0),
        'pode_alterar', p_perfil = 'administrador' or exists (
          select 1 from cadastro.case_manager_atual(p_paciente) c where c.usuario_id = p_ator),
        'motivos_atencao', identidade.resumir_sinal_carteira(cadastro.sinal_operacional_caso(p_paciente))->'motivos');
    when 'andamento' then
      -- Todos os objetivos vigentes (a Edge decifra e conta); a rota lia o plano página a página.
      select jsonb_build_object('itens', coalesce(jsonb_agg(jsonb_build_object('registro_id', v.id,
        'objetivo_id', o.id, 'versao', v.versao, 'conteudo', v.conteudo_cifrado) order by o.id), '[]'::jsonb))
      into dados from cadastro.objetivo_cuidado o
      join lateral (select x.id, x.versao, x.conteudo_cifrado, x.visibilidade from cadastro.objetivo_cuidado_versao x
        where x.objetivo_id = o.id order by x.versao desc limit 1) v on true
      where o.paciente_id = p_paciente;
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), p_ator, 'api.ler_plano_cuidado', 'paciente', p_paciente, 'permitido', p_request_id);
    when 'pendencias' then
      dados := cadastro.sinal_operacional_caso(p_paciente)
        || jsonb_build_object('paciente_id', p_paciente, 'perfil_escrita_acordo', p_perfil = 'administrador');
    when 'linha_tempo' then
      dados := cadastro.linha_tempo_caso(p_paciente, p_ator, false, null, null, null, null, null, null, 5, null, null)
        || jsonb_build_object('paciente_id', p_paciente, 'papel', 'colaborador');
    when 'documentos' then
      select jsonb_build_object('documentos', coalesce(jsonb_agg(d order by d.data_documento desc nulls last, d.criado_em desc), '[]'::jsonb))
      into dados from (
        select distinct on (v.documento_id)
          v.documento_id, v.id as registro_id, v.paciente_id, v.versao, v.categoria, v.origem,
          v.data_documento, v.audiencia, v.estado, v.conteudo_cifrado as conteudo,
          v.criado_por_usuario_id, v.criado_em
        from cadastro.documento_caso_versao v where v.paciente_id = p_paciente
        order by v.documento_id, v.versao desc
      ) d where d.estado <> 'removido';
    when 'situacao' then
      select jsonb_build_object('paciente_id', p.id, 'nome', p.nome_cifrado, 'nome_preferencia', p.nome_preferencia_cifrado,
        'data_nascimento', p.data_nascimento_cifrada, 'versao', p.versao,
        'contatos', coalesce((select jsonb_agg(jsonb_build_object('contato_id', c.id, 'tipo', c.tipo, 'valor', c.valor_cifrado,
          'versao', c.versao) order by c.criado_em, c.id) from cadastro.contato_paciente c where c.paciente_id = p.id), '[]'::jsonb),
        'acompanhamento', coalesce((select jsonb_agg(jsonb_build_object('versao', a.versao, 'situacao', a.situacao,
          'responsavel_id', a.responsavel_usuario_id,
          'responsavel_ativo', case when a.responsavel_usuario_id is null then null else coalesce((select true from public.usuario u
            where u.id = a.responsavel_usuario_id and u.ativo and u.perfil in ('administrador', 'profissional')), false) end,
          'ator_id', a.ator_usuario_id, 'criado_em', a.criado_em, 'auditoria_id', a.auditoria_id, 'motivo', ev.motivo_cifrado)
          order by a.versao desc)
          from cadastro.acompanhamento_caso a join auditoria.evento ev on ev.id = a.auditoria_id where a.paciente_id = p.id), '[]'::jsonb))
      into dados from cadastro.paciente p where p.id = p_paciente;
    when 'plano' then
      with pagina as materialized (
        select o.id from cadastro.objetivo_cuidado o where o.paciente_id = p_paciente order by o.id limit 21
      ), itens as (select * from pagina order by id limit 20)
      select jsonb_build_object('itens', coalesce(jsonb_agg(jsonb_build_object('registro_id', v.id, 'objetivo_id', o.id,
        'paciente_id', p_paciente, 'versao', v.versao, 'conteudo', v.conteudo_cifrado, 'visibilidade', v.visibilidade,
        'aprovacoes', (select coalesce(jsonb_agg(jsonb_build_object('registro_id', ap.registro_id, 'aprovador_usuario_id',
          ap.aprovador_usuario_id, 'aprovado_em', ap.aprovado_em) order by ap.aprovado_em), '[]'::jsonb)
          from cadastro.objetivo_cuidado_aprovacao ap where ap.registro_id = v.id)) order by o.id), '[]'::jsonb),
        'proximo_cursor', case when (select count(*) from pagina) > 20 then to_jsonb((array_agg(o.id order by o.id desc))[1]) else 'null'::jsonb end)
      into dados from itens o
      join lateral (select x.id, x.versao, x.conteudo_cifrado, x.visibilidade from cadastro.objetivo_cuidado_versao x
        where x.objetivo_id = o.id order by x.versao desc limit 1) v on true;
    when 'rede' then
      select jsonb_build_object('registro_id', v.id, 'paciente_id', v.paciente_id, 'versao', v.versao, 'conteudo', v.conteudo_cifrado)
      into dados from cadastro.rede_cuidado_versao v where v.paciente_id = p_paciente order by v.versao desc limit 1;
    when 'tarefas' then
      select coalesce(jsonb_agg(jsonb_build_object('registro_id', v.id, 'tarefa_id', o.id, 'paciente_id', o.paciente_id,
        'versao', v.versao, 'conteudo', v.conteudo_cifrado) order by o.id), '[]'::jsonb)
      into dados from cadastro.tarefa_cuidado o
      join lateral (select x.id, x.versao, x.conteudo_cifrado from cadastro.tarefa_cuidado_versao x
        where x.tarefa_id = o.id order by x.versao desc limit 1) v on true
      where o.paciente_id = p_paciente;
    when 'anamnese' then
      select jsonb_build_object('registro_id', v.id, 'paciente_id', v.paciente_id, 'versao', v.versao, 'conteudo', v.conteudo_cifrado)
      into dados from cadastro.anamnese_versao v where v.paciente_id = p_paciente order by v.versao desc limit 1;
  end case;

  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  values (gen_random_uuid(), p_ator, acao, 'paciente', p_paciente, 'permitido', p_request_id);
  return jsonb_build_object('estado', 'ok', 'dados', dados)
    || case when p_bloco = 'anamnese' and not p_vinculado then '{"pode_editar":false}'::jsonb else '{}'::jsonb end;
end $$;
revoke all on function operacao.tela_ficha_bloco(text, uuid, text, uuid, boolean, uuid) from public, anon, authenticated, service_role;

-- Monta a tela: admissão única, atestado único, caso, interruptor e blocos.
create function operacao.tela_ficha_montar(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb, p_operacao text, p_blocos text[]
) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  entrada jsonb := p_comando->'entrada';
  paciente uuid;
  sessao jsonb;
  perfil text;
  vinculado boolean := false;
  recusa text;
  blocos jsonb := '{}'::jsonb;
  desligados text[] := '{}';
  b text;
begin
  if ator is null or p_sessao_id is null or p_request_id is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if coalesce(entrada->>'paciente_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  paciente := (entrada->>'paciente_id')::uuid;

  -- A única admissão de sessão do pedido (leitura sem trava, um evento de sessão).
  sessao := api.consultar_sessao_pedido_nativa(p_request_id,
    case when p_operacao = 'api.tela_ficha' then 'GET /api/telas/ficha/~' else 'GET /api/telas/ficha/~/blocos' end, false);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  recusa := operacao.tela_ficha_atestado(p_sessao_id, p_request_id, p_comando, p_operacao,
    case when p_operacao = 'api.tela_ficha' then array['paciente_id', 'desligados']
      else array['paciente_id', 'nomes', 'desligados'] end);
  -- Interruptores de serviço que as rotas decidem na Edge (catálogo com padrão do ambiente)
  -- chegam na entrada atestada: o bloco desligado não é lido nem auditado, como na rota.
  if recusa is null and entrada ? 'desligados' then
    if jsonb_typeof(entrada->'desligados') <> 'array' or jsonb_array_length(entrada->'desligados') > 12
      or exists (select 1 from jsonb_array_elements(entrada->'desligados') d
        where jsonb_typeof(d) <> 'string' or d #>> '{}' not in ('linha_tempo', 'documentos', 'anamnese', 'rede', 'plano', 'andamento')) then
      return '{"erro":{"codigo":"entrada_invalida"}}';
    end if;
    select array_agg(d) into desligados from jsonb_array_elements_text(entrada->'desligados') d;
  end if;
  if recusa is null and perfil not in ('administrador', 'profissional') then recusa := 'sem_permissao'; end if;
  -- Interruptor por perfil: desligado, a tela não existe para ele (404), sem ler o caso.
  if recusa is null and not exists (select 1 from identidade.configuracao_sistema c
      where c.chave = 'ffcm.telas.ficha.perfis' and jsonb_typeof(c.valor) = 'array' and c.valor ? perfil) then
    return '{"erro":{"codigo":"indisponivel"}}';
  end if;
  if recusa is null then
    vinculado := exists (select 1 from cadastro.acesso_paciente a
      where a.paciente_id = paciente and a.usuario_id = ator and a.revogada_em is null);
    if not exists (select 1 from cadastro.paciente p where p.id = paciente)
      or (perfil = 'profissional' and not vinculado) then
      recusa := 'sem_permissao';
    end if;
  end if;
  if recusa is not null then
    -- Recusa do caso: um evento, sem identificar o caso (como Etapas e a Ficha da equipe).
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, p_operacao, 'paciente', null, 'negado', p_request_id);
    return jsonb_build_object('erro', jsonb_build_object('codigo', recusa));
  end if;

  -- A leitura de edição (situação) é da Administradora; na primeira dobra só ela a recebe.
  if p_operacao = 'api.tela_ficha' and perfil = 'administrador' then p_blocos := p_blocos || 'situacao'::text; end if;
  foreach b in array p_blocos loop
    -- Bloco que falha não derruba os outros: o subbloco desfaz só a parte dele (leitura e
    -- evento). `sem_permissao` só vem da regra explícita do bloco; qualquer exceção é `erro`.
    if b = any(desligados) then
      blocos := blocos || jsonb_build_object(b, '{"estado":"indisponivel"}'::jsonb);
      continue;
    end if;
    begin
      blocos := blocos || jsonb_build_object(b, operacao.tela_ficha_bloco(b, ator, perfil, paciente, vinculado, p_request_id));
    exception when others then
      blocos := blocos || jsonb_build_object(b, '{"estado":"erro"}'::jsonb);
    end;
  end loop;

  return jsonb_build_object('paciente_id', paciente, 'perfil', perfil,
    'gere_caso', perfil = 'profissional' and exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator),
    'cabecalho', (select jsonb_build_object('nome', p.nome_cifrado, 'nome_preferencia', p.nome_preferencia_cifrado,
      'situacao', case when perfil = 'administrador' then (select a.situacao from cadastro.acompanhamento_caso a
        where a.paciente_id = p.id order by a.versao desc limit 1) end)
      from cadastro.paciente p where p.id = paciente),
    'blocos', blocos);
end $$;
revoke all on function operacao.tela_ficha_montar(uuid, uuid, jsonb, text, text[]) from public, anon, authenticated, service_role;

create function api.tela_ficha(p_sessao_id uuid, p_request_id uuid, p_comando jsonb) returns jsonb
language sql security definer set search_path = '' set row_security = on as $$
  select operacao.tela_ficha_montar(p_sessao_id, p_request_id, p_comando, 'api.tela_ficha',
    array['retrato', 'etapa', 'andamento', 'pendencias', 'linha_tempo', 'documentos']);
$$;

create function api.tela_ficha_blocos(p_sessao_id uuid, p_request_id uuid, p_comando jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare nomes text[];
begin
  if jsonb_typeof(p_comando#>'{entrada,nomes}') is distinct from 'array'
    or jsonb_array_length(p_comando#>'{entrada,nomes}') not between 1 and 5
    or exists (select 1 from jsonb_array_elements(p_comando#>'{entrada,nomes}') n
      where jsonb_typeof(n) <> 'string' or n #>> '{}' not in ('plano', 'rede', 'tarefas', 'anamnese', 'relatos'))
    or (select count(distinct n) from jsonb_array_elements_text(p_comando#>'{entrada,nomes}') n)
      <> jsonb_array_length(p_comando#>'{entrada,nomes}') then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  select array_agg(n) into nomes from jsonb_array_elements_text(p_comando#>'{entrada,nomes}') n;
  return operacao.tela_ficha_montar(p_sessao_id, p_request_id, p_comando, 'api.tela_ficha_blocos', nomes);
end $$;

revoke all on function api.tela_ficha(uuid, uuid, jsonb), api.tela_ficha_blocos(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function api.tela_ficha(uuid, uuid, jsonb), api.tela_ficha_blocos(uuid, uuid, jsonb) to authenticated;

reset role;
revoke create on schema api, operacao from ffcmapp_tela_ficha_owner;
revoke ffcmapp_tela_ficha_owner from current_user;
do $$
declare papel text;
begin
  foreach papel in array current_setting('ffcmapp.tela_ficha_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
