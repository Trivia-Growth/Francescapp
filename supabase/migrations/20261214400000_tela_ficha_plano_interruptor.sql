-- bff-ficha: o bloco Plano da tela deixa de exigir a linha `ffcm.plano.ativo` no catálogo.
-- A rota do Plano decide esse interruptor só na Edge (catálogo, com o ambiente como padrão),
-- e a tela já recebe essa decisão atestada em `desligados`; exigir a linha no banco recusava
-- o bloco onde a rota o entrega (achado da prova conectada da ficha). O Andamento continua
-- exigindo, como a rota de Etapas. Nada mais muda em `operacao.tela_ficha_bloco`.
-- Reversão: reaplicar a definição de 20261214150000.
begin;
set local lock_timeout = '5s';
grant ffcmapp_tela_ficha_owner to current_user with inherit false, set true;
grant create on schema operacao to ffcmapp_tela_ficha_owner;
set local role ffcmapp_tela_ficha_owner;
create or replace function operacao.tela_ficha_bloco(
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
reset role;
revoke create on schema operacao from ffcmapp_tela_ficha_owner;
revoke ffcmapp_tela_ficha_owner from current_user;
commit;
