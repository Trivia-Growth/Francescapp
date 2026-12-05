\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261211200000_modelos_plano.sql

begin;
create function pg_temp.pedir_modelos(sid uuid, operacao text, entrada jsonb, assinar boolean default true, outra_acao text default null)
returns jsonb language plpgsql as $$
declare
  req uuid := gen_random_uuid();
  resposta jsonb;
begin
  if assinar and operacao in ('criar','editar','arquivar') then
    entrada := public.acessos_assinar_fixture(entrada || jsonb_build_object('request_id', req),
      coalesce(outra_acao, 'api.modelos_plano.' || operacao));
  end if;
  set local role authenticated;
  resposta := api.modelos_plano(sid, req, operacao, entrada);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  negado constant text := 'sem_permissao';
  conteudo constant jsonb := '{"nome":"Programa fictício","revisado":true,
    "objetivos":[{"descricao":"Organizar rotina","area":"Coordenação","indicador":"Rotina conferida",
      "medida":{"resultadoEsperado":"Uma revisão pactuada"}}],
    "tarefas":[{"descricao":"Confirmar reunião fictícia"}]}';
  modelo_id uuid := gen_random_uuid();
  entrada jsonb := jsonb_build_object('id', modelo_id, 'modelo', conteudo);
  alvo jsonb := jsonb_build_object('id', modelo_id, 'versao', 2, 'paciente_id', caso_a);
  cm uuid;
  outro uuid;
  prof uuid;
  familia uuid;
  sid_cm uuid := gen_random_uuid();
  sid_outro uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid();
  sid_familia uuid := gen_random_uuid();
  auditoria uuid;
  objetivo uuid := gen_random_uuid();
  tarefas bigint;
  instante timestamptz := clock_timestamp();
  periodo record;
  resposta jsonb;
  membro record;
begin
  if has_table_privilege('authenticated','cadastro.modelo_plano','select,insert,update,delete')
    or has_table_privilege('service_role','cadastro.modelo_plano','select,insert,update,delete')
    or has_function_privilege('anon','api.modelos_plano(uuid,uuid,text,jsonb)','execute')
    or has_function_privilege('service_role','api.modelos_plano(uuid,uuid,text,jsonb)','execute')
    or pg_has_role('authenticated','ffcmapp_modelos_plano_owner','SET') then
    raise exception 'ACL_B6_INCORRETA';
  end if;

  insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
    values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor')
    on conflict (chave) do update set valor = excluded.valor;
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict outro from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values (gen_random_uuid(),admin,'api.editar_paciente','paciente',caso_a,'permitido',gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    values (gen_random_uuid(),caso_a,1,'ativo',cm,auditoria,admin);

  for membro in select * from (values
    (cm,sid_cm,'password',caso_a),
    (outro,sid_outro,'oauth',caso_b),
    (prof,sid_prof,'password',caso_a),
    (familia,sid_familia,'password',caso_a)
  ) as c(ator,sid,metodo,paciente) loop
    insert into auth.sessions values (membro.sid,membro.ator,null);
    insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values (gen_random_uuid(),membro.paciente,membro.ator,admin,public.acessos_envelope_fixture())
      on conflict do nothing;
    perform public.acessos_claims_fixture(membro.ator,membro.sid,membro.metodo);
    set local role authenticated;
    resposta := case
      when membro.metodo = 'password' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from membro.ator::text then raise exception 'FIXTURE_SEM_SESSAO: %', resposta; end if;
  end loop;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resposta := pg_temp.pedir_modelos(sid_admin,'listar','{}');
  if jsonb_array_length(resposta) <> 3 or exists (select 1 from jsonb_array_elements(resposta) x where x->>'revisado' <> 'false') then
    raise exception 'EXEMPLOS_DEVEM_AGUARDAR_REVISAO';
  end if;
  if pg_temp.pedir_modelos(sid_admin,'criar',entrada,false)#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_modelos(sid_admin,'criar',entrada,true,'api.modelos_plano.editar')
      #>>'{erro,codigo}' is distinct from negado then
    raise exception 'GRAVACAO_SEM_ATESTADO';
  end if;
  if pg_temp.pedir_modelos(sid_admin,'criar',entrada)->>'versao' is distinct from '1'
    or pg_temp.pedir_modelos(sid_admin,'editar',entrada || '{"versao":1}') ->> 'versao' is distinct from '2'
    or pg_temp.pedir_modelos(sid_admin,'editar',entrada || '{"versao":1}') #>> '{erro,codigo}' is distinct from 'conflito_versao' then
    raise exception 'MANUTENCAO_VERSIONADA';
  end if;
  if pg_temp.pedir_modelos(sid_admin,'rascunho',alvo)#>>'{erro,codigo}' is distinct from negado then
    raise exception 'ADMIN_SEM_VINCULO_DE_CM_APLICOU';
  end if;

  insert into cadastro.objetivo_cuidado(id,paciente_id) values (objetivo,caso_a);
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    values (gen_random_uuid(),objetivo,1,public.acessos_envelope_fixture(),cm,'interna');
  select count(*) into tarefas from cadastro.tarefa_cuidado;

  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  resposta := pg_temp.pedir_modelos(sid_cm,'rascunho',alvo);
  if resposta->'objetivos' is distinct from conteudo->'objetivos'
    or resposta->'tarefas' is distinct from conteudo->'tarefas'
    or (select count(*) from cadastro.objetivo_cuidado where paciente_id = caso_a) <> 1
    or (select count(*) from cadastro.objetivo_cuidado_versao where objetivo_id = objetivo) <> 1
    or (select count(*) from cadastro.tarefa_cuidado) <> tarefas then
    raise exception 'RASCUNHO_DEVE_SER_SOMENTE_LEITURA: %', resposta;
  end if;
  if pg_temp.pedir_modelos(sid_cm,'rascunho',alvo || (select jsonb_build_object('id', id, 'versao', versao)
    from cadastro.modelo_plano m where m.conteudo->'revisado' = 'false' limit 1))#>>'{erro,codigo}' is distinct from negado then
    raise exception 'CM_APLICOU_MODELO_PENDENTE';
  end if;
  if pg_temp.pedir_modelos(sid_cm,'criar',entrada)#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_modelos(sid_cm,'editar',entrada || '{"versao":2}')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_modelos(sid_cm,'arquivar',alvo - 'paciente_id')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_modelos(sid_cm,'rascunho',alvo || jsonb_build_object('paciente_id',caso_b))#>>'{erro,codigo}' is distinct from negado then
    raise exception 'CM_EXCEDEU_ALCADA';
  end if;

  perform public.acessos_claims_fixture(outro,sid_outro,'oauth');
  if pg_temp.pedir_modelos(sid_outro,'rascunho',alvo)#>>'{erro,codigo}' is distinct from negado then
    raise exception 'OUTRO_CM_APLICOU';
  end if;
  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  if jsonb_array_length(pg_temp.pedir_modelos(sid_prof,'listar','{}')) <> 4
    or pg_temp.pedir_modelos(sid_prof,'rascunho',alvo)#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_modelos(sid_prof,'editar',entrada || '{"versao":2}')#>>'{erro,codigo}' is distinct from negado then
    raise exception 'ALCADA_PROFISSIONAL_INCORRETA';
  end if;
  if pg_temp.pedir_modelos(sid_cm,'listar','{}')#>>'{erro,codigo}' is distinct from 'nao_autenticado' then
    raise exception 'SESSAO_DIVERGENTE_ACEITA';
  end if;
  for periodo in select * from (values
    (1, instante - interval '2 days', instante - interval '1 day', false),
    (2, instante - interval '1 hour', instante + interval '1 hour', true)
  ) as j(versao, inicio, fim, vigente) loop
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values (gen_random_uuid(),admin,'api.editar_paciente','paciente',caso_a,'permitido',gen_random_uuid())
      returning id into auditoria;
    insert into cadastro.substituicao_case_manager
      (id,paciente_id,versao,responsavel_usuario_id,substituto_usuario_id,inicio,fim,motivo_cifrado,auditoria_id,registrada_por_usuario_id)
      values(gen_random_uuid(),caso_a,periodo.versao,cm,prof,periodo.inicio,periodo.fim,
        public.acessos_envelope_fixture(),auditoria,admin);
    resposta := pg_temp.pedir_modelos(sid_prof,'rascunho',alvo);
    if periodo.vigente and resposta->'objetivos' is distinct from conteudo->'objetivos'
      or not periodo.vigente and resposta#>>'{erro,codigo}' is distinct from negado then
      raise exception 'VIGENCIA_DA_SUBSTITUICAO_IGNORADA';
    end if;
  end loop;
  perform public.acessos_claims_fixture(familia,sid_familia,'password');
  if pg_temp.pedir_modelos(sid_familia,'listar','{}')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_modelos(sid_familia,'rascunho',alvo)#>>'{erro,codigo}' is distinct from negado then
    raise exception 'FAMILIA_ACESSOU_MODELOS';
  end if;

  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = public.acessos_envelope_fixture()
    where paciente_id = caso_a and usuario_id = cm and revogada_em is null;
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  if pg_temp.pedir_modelos(sid_cm,'rascunho',alvo)#>>'{erro,codigo}' is distinct from negado then
    raise exception 'VINCULO_REVOGADO_APLICOU';
  end if;
  delete from auth.sessions where id = sid_cm;
  if pg_temp.pedir_modelos(sid_cm,'listar','{}')#>>'{erro,codigo}' is distinct from 'nao_autenticado' then
    raise exception 'SESSAO_ENCERRADA_ACEITA';
  end if;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resposta := pg_temp.pedir_modelos(sid_admin,'arquivar',alvo - 'paciente_id');
  if resposta->>'arquivado' is distinct from 'true'
    or (select count(*) from cadastro.modelo_plano where id = modelo_id) <> 3
    or (select count(*) from auditoria.evento where tipo_objeto = 'modelo_plano' and objeto_id = modelo_id) <> 3 then
    raise exception 'ARQUIVAMENTO_VERSIONADO_E_AUDITADO: %', resposta;
  end if;
  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  if jsonb_array_length(pg_temp.pedir_modelos(sid_prof,'listar','{}')) <> 3 then
    raise exception 'ARQUIVADO_APARECEU_PARA_EQUIPE';
  end if;
end $$;
rollback;
