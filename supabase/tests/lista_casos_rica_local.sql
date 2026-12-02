\ir leituras_carteira_redesign_local.sql
\ir ../migrations/20261126120000_realizacao_compromisso.sql
\ir ../migrations/20261202213000_lista_casos_rica.sql

begin;
do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sessao_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  novo uuid := gen_random_uuid();
  objetivo uuid := gen_random_uuid();
  tarefa uuid := gen_random_uuid();
  diario uuid := gen_random_uuid();
  contato_em constant timestamptz := '2026-11-30T14:00:00Z';
  envelope jsonb := public.acessos_envelope_fixture();
  acao_lista constant text := 'api.enriquecer_lista_casos';
  req uuid;
  sessao uuid;
  conta record;
  transporte jsonb;
  resposta jsonb;
  papel text;
  sujeito text;
  evento_auditoria uuid := gen_random_uuid();
  assinada jsonb;
begin
  foreach papel in array array['anon', 'service_role'] loop
    if has_function_privilege(papel, 'api.enriquecer_lista_casos(jsonb)', 'EXECUTE') then
      raise exception 'EXECUTE_PRIVILEGIADO_INDEVIDO: %', papel;
    end if;
  end loop;
  if has_column_privilege('authenticated', 'cadastro.paciente', 'codigo_caso', 'SELECT')
    or has_column_privilege('authenticated', 'cadastro.objetivo_cuidado_versao', 'conteudo_cifrado', 'SELECT') then
    raise exception 'LEITURA_DIRETA_INDEVIDA';
  end if;

  insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id) values (novo, envelope, admin);
  if (select count(distinct codigo_caso) from cadastro.paciente where id in(caso_a, caso_b, novo)) <> 3 then
    raise exception 'CODIGO_REPETIDO_OU_AUSENTE_NO_BACKFILL';
  end if;
  insert into cadastro.objetivo_cuidado(id, paciente_id) values (objetivo, caso_a);
  insert into cadastro.objetivo_cuidado_versao(id, objetivo_id, versao, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), objetivo, 1, envelope, admin);
  insert into cadastro.tarefa_cuidado(id, paciente_id) values (tarefa, caso_a);
  insert into cadastro.tarefa_cuidado_versao(id, tarefa_id, versao, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), tarefa, 1, envelope, admin);
  insert into cadastro.diario_registro(id, paciente_id, tipo, autor_usuario_id, criado_em)
    values (diario, caso_a, 'evolucao_profissional', admin, contato_em);
  insert into cadastro.diario_registro_versao(id, diario_registro_id, versao, estado, audiencia, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), diario, 1, 'publicado', 'equipe', envelope, admin);
  diario := gen_random_uuid();
  insert into cadastro.diario_registro(id, paciente_id, tipo, autor_usuario_id, criado_em)
    values (diario, caso_a, 'evolucao_profissional', admin, contato_em + interval '1 day');
  insert into cadastro.diario_registro_versao(id, diario_registro_id, versao, estado, audiencia, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), diario, 1, 'rascunho', 'equipe', envelope, admin);

  select subject_google into strict sujeito from identidade.concessao_equipe
    where usuario_id = admin and estado = 'vinculada';
  insert into identidade.agenda_google_vinculo_paciente(usuario_id, subject_google, evento_id, paciente_id)
    values (admin, sujeito, 'fixture_realizado', caso_b), (admin, sujeito, 'fixture_agendado', caso_b);
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (evento_auditoria, admin, 'api.registrar_realizacao_compromisso', 'agenda_realizacao', 'permitido', gen_random_uuid());
  insert into cadastro.realizacao_compromisso(id, usuario_id, subject_google, evento_id, versao, situacao,
    autor_usuario_id, registrado_em, auditoria_id)
    values (gen_random_uuid(), admin, sujeito, 'fixture_realizado', 1, 'realizado', admin, contato_em, evento_auditoria);

  req := gen_random_uuid();
  perform public.acessos_claims_fixture(admin, sessao_admin, 'oauth');
  transporte := public.acessos_assinar_fixture(jsonb_build_object(
    'request_id', req, 'pacientes', jsonb_build_array(caso_a, caso_b, novo), 'detalhar', true
  ), acao_lista);
  set local role authenticated;
  resposta := api.enriquecer_lista_casos(transporte);
  begin
    perform api.enriquecer_lista_casos(jsonb_set(transporte, '{entrada,pacientes}', jsonb_build_array(caso_b)));
    raise exception 'ATESTE_ALTERADO_ACEITO';
  exception when insufficient_privilege then null;
  end;
  reset role;
  if jsonb_array_length(resposta->'dados') is distinct from 3
    or coalesce(resposta#>>'{dados,0,codigo}', '') !~ '^CASO-[0-9]{4,}$'
    or jsonb_array_length(resposta#>'{dados,0,objetivos}') is distinct from 1
    or jsonb_array_length(resposta#>'{dados,0,tarefas}') is distinct from 0
    or (resposta#>>'{dados,0,ultimo_contato,em}')::timestamptz is distinct from contato_em
    or resposta#>'{dados,1,ultimo_contato}' is distinct from 'null'::jsonb
    or resposta#>'{dados,1,agenda_eventos}' is distinct from '[]'::jsonb
    or (select count(*) from auditoria.evento where request_id = req and acao = 'api.enriquecer_lista_casos' and resultado = 'permitido') <> 1 then
    raise exception 'PROJECAO_ADMIN_OU_AUDITORIA_INVALIDA: %', resposta;
  end if;

  for conta in select * from acessos_contas_fixture where funcao in ('profissional', 'case_manager', 'familia') loop
    sessao := gen_random_uuid();
    insert into auth.sessions values (sessao, conta.usuario_id, null);
    perform public.acessos_claims_fixture(conta.usuario_id, sessao,
      case conta.metodo when 'interno' then 'password' else 'oauth' end);
    set local role authenticated;
    resposta := case conta.metodo when 'interno' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from conta.usuario_id::text then
      raise exception 'SESSAO_DA_FIXTURE_RECUSADA: %', conta.funcao;
    end if;
    insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values (gen_random_uuid(), caso_a, conta.usuario_id, admin, envelope);
    if conta.funcao = 'profissional' and conta.metodo = 'google_workspace' then
      select subject_google into strict sujeito from identidade.concessao_equipe
        where usuario_id = conta.usuario_id and estado = 'vinculada';
      insert into identidade.agenda_google_credencial values (conta.usuario_id, sujeito, 1);
      insert into identidade.agenda_google_vinculo_paciente(usuario_id, subject_google, evento_id, paciente_id)
        values (conta.usuario_id, sujeito, 'fixture_realizado', caso_a),
          (conta.usuario_id, sujeito, 'fixture_agendado', caso_a);
      evento_auditoria := gen_random_uuid();
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
        values (evento_auditoria, conta.usuario_id, 'api.registrar_realizacao_compromisso',
          'agenda_realizacao', 'permitido', gen_random_uuid());
      insert into cadastro.realizacao_compromisso(id, usuario_id, subject_google, evento_id, versao,
        situacao, autor_usuario_id, registrado_em, auditoria_id)
        values (gen_random_uuid(), conta.usuario_id, sujeito, 'fixture_realizado', 1, 'realizado',
          conta.usuario_id, contato_em + interval '1 hour', evento_auditoria);
    end if;

    req := gen_random_uuid();
    begin
      assinada := public.acessos_assinar_fixture(jsonb_build_object(
        'request_id', req, 'pacientes', jsonb_build_array(caso_a), 'detalhar', true
      ), acao_lista);
      set local role authenticated;
      resposta := api.enriquecer_lista_casos(assinada);
      reset role;
      if conta.funcao = 'familia' then
        if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao'
          or (select count(*) from auditoria.evento where request_id = req and acao = 'api.enriquecer_lista_casos' and resultado = 'negado') <> 1
          then raise exception 'FAMILIA_SEM_NEGATIVA_AUDITADA: %', resposta; end if;
        continue;
      end if;
    end;
    if jsonb_array_length(resposta->'dados') is distinct from 1
      or resposta#>'{dados,0,responsavel}' is distinct from 'null'::jsonb
      or jsonb_array_length(resposta#>'{dados,0,tarefas}') is distinct from 1 then
      raise exception 'PROFISSIONAL_VINCULADO_SEM_PROJECAO: %', resposta;
    end if;

    if conta.funcao = 'profissional' and conta.metodo = 'google_workspace' then
      if resposta#>>'{dados,0,ultimo_contato,tipo}' is distinct from 'compromisso'
        or resposta#>'{dados,0,agenda_eventos}' is distinct from '["fixture_agendado"]'::jsonb
        then raise exception 'AGENDA_VINCULADA_SEM_PROJECAO: %', resposta; end if;
      delete from identidade.agenda_google_credencial where usuario_id = conta.usuario_id;
      set local role authenticated;
      resposta := api.enriquecer_lista_casos(assinada);
      reset role;
      if resposta#>>'{dados,0,ultimo_contato,tipo}' is distinct from 'diario'
        or resposta#>'{dados,0,agenda_eventos}' is distinct from '[]'::jsonb
        then raise exception 'AGENDA_DESCONECTADA_AINDA_PROJETADA: %', resposta; end if;
    end if;

    req := gen_random_uuid();
    transporte := public.acessos_assinar_fixture(jsonb_build_object(
      'request_id', req, 'pacientes', jsonb_build_array(caso_a, caso_b), 'detalhar', true
    ), acao_lista);
    set local role authenticated;
    resposta := api.enriquecer_lista_casos(transporte);
    reset role;
    if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao'
      or (select count(*) from auditoria.evento where request_id = req and acao = 'api.enriquecer_lista_casos' and resultado = 'negado') <> 1
      or exists (select 1 from auditoria.evento where request_id = req and acao = 'api.enriquecer_lista_casos' and resultado = 'permitido')
      then raise exception 'OUTRO_CASO_OU_EVENTO_INDEVIDO: %', resposta; end if;

    update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
      motivo_revogacao_cifrado = envelope, versao = versao + 1
      where paciente_id = caso_a and usuario_id = conta.usuario_id and revogada_em is null;
    set local role authenticated;
    resposta := api.enriquecer_lista_casos(assinada);
    reset role;
    if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then
      raise exception 'REVOGACAO_INEFICAZ: %', resposta;
    end if;
  end loop;
end $$;
rollback;
