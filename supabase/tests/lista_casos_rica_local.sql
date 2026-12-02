\ir leituras_carteira_redesign_local.sql
\ir ../migrations/20261126120000_realizacao_compromisso.sql
\ir ../migrations/20261202213000_lista_casos_rica.sql

begin;
create function pg_temp.pedir_lista(pacientes jsonb, eventos_futuros jsonb default null)
returns jsonb language plpgsql as $$
declare
  entrada jsonb := jsonb_build_object('request_id', gen_random_uuid(), 'pacientes', pacientes, 'detalhar', true);
  transporte jsonb;
  resposta jsonb;
begin
  if eventos_futuros is not null then
    entrada := entrada || jsonb_build_object('eventos_futuros', eventos_futuros);
  end if;
  transporte := public.acessos_assinar_fixture(entrada, 'api.enriquecer_lista_casos');
  set local role authenticated;
  resposta := api.enriquecer_lista_casos(transporte);
  reset role;
  return resposta;
end $$;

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
  outro_profissional uuid;
  responsavel record;
  dados_atestado jsonb;
  mac text;
  rejeitar jsonb;
  detalhar boolean;
  futuros jsonb;
  extra uuid;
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
  if (select count(distinct codigo_caso) from cadastro.paciente where id in(caso_a, caso_b, novo)) <> 3
    or (select codigo_caso from cadastro.paciente where id = novo) <>
      (select max(codigo_caso) from cadastro.paciente) then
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

  select usuario_id, operacao_id, nome_cifrado into strict responsavel from identidade.acesso_gerenciado
    where funcao = 'profissional' and metodo = 'interno' and estado = 'ativo';
  outro_profissional := responsavel.usuario_id;
  evento_auditoria := gen_random_uuid();
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (evento_auditoria, admin, 'api.editar_paciente', 'paciente', caso_a, 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), caso_a, 1, 'ativo', outro_profissional, evento_auditoria, admin);
  insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros)
    values (gen_random_uuid(), caso_a, outro_profissional, contato_em + interval '2 days',
      contato_em + interval '3 days', 'encerrado', '{}'::jsonb);
  evento_auditoria := gen_random_uuid();

  select subject_google into strict sujeito from identidade.concessao_equipe
    where usuario_id = admin and estado = 'vinculada';
  insert into identidade.agenda_google_vinculo_paciente(usuario_id, subject_google, evento_id, paciente_id)
    values (admin, sujeito, 'fixture_realizado', caso_b), (admin, sujeito, 'fixture_agendado', caso_b),
      (admin, sujeito, 'fixture_de_outro_usuario', caso_a);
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
    or resposta#>'{dados,0,responsavel}' is distinct from
      jsonb_build_object('id', responsavel.operacao_id, 'campo', 'nome', 'conteudo', responsavel.nome_cifrado)
    or (resposta#>>'{dados,0,ultimo_contato,em}')::timestamptz is distinct from contato_em
    or resposta#>'{dados,1,ultimo_contato}' is distinct from 'null'::jsonb
    or resposta#>'{dados,1,agenda_eventos}' is distinct from '[]'::jsonb
    or (select count(*) from auditoria.evento where request_id = req and acao = 'api.enriquecer_lista_casos' and resultado = 'permitido') <> 1 then
    raise exception 'PROJECAO_ADMIN_OU_AUDITORIA_INVALIDA: %', resposta;
  end if;

  set local role authenticated;
  resposta := api.enriquecer_lista_casos(transporte);
  reset role;
  if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or (select count(*) from auditoria.evento e where e.request_id = req and e.acao = acao_lista and e.resultado = 'permitido') <> 1
    or (select count(*) from auditoria.evento e where e.request_id = req and e.acao = acao_lista and e.resultado = 'negado') <> 1 then
    raise exception 'REUTILIZACAO_NAO_RECUSADA_E_AUDITADA';
  end if;

  foreach detalhar in array array[true, false] loop
    select jsonb_agg(gen_random_uuid()) into rejeitar
      from generate_series(1, case when detalhar then 21 else 51 end);
    foreach rejeitar in array array[rejeitar, jsonb_build_array(caso_a, caso_a)] loop
      req := gen_random_uuid();
      transporte := public.acessos_assinar_fixture(jsonb_build_object(
        'request_id', req, 'pacientes', rejeitar, 'detalhar', detalhar
      ), acao_lista);
      set local role authenticated;
      begin
        perform api.enriquecer_lista_casos(transporte);
        raise exception 'LOTE_INVALIDO_ACEITO';
      exception when insufficient_privilege then null;
      end;
      reset role;
      if exists (select 1 from auditoria.evento where request_id = req and resultado = 'permitido') then
        raise exception 'LOTE_INVALIDO_AUDITADO_COMO_LEITURA';
      end if;
    end loop;
  end loop;

  req := gen_random_uuid();
  transporte := public.acessos_assinar_fixture(jsonb_build_object(
    'request_id', req, 'pacientes', jsonb_build_array(caso_a), 'detalhar', true
  ), acao_lista);
  -- O MAC também é válido para o intervalo vencido, para isolar a validade temporal.
  dados_atestado := (transporte->>'dados_canonicos')::jsonb || jsonb_build_object(
    'emitido_em', clock_timestamp() - interval '25 seconds', 'expira_em', clock_timestamp() - interval '1 second'
  );
  mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:' || dados_atestado::text,
    'UTF8'), decode(repeat('42', 32), 'hex'), 'sha256'), 'base64'), '+/', '-_'), '=');
  transporte := jsonb_set(jsonb_set(transporte, '{dados_canonicos}', to_jsonb(dados_atestado::text)),
    '{entrada,atestado}', dados_atestado || jsonb_build_object('mac', mac));
  set local role authenticated;
  begin
    perform api.enriquecer_lista_casos(transporte);
    raise exception 'ATESTE_EXPIRADO_ACEITO';
  exception when insufficient_privilege then null;
  end;
  reset role;
  if exists (select 1 from auditoria.evento where request_id = req and resultado = 'permitido') then
    raise exception 'ATESTE_EXPIRADO_AUDITADO_COMO_LEITURA';
  end if;

  update public.usuario set ativo = false where id = admin;
  resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a));
  if resposta#>>'{erro,codigo}' is distinct from 'nao_autenticado' then
    raise exception 'ADMIN_INATIVO_ACESSOU_LISTA';
  end if;
  update public.usuario set ativo = true where id = admin;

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
      insert into identidade.agenda_google_vinculo_paciente(usuario_id, subject_google, evento_id, paciente_id, retirado_em)
        values (conta.usuario_id, sujeito, 'fixture_retirado', caso_a, clock_timestamp() + interval '1 second');
      insert into identidade.agenda_google_vinculo_paciente(usuario_id, subject_google, evento_id, paciente_id)
        select conta.usuario_id, sujeito, 'futuro_' || n, caso_a from generate_series(1, 50) n
        union all
        select conta.usuario_id, sujeito, 'passado_' || n, caso_a from generate_series(1, 55) n;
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
        or resposta#>>'{dados,0,agenda_requer_consulta}' is distinct from 'true'
        or resposta#>'{dados,0,agenda_eventos}' is distinct from '[]'::jsonb
        then raise exception 'AGENDA_VINCULADA_SEM_PROJECAO: %', resposta; end if;
      resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a),
        '["fixture_agendado", "fixture_retirado", "fixture_de_outro_usuario"]');
      if resposta#>'{dados,0,agenda_eventos}' is distinct from '["fixture_agendado"]'::jsonb
        or resposta#>>'{dados,0,agenda_indisponivel}' is distinct from 'false' then
        raise exception 'VINCULO_RETIRADO_ALHEIO_OU_PASSADO_CONTABILIZADO';
      end if;
      select jsonb_agg('futuro_' || n) into futuros from generate_series(1, 50) n;
      resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a), futuros);
      if jsonb_array_length(resposta#>'{dados,0,agenda_eventos}') is distinct from 50
        or resposta#>>'{dados,0,agenda_indisponivel}' is distinct from 'false' then
        raise exception 'TETO_50_REJEITOU_LOTE_VALIDO';
      end if;
      resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a), futuros || '["fixture_agendado"]'::jsonb);
      if resposta#>>'{dados,0,agenda_indisponivel}' is distinct from 'true'
        or resposta#>'{dados,0,agenda_eventos}' is distinct from '[]'::jsonb then
        raise exception 'TETO_50_FABRICOU_AUSENCIA';
      end if;
      delete from identidade.agenda_google_credencial where usuario_id = conta.usuario_id;
      resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a), futuros);
      if resposta#>>'{dados,0,ultimo_contato,tipo}' is distinct from 'diario'
        or resposta#>'{dados,0,agenda_eventos}' is distinct from '[]'::jsonb then
        raise exception 'AGENDA_DESCONECTADA_OU_TURNO_DE_OUTRO_PROFISSIONAL: %', resposta;
      end if;
      -- Isola pressão de volume da tarefa da matriz dos demais perfis.
      begin
        with novas as (
          insert into cadastro.tarefa_cuidado(id, paciente_id)
            select gen_random_uuid(), caso_a from generate_series(1, 400) returning id
        )
        insert into cadastro.tarefa_cuidado_versao(id, tarefa_id, versao, conteudo_cifrado, criado_por_usuario_id)
          select gen_random_uuid(), id, 1, envelope, admin from novas;
        resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a));
        if resposta#>>'{erro,codigo}' is distinct from 'servico_indisponivel' then
          raise exception 'TETO_400_TAREFAS_INEFICAZ';
        end if;
        raise exception using errcode = 'PZ080', message = 'REVERTER_PRESSAO_TESTE';
      exception when sqlstate 'PZ080' then null;
      end;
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
    resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a));
    if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then
      raise exception 'REVOGACAO_INEFICAZ: %', resposta;
    end if;
  end loop;
  perform public.acessos_claims_fixture(admin, sessao_admin, 'oauth');
  with novos as (
    insert into cadastro.objetivo_cuidado(id, paciente_id)
      select gen_random_uuid(), caso_a from generate_series(1, 399) returning id
  )
  insert into cadastro.objetivo_cuidado_versao(id, objetivo_id, versao, conteudo_cifrado, criado_por_usuario_id)
    select gen_random_uuid(), id, 1, envelope, admin from novos;
  resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a));
  if jsonb_array_length(resposta#>'{dados,0,objetivos}') is distinct from 400 then
    raise exception 'TETO_400_REJEITOU_LOTE_VALIDO';
  end if;
  extra := gen_random_uuid();
  insert into cadastro.objetivo_cuidado(id, paciente_id) values (extra, caso_a);
  insert into cadastro.objetivo_cuidado_versao(id, objetivo_id, versao, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), extra, 1, envelope, admin);
  resposta := pg_temp.pedir_lista(jsonb_build_array(caso_a));
  if resposta#>>'{erro,codigo}' is distinct from 'servico_indisponivel' then
    raise exception 'TETO_400_OBJETIVOS_INEFICAZ';
  end if;
end $$;
rollback;
