-- J11 · FR-109. Prova SQL com dados e JWTs fictícios: pacote só publicável e só do caso,
-- publicação bloqueada sem revisão do CM, família lê só o publicado e recebe o aviso (J8).
\ir acompanhamento_familia_local.sql
\ir ../migrations/20261202220000_registro_turno_compartilhado.sql
\ir ../migrations/20261126300000_avisos_no_app.sql
\ir ../migrations/20261128100000_configuracao_sistema_faixa.sql
\ir ../migrations/20261202210000_etapas_e_andamento.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261208100000_central_atencao.sql
\ir ../migrations/20261208200000_avisos_familia.sql
\ir ../migrations/20261213200000_relatorio_mensal_familia.sql
\ir ../migrations/20261214100000_relatorio_mensal_objetivo_vigente_no_mes.sql
\ir ../migrations/20261215500000_relatorio_mensal_data_do_atendimento.sql

begin;
create function pg_temp.pedir(sid uuid, operacao text, entrada jsonb)
returns jsonb language plpgsql as $$
declare
  req uuid := gen_random_uuid();
  resposta jsonb;
begin
  if operacao in ('gerar', 'revisar', 'publicar') then
    entrada := public.acessos_assinar_fixture(entrada || jsonb_build_object('request_id', req),
      'api.relatorio_mensal.' || operacao);
  end if;
  set local role authenticated;
  resposta := api.relatorio_mensal_familia(sid, req, operacao, entrada);
  reset role;
  return resposta;
end $$;

-- Admite uma sessão nova para a conta e deixa os claims dela ativos.
create function pg_temp.entrar(ator uuid, metodo text, familiar boolean default false)
returns uuid language plpgsql as $$
declare
  sid uuid := gen_random_uuid();
  resposta jsonb;
begin
  insert into auth.sessions values (sid, ator, null);
  perform public.acessos_claims_fixture(ator, sid, metodo);
  set local role authenticated;
  resposta := case when metodo = 'password' then api.admitir_sessao_interna_nativa(gen_random_uuid())
    else api.admitir_sessao_nativa(gen_random_uuid()) end;
  reset role;
  if resposta#>>'{usuario,id}' is distinct from ator::text then raise exception 'FIXTURE_SEM_SESSAO: %', resposta; end if;
  return sid;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  mes date := date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date;
  meio_do_mes timestamptz := (date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')
    + interval '2 hours') at time zone 'America/Sao_Paulo';
  envelope jsonb := public.acessos_envelope_fixture();
  cm uuid; outro_cm uuid; prof uuid; familia uuid;
  sid_cm uuid; sid_outro uuid; sid_prof uuid; sid_familia uuid; sid_admin uuid;
  alvo jsonb;
  gerar jsonb;
  evo_familia uuid := gen_random_uuid();
  evo_equipe uuid := gen_random_uuid();
  evo_retificada uuid := gen_random_uuid();
  evo_rascunho uuid := gen_random_uuid();
  evo_outro_caso uuid := gen_random_uuid();
  evo_mes_anterior uuid := gen_random_uuid();
  evo_registrada_no_mes_seguinte uuid := gen_random_uuid();
  evo_atendida_no_mes_anterior uuid := gen_random_uuid();
  relato_da_mae uuid := gen_random_uuid();
  retorno_a_mae uuid := gen_random_uuid();
  turno_compartilhado uuid := gen_random_uuid();
  turno_interno uuid := gen_random_uuid();
  recado uuid := gen_random_uuid();
  recado_oculto uuid := gen_random_uuid();
  obj_publico uuid := gen_random_uuid();
  obj_retirado uuid := gen_random_uuid();
  obj_interno uuid := gen_random_uuid();
  obj_outro_caso uuid := gen_random_uuid();
  mes_anterior date;
  fim_mes_anterior timestamptz;
  obj_revisado_antes uuid := gen_random_uuid();
  obj_revisado_no_ultimo_instante uuid := gen_random_uuid();
  obj_revisado_no_dia_seguinte uuid := gen_random_uuid();
  obj_revisado_depois_do_fim uuid := gen_random_uuid();
  obj_despublicado_no_mes uuid := gen_random_uuid();
  obj_despublicado_depois uuid := gen_random_uuid();
  obj_publicado_depois uuid := gen_random_uuid();
  auditoria uuid;
  relatorio uuid;
  resposta jsonb;
  pacote jsonb;
  ids text;
  tabela text;
begin
  -- ACL: nada direto para os papéis da aplicação; nada clínico restrito para o dono.
  if has_table_privilege('authenticated', 'cadastro.relatorio_mensal_familia_versao', 'select,insert,update,delete')
    or has_table_privilege('authenticated', 'cadastro.relatorio_mensal_familia', 'select,insert,update,delete')
    or has_table_privilege('service_role', 'cadastro.relatorio_mensal_familia_versao', 'select,insert,update,delete')
    or has_table_privilege('ffcmapp_relatorio_mensal_owner', 'cadastro.relatorio_mensal_familia_versao', 'update,delete')
    or has_function_privilege('anon', 'api.relatorio_mensal_familia(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.relatorio_mensal_familia(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.pacote_relatorio_mensal(uuid,date)', 'execute')
    or has_function_privilege('authenticated', 'operacao.relatorios_mensais_publicados(uuid)', 'execute')
    or not has_function_privilege('ffcmapp_portal_familia_owner', 'operacao.relatorios_mensais_publicados(uuid)', 'execute')
    or has_function_privilege('ffcmapp_portal_familia_owner', 'operacao.pacote_relatorio_mensal(uuid,date)', 'execute')
    or pg_has_role('authenticated', 'ffcmapp_relatorio_mensal_owner', 'SET')
    or has_schema_privilege('ffcmapp_relatorio_mensal_owner', 'cadastro', 'CREATE')
  then raise exception 'ACL_J11_INCORRETA'; end if;
  foreach tabela in array array['cadastro.anamnese_versao', 'cadastro.saude_versao', 'cadastro.plano_crise_versao',
    'cadastro.contexto_cuidado_versao', 'cadastro.documento_caso_versao',
    'cadastro.turno_plantao_versao', 'cadastro.ficha_plantao_rascunho', 'cadastro.turno_ocorrencia_versao',
    'cadastro.audio_transcricao'] loop
    if to_regclass(tabela) is not null
      and has_any_column_privilege('ffcmapp_relatorio_mensal_owner', tabela, 'select') then
      raise exception 'DONO_J11_LE_CONTEUDO_RESTRITO: %', tabela;
    end if;
  end loop;
  if has_column_privilege('ffcmapp_relatorio_mensal_owner', 'cadastro.turno_registro', 'descricao', 'select')
    and exists (select 1 from pg_policies where tablename = 'turno_registro'
      and 'ffcmapp_relatorio_mensal_owner' = any(roles) and qual not like '%compartilhar_com_familia%') then
    raise exception 'TURNO_NAO_COMPARTILHADO_LEGIVEL';
  end if;

  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict outro_cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';

  for alvo in select jsonb_build_object('caso', c.caso, 'responsavel', c.responsavel)
      from (values (caso_a, cm), (caso_b, outro_cm)) c(caso, responsavel) loop
    insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', (alvo->>'caso')::uuid, 'permitido',
        gen_random_uuid()) returning id into auditoria;
    insert into cadastro.acompanhamento_caso (id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
      select gen_random_uuid(), (alvo->>'caso')::uuid, coalesce((select max(h.versao) from cadastro.acompanhamento_caso h
        where h.paciente_id = (alvo->>'caso')::uuid), 0) + 1, 'ativo', (alvo->>'responsavel')::uuid, auditoria, admin;
  end loop;
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso_a, cm, admin, envelope), (gen_random_uuid(), caso_a, prof, admin, envelope),
      (gen_random_uuid(), caso_a, familia, admin, envelope), (gen_random_uuid(), caso_b, outro_cm, admin, envelope);

  sid_outro := pg_temp.entrar(outro_cm, 'oauth');
  sid_prof := pg_temp.entrar(prof, 'password');
  sid_familia := pg_temp.entrar(familia, 'password');
  sid_cm := pg_temp.entrar(cm, 'password');
  alvo := jsonb_build_object('paciente_id', caso_a);

  -- Interruptor desligado: o domínio não existe.
  if pg_temp.pedir(sid_cm, 'listar', alvo)#>>'{erro,codigo}' is distinct from 'nao_encontrado' then
    raise exception 'FLAG_DESLIGADA_RESPONDEU';
  end if;
  update identidade.configuracao_sistema set valor = 'true'
    where chave in ('ffcm.relatorio_mensal.ativo', 'ffcm.portal_familia.ativo', 'ffcm.diario.ativo',
      'ffcm.turno.ativo');
  insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
    values (gen_random_uuid(), 'ffcm.plano.ativo', 'true', 'booleano', 'Plano fictício', 'servidor')
    on conflict (chave) do update set valor = excluded.valor;
  mes_anterior := (mes - interval '1 month')::date;

  -- Lembretes do início do mês: só os casos em que o ator é o CM vigente.
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  resposta := pg_temp.pedir(sid_cm, 'lembretes', '{}');
  if jsonb_array_length(resposta) <> 1 or resposta#>>'{0,caso,paciente_id}' <> caso_a::text
    or resposta#>>'{0,competencia}' <> mes_anterior::text or resposta->0->'estado' <> 'null'::jsonb then
    raise exception 'LEMBRETE_DO_CM: %', resposta;
  end if;
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  if pg_temp.pedir(sid_prof, 'lembretes', '{}') is distinct from '[]'::jsonb then
    raise exception 'LEMBRETE_PARA_PROFISSIONAL_NAO_CM';
  end if;
  perform public.acessos_claims_fixture(outro_cm, sid_outro, 'oauth');
  resposta := pg_temp.pedir(sid_outro, 'lembretes', '{}');
  if jsonb_array_length(resposta) <> 1 or resposta#>>'{0,caso,paciente_id}' <> caso_b::text then
    raise exception 'LEMBRETE_DE_OUTRO_CM: %', resposta;
  end if;
  perform public.acessos_claims_fixture(familia, sid_familia, 'password');
  if pg_temp.pedir(sid_familia, 'lembretes', '{}')#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'LEMBRETE_PARA_FAMILIA';
  end if;

  -- Objetivos: só a versão vigente pública entra no pacote.
  insert into cadastro.objetivo_cuidado (id, paciente_id) values
    (obj_publico, caso_a), (obj_retirado, caso_a), (obj_interno, caso_a), (obj_outro_caso, caso_b);
  insert into cadastro.objetivo_cuidado_versao
    (id, objetivo_id, versao, versao_esperada, conteudo_cifrado, criado_por_usuario_id, visibilidade) values
    (gen_random_uuid(), obj_publico, 1, null, envelope, cm, 'publica'),
    (gen_random_uuid(), obj_retirado, 1, null, envelope, cm, 'publica'),
    (gen_random_uuid(), obj_retirado, 2, 1, envelope, cm, 'interna'),
    (gen_random_uuid(), obj_interno, 1, null, envelope, cm, 'interna'),
    (gen_random_uuid(), obj_outro_caso, 1, null, envelope, outro_cm, 'publica');

  -- Fontes do mês. Só A, o turno compartilhado e o recado visível são publicáveis.
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id, criado_em) values
    (evo_familia, caso_a, 'evolucao_profissional', cm, meio_do_mes),
    (evo_equipe, caso_a, 'evolucao_profissional', cm, meio_do_mes),
    (evo_retificada, caso_a, 'evolucao_profissional', cm, meio_do_mes),
    (evo_rascunho, caso_a, 'evolucao_profissional', cm, meio_do_mes),
    (evo_outro_caso, caso_b, 'evolucao_profissional', outro_cm, meio_do_mes),
    (evo_mes_anterior, caso_a, 'evolucao_profissional', cm, meio_do_mes - interval '40 days'),
    (relato_da_mae, caso_a, 'relato_familiar', familia, meio_do_mes),
    (retorno_a_mae, caso_a, 'evolucao_profissional', cm, meio_do_mes);
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, versao_esperada, estado, audiencia, conteudo_cifrado, justificativa_cifrada,
     criado_por_usuario_id) values
    (gen_random_uuid(), evo_familia, 1, null, 'publicado', 'equipe_e_familia', envelope, null, cm),
    (gen_random_uuid(), evo_equipe, 1, null, 'publicado', 'equipe', envelope, null, cm),
    (gen_random_uuid(), evo_retificada, 1, null, 'publicado', 'equipe_e_familia', envelope, null, cm),
    (gen_random_uuid(), evo_retificada, 2, 1, 'retificado', 'equipe', envelope, envelope, cm),
    (gen_random_uuid(), evo_rascunho, 1, null, 'rascunho', 'equipe_e_familia', envelope, null, cm),
    (gen_random_uuid(), evo_outro_caso, 1, null, 'publicado', 'equipe_e_familia', envelope, null, outro_cm),
    (gen_random_uuid(), evo_mes_anterior, 1, null, 'publicado', 'equipe_e_familia', envelope, null, cm),
    (gen_random_uuid(), relato_da_mae, 1, null, 'publicado', 'equipe', envelope, null, familia);
  -- Retorno a um relato: o Diário o mostra só ao autor; não pode chegar aos outros familiares.
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, responde_registro_id, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), retorno_a_mae, 1, 'publicado', 'equipe_e_familia', relato_da_mae, envelope, cm);
  insert into cadastro.turno (id, paciente_id, profissional_usuario_id, aberto_em, encerrado_em, situacao, parametros) values
    (turno_compartilhado, caso_a, prof, meio_do_mes, meio_do_mes + interval '1 hour', 'encerrado', '{}'),
    (turno_interno, caso_a, prof, meio_do_mes + interval '2 hours', meio_do_mes + interval '3 hours', 'encerrado', '{}');
  insert into cadastro.turno_registro (turno_id, tipo_atividade, descricao, compartilhar_com_familia, versao, digest_comando, comando_id) values
    (turno_compartilhado, 'atendimento', envelope, true, 1, repeat('a', 43), gen_random_uuid()),
    (turno_interno, 'reuniao_interna', envelope, false, 1, repeat('b', 43), gen_random_uuid());
  insert into cadastro.portal_familia_publicacao (id, paciente_id, revisao_id, versao, autor_id, tipo, visivel, publicado_em, conteudo) values
    (recado, caso_a, gen_random_uuid(), 1, cm, 'recado', true, meio_do_mes, envelope),
    (recado_oculto, caso_a, gen_random_uuid(), 1, cm, 'recado', false, meio_do_mes, envelope);

  -- Pacote: só o publicável do caso pedido, só no mês pedido.
  alvo := jsonb_build_object('paciente_id', caso_a, 'competencia', mes);
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  pacote := pg_temp.pedir(sid_cm, 'pacote', alvo);
  ids := pacote::text;
  if jsonb_array_length(pacote->'evolucoes') <> 1 or pacote#>>'{evolucoes,0,diario_registro_id}' <> evo_familia::text
    or jsonb_array_length(pacote->'turnos') <> 1 or pacote#>>'{turnos,0,turno_id}' <> turno_compartilhado::text
    or jsonb_array_length(pacote->'publicacoes') <> 1 or pacote#>>'{publicacoes,0,id}' <> recado::text
    or position(evo_equipe::text in ids) > 0 or position(evo_retificada::text in ids) > 0
    or position(evo_rascunho::text in ids) > 0 or position(evo_outro_caso::text in ids) > 0
    or position(evo_mes_anterior::text in ids) > 0 or position(turno_interno::text in ids) > 0
    or position(retorno_a_mae::text in ids) > 0 or position(relato_da_mae::text in ids) > 0
    or position(recado_oculto::text in ids) > 0
    or jsonb_array_length(pacote->'objetivos') <> 1 or pacote#>>'{objetivos,0,objetivo_id}' <> obj_publico::text
    or position(obj_retirado::text in ids) > 0 or position(obj_interno::text in ids) > 0
    or position(obj_outro_caso::text in ids) > 0 then
    raise exception 'PACOTE_FORA_DO_PUBLICAVEL: %', pacote;
  end if;
  -- Item 35, A3: a evolução pertence ao mês pelo DIA DO ATENDIMENTO (`aconteceu_em`), não
  -- pelo dia em que foi registrada. Atendimento do último dia registrado no mês seguinte entra;
  -- atendimento do mês anterior registrado no mês não entra (vai para o mês dele).
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id, criado_em) values
    (evo_registrada_no_mes_seguinte, caso_a, 'evolucao_profissional', cm,
      ((mes + interval '1 month')::timestamp + interval '9 hours') at time zone 'America/Sao_Paulo'),
    (evo_atendida_no_mes_anterior, caso_a, 'evolucao_profissional', cm,
      (mes::timestamp + interval '9 hours') at time zone 'America/Sao_Paulo');
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, aconteceu_em, conteudo_cifrado, criado_por_usuario_id) values
    (gen_random_uuid(), evo_registrada_no_mes_seguinte, 1, 'publicado', 'equipe_e_familia',
      (mes + interval '1 month' - interval '1 day')::date, envelope, cm),
    (gen_random_uuid(), evo_atendida_no_mes_anterior, 1, 'publicado', 'equipe_e_familia',
      (mes - interval '1 day')::date, envelope, cm);
  ids := pg_temp.pedir(sid_cm, 'pacote', alvo)#>>'{evolucoes}';
  if position(evo_registrada_no_mes_seguinte::text in ids) = 0
    or position(evo_atendida_no_mes_anterior::text in ids) > 0
    or position(evo_familia::text in ids) = 0 then
    raise exception 'EVOLUCAO_NO_MES_DO_REGISTRO: %', ids;
  end if;
  ids := pg_temp.pedir(sid_cm, 'pacote',
    jsonb_build_object('paciente_id', caso_a, 'competencia', mes_anterior))#>>'{evolucoes}';
  if position(evo_atendida_no_mes_anterior::text in ids) = 0
    or position(evo_registrada_no_mes_seguinte::text in ids) > 0 then
    raise exception 'EVOLUCAO_FORA_DO_MES_DO_ATENDIMENTO: %', ids;
  end if;
  -- Objetivo vigente no FIM do mês de competência (São Paulo), não a versão mais recente.
  fim_mes_anterior := mes::timestamp at time zone 'America/Sao_Paulo';
  insert into cadastro.objetivo_cuidado (id, paciente_id) values
    (obj_revisado_antes, caso_a), (obj_revisado_no_ultimo_instante, caso_a), (obj_revisado_no_dia_seguinte, caso_a),
    (obj_revisado_depois_do_fim, caso_a), (obj_despublicado_no_mes, caso_a), (obj_despublicado_depois, caso_a),
    (obj_publicado_depois, caso_a);
  insert into cadastro.objetivo_cuidado_versao
    (id, objetivo_id, versao, versao_esperada, conteudo_cifrado, criado_por_usuario_id, visibilidade, criado_em) values
    ('45000000-0000-4000-8000-000000000011', obj_revisado_antes, 1, null, envelope, cm, 'publica', fim_mes_anterior - interval '20 days'),
    ('45000000-0000-4000-8000-000000000012', obj_revisado_antes, 2, 1, envelope, cm, 'publica', fim_mes_anterior - interval '5 days'),
    ('45000000-0000-4000-8000-000000000021', obj_revisado_no_ultimo_instante, 1, null, envelope, cm, 'publica', fim_mes_anterior - interval '20 days'),
    ('45000000-0000-4000-8000-000000000022', obj_revisado_no_ultimo_instante, 2, 1, envelope, cm, 'publica', fim_mes_anterior - interval '1 millisecond'),
    ('45000000-0000-4000-8000-000000000031', obj_revisado_no_dia_seguinte, 1, null, envelope, cm, 'publica', fim_mes_anterior - interval '20 days'),
    ('45000000-0000-4000-8000-000000000032', obj_revisado_no_dia_seguinte, 2, 1, envelope, cm, 'publica', fim_mes_anterior),
    ('45000000-0000-4000-8000-000000000041', obj_revisado_depois_do_fim, 1, null, envelope, cm, 'publica', fim_mes_anterior - interval '20 days'),
    ('45000000-0000-4000-8000-000000000042', obj_revisado_depois_do_fim, 2, 1, envelope, cm, 'publica', fim_mes_anterior + interval '3 days'),
    ('45000000-0000-4000-8000-000000000051', obj_despublicado_no_mes, 1, null, envelope, cm, 'publica', fim_mes_anterior - interval '20 days'),
    ('45000000-0000-4000-8000-000000000052', obj_despublicado_no_mes, 2, 1, envelope, cm, 'interna', fim_mes_anterior - interval '2 days'),
    ('45000000-0000-4000-8000-000000000061', obj_despublicado_depois, 1, null, envelope, cm, 'publica', fim_mes_anterior - interval '20 days'),
    ('45000000-0000-4000-8000-000000000062', obj_despublicado_depois, 2, 1, envelope, cm, 'interna', fim_mes_anterior + interval '2 days'),
    ('45000000-0000-4000-8000-000000000071', obj_publicado_depois, 1, null, envelope, cm, 'publica', fim_mes_anterior + interval '1 day');
  pacote := pg_temp.pedir(sid_cm, 'pacote', jsonb_build_object('paciente_id', caso_a, 'competencia', mes_anterior));
  ids := pacote#>>'{objetivos}';
  if jsonb_array_length(pacote->'objetivos') <> 5
    or (select array_agg(o->>'registro_id' order by o->>'registro_id') from jsonb_array_elements(pacote->'objetivos') o)
      is distinct from array[
        '45000000-0000-4000-8000-000000000012', '45000000-0000-4000-8000-000000000022',
        '45000000-0000-4000-8000-000000000031', '45000000-0000-4000-8000-000000000041',
        '45000000-0000-4000-8000-000000000061']
    or position(obj_despublicado_no_mes::text in ids) > 0 or position(obj_publicado_depois::text in ids) > 0
    or position(obj_publico::text in ids) > 0 or position(obj_outro_caso::text in ids) > 0 then
    raise exception 'OBJETIVO_FORA_DA_VERSAO_VIGENTE_NO_FIM_DO_MES: %', pacote;
  end if;
  -- A família nunca monta o pacote (só lê o relatório publicado, que já passou pela revisão do CM).
  perform public.acessos_claims_fixture(familia, sid_familia, 'password');
  if pg_temp.pedir(sid_familia, 'pacote', jsonb_build_object('paciente_id', caso_a, 'competencia', mes_anterior))
      #>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'FAMILIA_MONTOU_PACOTE_DO_MES_ANTERIOR';
  end if;
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');

  update identidade.configuracao_sistema set valor = 'false'
    where chave in ('ffcm.diario.ativo', 'ffcm.turno.ativo', 'ffcm.portal_familia.ativo', 'ffcm.plano.ativo');
  pacote := pg_temp.pedir(sid_cm, 'pacote', alvo);
  if jsonb_array_length(pacote->'evolucoes') + jsonb_array_length(pacote->'turnos')
      + jsonb_array_length(pacote->'publicacoes') + jsonb_array_length(pacote->'objetivos') <> 0 then
    raise exception 'FONTE_DESLIGADA_NO_PACOTE: %', pacote;
  end if;
  update identidade.configuracao_sistema set valor = 'true'
    where chave in ('ffcm.diario.ativo', 'ffcm.turno.ativo', 'ffcm.portal_familia.ativo', 'ffcm.plano.ativo');
  if pg_temp.pedir(sid_cm, 'pacote', jsonb_build_object('paciente_id', caso_a, 'competencia', mes + interval '1 month'))
      #>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.pedir(sid_cm, 'pacote', jsonb_build_object('paciente_id', caso_a, 'competencia', mes + 1))
      #>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.pedir(sid_cm, 'pacote', jsonb_build_object('paciente_id', caso_b, 'competencia', mes))
      #>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'PACOTE_ENTRADA_OU_OUTRO_CASO';
  end if;

  -- Só o CM vigente do caso monta o pacote ou grava.
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  if pg_temp.pedir(sid_prof, 'pacote', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_prof, 'listar', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_prof, 'familia', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'PROFISSIONAL_NAO_CM_ACESSOU';
  end if;
  perform public.acessos_claims_fixture(outro_cm, sid_outro, 'oauth');
  if pg_temp.pedir(sid_outro, 'pacote', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_outro, 'listar', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'CM_DE_OUTRO_CASO_ACESSOU';
  end if;
  perform public.acessos_claims_fixture(familia, sid_familia, 'password');
  if pg_temp.pedir(sid_familia, 'pacote', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_familia, 'listar', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_familia, 'familia', alvo) is distinct from '[]'::jsonb then
    raise exception 'FAMILIA_FORA_DO_PUBLICADO';
  end if;

  -- Gerar → publicar sem revisão é recusado, pela RPC e pela guarda da tabela.
  gerar := alvo || jsonb_build_object('versao', 0, 'registro_id', gen_random_uuid(), 'conteudo', envelope,
    'origem', 'compilacao', 'modelo', null, 'versao_prompt', 'compilacao-1', 'itens', 3);
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  if pg_temp.pedir(sid_prof, 'gerar', gerar)#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'PROFISSIONAL_GEROU';
  end if;
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  resposta := pg_temp.pedir(sid_cm, 'gerar', gerar);
  if resposta->>'estado' is distinct from 'rascunho' or (resposta->>'versao')::integer <> 1 then
    raise exception 'GERAR_FALHOU: %', resposta;
  end if;
  relatorio := (resposta->>'relatorio_id')::uuid;
  if pg_temp.pedir(sid_cm, 'gerar', gerar || jsonb_build_object('competencia', mes_anterior,
      'registro_id', gen_random_uuid()))->>'estado' is distinct from 'rascunho'
    or pg_temp.pedir(sid_cm, 'lembretes', '{}')#>>'{0,estado}' is distinct from 'rascunho' then
    raise exception 'LEMBRETE_NAO_ACOMPANHOU_O_RASCUNHO';
  end if;
  if pg_temp.pedir(sid_cm, 'gerar', gerar)#>>'{erro,codigo}' is distinct from 'conflito_versao'
    or pg_temp.pedir(sid_cm, 'publicar', alvo || '{"versao":1}')#>>'{erro,codigo}' is distinct from 'conflito' then
    raise exception 'PUBLICOU_SEM_REVISAO';
  end if;
  begin
    set local role ffcmapp_relatorio_mensal_owner;
    insert into cadastro.relatorio_mensal_familia_versao
      (id, relatorio_id, versao, estado, origem, conteudo_versao, autor_usuario_id, auditoria_id)
      values (gen_random_uuid(), relatorio, 2, 'publicado', 'case_manager', 1, cm, auditoria);
    raise exception 'GUARDA_ACEITOU_PUBLICACAO_SEM_REVISAO';
  exception when insufficient_privilege then
    reset role;
    get stacked diagnostics ids = message_text;
    if ids <> 'RELATORIO_PUBLICACAO_SEM_REVISAO_DO_CASE_MANAGER' then raise exception 'GUARDA_MOTIVO: %', ids; end if;
  end;

  -- Revisão: só o CM. Depois dela, publicar é aceito.
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  if pg_temp.pedir(sid_prof, 'revisar', alvo || jsonb_build_object('versao', 1, 'registro_id', gen_random_uuid(),
      'conteudo', envelope))#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'PROFISSIONAL_REVISOU';
  end if;
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  if pg_temp.pedir(sid_cm, 'revisar', alvo || jsonb_build_object('versao', 1, 'registro_id', gen_random_uuid(),
      'conteudo', envelope))->>'estado' is distinct from 'revisado'
    or pg_temp.pedir(sid_cm, 'publicar', alvo || '{"versao":1}')#>>'{erro,codigo}' is distinct from 'conflito_versao'
    or pg_temp.pedir(sid_cm, 'publicar', alvo || '{"versao":2}')->>'estado' is distinct from 'publicado'
    or pg_temp.pedir(sid_cm, 'gerar', gerar || '{"versao":3}')#>>'{erro,codigo}' is distinct from 'conflito' then
    raise exception 'REVISAR_PUBLICAR_FALHOU';
  end if;
  resposta := pg_temp.pedir(sid_cm, 'listar', jsonb_build_object('paciente_id', caso_a));
  if resposta->>'pode_gerar' is distinct from 'true' or jsonb_array_length(resposta->'relatorios') <> 2
    or resposta#>>'{relatorios,0,estado}' <> 'publicado' or resposta#>>'{relatorios,0,origem}' <> 'compilacao'
    or (resposta#>>'{relatorios,0,conteudo,versao}')::integer <> 2 then
    raise exception 'LISTA_DO_CM: %', resposta;
  end if;

  -- Família vinculada lê o publicado e recebe o aviso; outro caso continua negado.
  perform public.acessos_claims_fixture(familia, sid_familia, 'password');
  resposta := pg_temp.pedir(sid_familia, 'familia', jsonb_build_object('paciente_id', caso_a));
  if jsonb_array_length(resposta) <> 1 or (resposta#>>'{0,conteudo,versao}')::integer <> 2
    or resposta#>>'{0,relatorio_id}' <> relatorio::text then
    raise exception 'FAMILIA_SEM_PUBLICADO: %', resposta;
  end if;
  if pg_temp.pedir(sid_familia, 'familia', jsonb_build_object('paciente_id', caso_b))#>>'{erro,codigo}'
      is distinct from 'sem_permissao' then
    raise exception 'FAMILIA_LEU_OUTRO_CASO';
  end if;
  set local role authenticated;
  resposta := api.avisos_familia(sid_familia, gen_random_uuid(), caso_a);
  if not (resposta->'itens' @> jsonb_build_array(jsonb_build_object('tipo', 'relatorio_mensal',
      'origem_id', relatorio, 'versao', 3, 'lido', false))) then
    raise exception 'AVISO_J8_AUSENTE: %', resposta;
  end if;
  resposta := api.avisos_familia(sid_familia, gen_random_uuid(), caso_a, 'relatorio_mensal', relatorio, 3);
  if not (resposta->'itens' @> jsonb_build_array(jsonb_build_object('tipo', 'relatorio_mensal', 'lido', true))) then
    raise exception 'AVISO_J8_NAO_MARCOU: %', resposta;
  end if;
  reset role;

  -- Administradora sem vínculo lê a lista, mas não monta pacote nem grava.
  sid_admin := pg_temp.entrar(admin, 'oauth');
  resposta := pg_temp.pedir(sid_admin, 'listar', jsonb_build_object('paciente_id', caso_a));
  if resposta->>'pode_gerar' is distinct from 'false' or jsonb_array_length(resposta->'relatorios') <> 2
    or pg_temp.pedir(sid_admin, 'pacote', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_admin, 'revisar', alvo || jsonb_build_object('versao', 3, 'registro_id', gen_random_uuid(),
      'conteudo', envelope))#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'ADMINISTRADORA_FORA_DA_REGRA: %', resposta;
  end if;

  -- Edição depois de publicar retira do Portal até nova publicação.
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  if pg_temp.pedir(sid_cm, 'revisar', alvo || jsonb_build_object('versao', 3, 'registro_id', gen_random_uuid(),
      'conteudo', envelope))->>'estado' is distinct from 'revisado' then
    raise exception 'EDICAO_POS_PUBLICACAO';
  end if;
  perform public.acessos_claims_fixture(familia, sid_familia, 'password');
  if pg_temp.pedir(sid_familia, 'familia', jsonb_build_object('paciente_id', caso_a)) is distinct from '[]'::jsonb then
    raise exception 'EDICAO_NAO_RETIROU_DO_PORTAL';
  end if;
  set local role authenticated;
  resposta := api.avisos_familia(sid_familia, gen_random_uuid(), caso_a);
  reset role;
  if resposta->'itens' @> '[{"tipo":"relatorio_mensal"}]'::jsonb then
    raise exception 'AVISO_SOBREVIVEU_A_RETIRADA';
  end if;

  -- Revogação do vínculo do CM e da família.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope where paciente_id = caso_a and usuario_id in (cm, familia) and revogada_em is null;
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  if pg_temp.pedir(sid_cm, 'pacote', alvo)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_cm, 'publicar', alvo || '{"versao":4}')#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'CM_REVOGADO_ACESSOU';
  end if;
  perform public.acessos_claims_fixture(familia, sid_familia, 'password');
  if pg_temp.pedir(sid_familia, 'familia', jsonb_build_object('paciente_id', caso_a))#>>'{erro,codigo}'
      is distinct from 'sem_permissao' then
    raise exception 'FAMILIA_REVOGADA_LEU';
  end if;

  -- Auditoria sem conteúdo: só operação, caso e resultado.
  if exists (select 1 from auditoria.evento where acao like 'api.relatorio_mensal.%'
      and (tipo_objeto <> 'paciente' or (objeto_id is not null and objeto_id not in (caso_a, caso_b)))) then
    raise exception 'AUDITORIA_FORA_DO_FORMATO';
  end if;
  if not exists (select 1 from auditoria.evento where acao = 'api.relatorio_mensal.pacote' and resultado = 'negado') then
    raise exception 'NEGATIVA_NAO_AUDITADA';
  end if;
end $$;
rollback;
\echo 'Relatório mensal: provas SQL de pacote, revisão, publicação e audiência passaram.'
