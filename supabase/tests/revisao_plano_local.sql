\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
-- Simula os papéis dos consumidores internos, sem instalar suas projeções.
create role ffcmapp_central_atencao_owner nologin nobypassrls;
grant usage on schema operacao to ffcmapp_central_atencao_owner;
\if :{?revisao_plano_com_j4}
create role ffcmapp_meus_casos_owner nologin nobypassrls;
grant usage on schema operacao to ffcmapp_meus_casos_owner;
\endif
\ir ../migrations/20261205800000_revisao_plano.sql

begin;
create function pg_temp.pedir_revisao(sid uuid, operacao text, entrada jsonb, assinar boolean default true)
returns jsonb language plpgsql as $$
declare
  req uuid := gen_random_uuid();
  resposta jsonb;
begin
  if assinar and operacao in ('registrar','ajustar') then
    entrada := public.acessos_assinar_fixture(entrada || jsonb_build_object('request_id', req),
      'api.revisao_plano.' || operacao);
  end if;
  set local role authenticated;
  resposta := api.revisao_plano(sid, req, operacao, entrada);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  alvo constant jsonb := jsonb_build_object('paciente_id', caso_a);
  negado constant text := 'sem_permissao';
  hoje date := (statement_timestamp() at time zone 'America/Sao_Paulo')::date;
  cm uuid;
  outro_cm uuid;
  familia uuid;
  sid_cm uuid := gen_random_uuid();
  sid_outro uuid := gen_random_uuid();
  sid_familia uuid := gen_random_uuid();
  auditoria uuid := gen_random_uuid();
  objetivo uuid := gen_random_uuid();
  objetivo_b uuid := gen_random_uuid();
  resposta jsonb;
  caso record;
  papel_j4 regrole := to_regrole('ffcmapp_meus_casos_owner');
begin
  if has_table_privilege('authenticated', 'cadastro.revisao_plano', 'select,insert,update,delete')
    or has_table_privilege('service_role', 'cadastro.cadencia_revisao_plano', 'select,insert,update,delete')
    or has_function_privilege('anon','api.revisao_plano(uuid,uuid,text,jsonb)','execute')
    or has_function_privilege('service_role','api.revisao_plano(uuid,uuid,text,jsonb)','execute')
    or has_function_privilege('authenticated','operacao.planos_vencidos(uuid[])','execute')
    or has_function_privilege('authenticated','operacao.revisoes_plano_publicadas(uuid)','execute')
    or not has_function_privilege('ffcmapp_central_atencao_owner','operacao.planos_vencidos(uuid[])','execute')
    or pg_has_role('authenticated','ffcmapp_revisao_plano_owner','SET') then
    raise exception 'ACL_J9_INCORRETA';
  end if;
  if has_function_privilege('anon','operacao.proximas_revisoes_plano(uuid[])','execute')
    or has_function_privilege('authenticated','operacao.proximas_revisoes_plano(uuid[])','execute')
    or has_function_privilege('service_role','operacao.proximas_revisoes_plano(uuid[])','execute')
    or has_function_privilege('ffcmapp_central_atencao_owner','operacao.proximas_revisoes_plano(uuid[])','execute')
    or (papel_j4 is not null and (not has_function_privilege(papel_j4,'operacao.proximas_revisoes_plano(uuid[])','execute')
      or has_function_privilege(papel_j4,'operacao.planos_vencidos(uuid[])','execute'))) then
    raise exception 'ACL_PROXIMAS_REVISOES_J4_INCORRETA';
  end if;

  insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
    values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor')
    on conflict (chave) do update set valor = excluded.valor;
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict outro_cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';

  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values (auditoria, admin, 'api.editar_paciente', 'paciente', caso_a, 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
    values (gen_random_uuid(),caso_a,1,'ativo',cm,auditoria,admin,(hoje - 31)::timestamp at time zone 'America/Sao_Paulo');
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values (gen_random_uuid(),admin,'api.editar_paciente','paciente',caso_b,'permitido',gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
    values (gen_random_uuid(),caso_b,1,'entrada',outro_cm,auditoria,admin,statement_timestamp());
  insert into cadastro.objetivo_cuidado(id,paciente_id) values (objetivo_b,caso_b);
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade,criado_em)
    values (gen_random_uuid(),objetivo_b,1,public.acessos_envelope_fixture(),outro_cm,'interna',
      (hoje - 12)::timestamp at time zone 'America/Sao_Paulo');

  for caso in select * from (values (cm,sid_cm,'password',caso_a),(outro_cm,sid_outro,'oauth',caso_b))
      as c(ator,sid,metodo,paciente) loop
    insert into auth.sessions values (caso.sid,caso.ator,null);
    insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values (gen_random_uuid(),caso.paciente,caso.ator,admin,public.acessos_envelope_fixture())
      on conflict do nothing;
    perform public.acessos_claims_fixture(caso.ator,caso.sid,caso.metodo);
    set local role authenticated;
    resposta := case when caso.metodo = 'password' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from caso.ator::text then raise exception 'FIXTURE_SEM_SESSAO'; end if;
  end loop;

  if pg_temp.pedir_revisao(sid_outro,'ajustar',alvo || '{"versao":0,"intervalo_dias":60}')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_revisao(sid_outro,'registrar',alvo || '{"versao":0}')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_revisao(sid_outro,'consultar',alvo)#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_revisao(sid_outro,'lembretes','{}') is distinct from '[]'::jsonb then
    raise exception 'CM_DE_OUTRO_CASO_ACESSOU';
  end if;

  resposta := pg_temp.pedir_revisao(sid_outro,'consultar',jsonb_build_object('paciente_id',caso_b));
  if resposta->>'proxima_revisao' is distinct from (hoje + 18)::text then
    raise exception 'PRIMEIRA_REVISAO_NAO_USOU_CRIACAO_DO_PLANO: %', resposta;
  end if;
  -- O prazo de uma reabertura nasce na transição para ativo, sem reiniciar na edição seguinte.
  for caso in select * from (values (2,'ativo',50),(3,'encerrado',18),(4,'ativo',5),(5,'ativo',3))
      as c(versao,situacao,dias) loop
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values (gen_random_uuid(),admin,'api.editar_paciente','paciente',caso_b,'permitido',gen_random_uuid())
      returning id into auditoria;
    insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
      values (gen_random_uuid(),caso_b,caso.versao,caso.situacao,outro_cm,auditoria,admin,
        (hoje - caso.dias)::timestamp at time zone 'America/Sao_Paulo');
  end loop;
  resposta := pg_temp.pedir_revisao(sid_outro,'consultar',jsonb_build_object('paciente_id',caso_b));
  if resposta->>'proxima_revisao' is distinct from (hoje + 25)::text then
    raise exception 'REABERTURA_NAO_USOU_INICIO_DO_PERIODO_ATIVO: %', resposta;
  end if;

  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  resposta := pg_temp.pedir_revisao(sid_cm,'consultar',alvo);
  if resposta->>'intervalo_dias' is distinct from '30' or resposta->>'estado' is distinct from 'vencida'
    or resposta->>'proxima_revisao' is distinct from (hoje-1)::text
    or resposta->'ultima_revisao' is distinct from 'null'::jsonb
    or resposta->>'pode_registrar' is distinct from 'true' then raise exception 'PRAZO_PADRAO: %', resposta; end if;
  resposta := pg_temp.pedir_revisao(sid_cm,'lembretes','{}');
  if jsonb_array_length(resposta) is distinct from 1 or resposta#>>'{0,caso,paciente_id}' is distinct from caso_a::text
    or resposta#>>'{0,estado}' is distinct from 'vencida' then raise exception 'LEMBRETE_DUPLICADO_OU_AUSENTE'; end if;

  set local role ffcmapp_central_atencao_owner;
  if (select array_agg(paciente_id) from operacao.planos_vencidos(array[caso_a,caso_b]))
    is distinct from array[caso_a] then raise exception 'CENTRAL_SEM_MOTIVO'; end if;
  if (select desde from operacao.planos_vencidos(array[caso_a])) is distinct from hoje then
    raise exception 'CENTRAL_DESDE_DEVE_SER_O_PRIMEIRO_DIA_VENCIDO';
  end if;
  reset role;

  if papel_j4 is not null then
    set local role ffcmapp_meus_casos_owner;
    if (select array_agg(paciente_id) from operacao.proximas_revisoes_plano(array[caso_a,caso_b]))
      is distinct from array[caso_a] then raise exception 'J4_ACESSOU_OUTRO_CASO'; end if;
    if not exists (select 1 from operacao.proximas_revisoes_plano(array[caso_a]) x
      where x.proxima_revisao = hoje - 1 and x.estado = 'vencida') then
      raise exception 'J4_SEM_PRAZO_VENCIDO';
    end if;
    if exists (select 1 from operacao.proximas_revisoes_plano(array_fill(caso_a, array[2001]))) then
      raise exception 'J4_ACEITOU_LISTA_ACIMA_DO_LIMITE';
    end if;
    reset role;
    update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.plano.ativo';
    set local role ffcmapp_meus_casos_owner;
    if exists (select 1 from operacao.proximas_revisoes_plano(array[caso_a])) then
      raise exception 'J4_IGNOROU_FLAG_DO_PLANO';
    end if;
    reset role;
    update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.plano.ativo';
  end if;

  if pg_temp.pedir_revisao(sid_cm,'registrar',alvo || '{"versao":0}',false)#>>'{erro,codigo}' is distinct from negado then
    raise exception 'RPC_DIRETA_SEM_ATESTADO';
  end if;
  resposta := pg_temp.pedir_revisao(sid_cm,'ajustar',alvo || '{"versao":0,"intervalo_dias":31}');
  if resposta->>'estado' is distinct from 'proxima' or resposta->>'proxima_revisao' is distinct from hoje::text then
    raise exception 'DIA_DO_PRAZO';
  end if;
  resposta := pg_temp.pedir_revisao(sid_cm,'ajustar',alvo || '{"versao":1,"intervalo_dias":38}');
  if resposta->>'estado' is distinct from 'proxima' then raise exception 'LIMIAR_SETE_DIAS'; end if;
  resposta := pg_temp.pedir_revisao(sid_cm,'ajustar',alvo || '{"versao":2,"intervalo_dias":39}');
  if resposta->>'estado' is distinct from 'em_dia' then raise exception 'AVISO_ANTES_DA_JANELA'; end if;
  if papel_j4 is not null then
    set local role ffcmapp_meus_casos_owner;
    if not exists (select 1 from operacao.proximas_revisoes_plano(array[caso_a]) x
      where x.proxima_revisao = hoje + 8 and x.estado = 'em_dia') then
      raise exception 'J4_SEM_PRAZO_FORA_DA_JANELA';
    end if;
    reset role;
  end if;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resposta := pg_temp.pedir_revisao(sid_admin,'ajustar',alvo || '{"versao":3,"intervalo_dias":30}');
  if resposta->>'intervalo_dias' is distinct from '30' or resposta->>'pode_registrar' is distinct from 'false'
    or pg_temp.pedir_revisao(sid_admin,'registrar',alvo || '{"versao":0}')#>>'{erro,codigo}' is distinct from negado then
    raise exception 'PERMISSAO_ADMIN';
  end if;

  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  resposta := pg_temp.pedir_revisao(sid_cm,'registrar',alvo || '{"versao":0}');
  if resposta->>'proxima_revisao' is distinct from (hoje + 30)::text or resposta->>'ultima_revisao' is distinct from hoje::text
    or pg_temp.pedir_revisao(sid_cm,'lembretes','{}') is distinct from '[]'::jsonb
    or pg_temp.pedir_revisao(sid_cm,'registrar',alvo || '{"versao":0}')#>>'{erro,codigo}' is distinct from 'conflito_versao'
    or (select count(*) from cadastro.revisao_plano where paciente_id = caso_a) <> 1 then
    raise exception 'REVISAO_NAO_RECALCULOU_OU_REPETIU: %', resposta;
  end if;

  insert into cadastro.objetivo_cuidado(id,paciente_id) values (objetivo,caso_a);
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    values (gen_random_uuid(),objetivo,1,public.acessos_envelope_fixture(),cm,'publica');
  resposta := pg_temp.pedir_revisao(sid_cm,'registrar',alvo || '{"versao":1}');
  if resposta->>'revisao_versao' is distinct from '2' then raise exception 'SEGUNDA_REVISAO'; end if;
  insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),caso_a,familia,admin,public.acessos_envelope_fixture()) on conflict do nothing;
  perform public.acessos_claims_fixture(familia,sid_familia,'password');
  set local role ffcmapp_revisao_plano_owner;
  if (select array_agg(versao) from operacao.revisoes_plano_publicadas(caso_a)) is distinct from array[2]
    or exists (select 1 from operacao.revisoes_plano_publicadas(caso_b)) then
    raise exception 'AUDIENCIA_FAMILIAR_INCORRETA';
  end if;
  reset role;
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    values (gen_random_uuid(),objetivo,2,1,public.acessos_envelope_fixture(),cm,'interna');
  set local role ffcmapp_revisao_plano_owner;
  if exists (select 1 from operacao.revisoes_plano_publicadas(caso_a)) then raise exception 'PUBLICACAO_RETIRADA_AINDA_VISIVEL'; end if;
  reset role;

  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = public.acessos_envelope_fixture()
    where usuario_id = cm and paciente_id = caso_a and revogada_em is null;
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  if pg_temp.pedir_revisao(sid_cm,'registrar',alvo || '{"versao":2}')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_revisao(sid_cm,'consultar',alvo)#>>'{erro,codigo}' is distinct from negado then
    raise exception 'REVOGACAO_DE_VINCULO_IGNORADA';
  end if;
  if pg_temp.pedir_revisao(sid_outro,'consultar',alvo)#>>'{erro,codigo}' is distinct from 'nao_autenticado' then
    raise exception 'SESSAO_DIVERGENTE';
  end if;
  delete from auth.sessions where id = sid_cm;
  if pg_temp.pedir_revisao(sid_cm,'lembretes','{}')#>>'{erro,codigo}' is distinct from 'nao_autenticado' then
    raise exception 'SESSAO_REMOVIDA_AINDA_CONSULTA_LEMBRETES';
  end if;
end $$;
rollback;
