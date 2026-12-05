\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261126200000_financeiro_concessao.sql
\ir ../migrations/20261128100000_configuracao_sistema_faixa.sql
\ir ../migrations/20261202210000_etapas_e_andamento.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261208100000_central_atencao.sql
\ir ../migrations/20261208400000_meus_casos_gestao_caso.sql
\ir ../migrations/20261213400000_complexidade_caso.sql

begin;
\ir supervisao_financeiro_fixture_local.sql
create function pg_temp.pedir(sid uuid, acao text, entrada jsonb, assinar boolean default true)
returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); transporte jsonb; resposta jsonb;
begin
  if assinar then
    transporte := public.acessos_assinar_fixture(entrada || jsonb_build_object('request_id', pedido),
      case when acao = 'indicadores' then 'api.operacao_indicadores' else 'api.complexidade_caso.' || acao end);
  end if;
  set local role authenticated;
  if acao = 'indicadores' then resposta := api.operacao_indicadores(sid, pedido, transporte);
  else resposta := api.complexidade_caso(sid, pedido, acao, transporte); end if;
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  paciente jsonb := jsonb_build_object('paciente_id', caso_a);
  entrada jsonb := paciente || jsonb_build_object('id', gen_random_uuid(),
    'versao', 0, 'nivel', 'intensiva', 'justificativa', public.acessos_envelope_fixture());
  cm uuid; outro uuid; profissional uuid; familia uuid;
  financeiro uuid := gen_random_uuid(); sid_fin uuid := gen_random_uuid();
  sid_cm uuid := gen_random_uuid(); sid_outro uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid(); sid_fam uuid := gen_random_uuid();
  usuario record; resposta jsonb; auditoria_id uuid;
begin
  if has_any_column_privilege('authenticated', 'cadastro.complexidade_caso', 'select,insert,update')
    or has_any_column_privilege('service_role', 'cadastro.complexidade_caso', 'select,insert,update')
    or has_column_privilege('ffcmapp_central_atencao_owner', 'cadastro.complexidade_caso', 'justificativa', 'select')
    or has_function_privilege('service_role', 'api.complexidade_caso(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('anon', 'api.complexidade_caso(uuid,uuid,text,jsonb)', 'execute') then
    raise exception 'GRANTS_COMPLEXIDADE';
  end if;

  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict outro from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict profissional from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  for usuario in select * from (values (cm, sid_cm, 'password', caso_a), (outro, sid_outro, 'oauth', caso_b),
      (profissional, sid_prof, 'password', caso_a), (familia, sid_fam, 'password', caso_a)) x(ator,sid,metodo,caso) loop
    insert into auth.sessions values (usuario.sid, usuario.ator, null);
    insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values (gen_random_uuid(),usuario.caso,usuario.ator,admin,public.acessos_envelope_fixture())
      on conflict do nothing;
    perform public.acessos_claims_fixture(usuario.ator, usuario.sid, usuario.metodo);
    set local role authenticated;
    resposta := case when usuario.metodo = 'password' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from usuario.ator::text then raise exception 'FIXTURE_SEM_SESSAO'; end if;
    if usuario.ator <> cm then
      if pg_temp.pedir(usuario.sid,'consultar',paciente)#>>'{erro,codigo}' is distinct from 'sem_permissao'
        or pg_temp.pedir(usuario.sid,'classificar',entrada)#>>'{erro,codigo}' is distinct from 'sem_permissao' then
        raise exception 'AUDIENCIA_INDEVIDA';
      end if;
    end if;
  end loop;
  perform pg_temp.ator_financeiro(financeiro, sid_fin, public.acessos_envelope_fixture());
  perform public.acessos_claims_fixture(financeiro,sid_fin,'oauth');
  set local role authenticated;
  resposta := api.consultar_sessao_nativa(gen_random_uuid());
  reset role;
  if resposta#>>'{usuario,perfil}' is distinct from 'financeiro' then
    raise exception 'FIXTURE_FINANCEIRO_SEM_SESSAO';
  end if;
  if pg_temp.pedir(sid_fin,'consultar',paciente)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_fin,'classificar',entrada)#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'FINANCEIRO_ACESSOU_CLASSIFICACAO';
  end if;
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,resultado,request_id)
    values (gen_random_uuid(),admin,'fixture','paciente','permitido',gen_random_uuid()) returning id into auditoria_id;
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    values (gen_random_uuid(),caso_a,1,'ativo',cm,auditoria_id,admin);

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resposta := pg_temp.pedir(sid_admin,'indicadores','{}')->'carteira';
  if resposta#>>'{responsaveis,0,carga_ponderada}' is distinct from '1'
    or resposta->'carga_sem_responsavel' is distinct from resposta->'casos_sem_responsavel'
    or coalesce((resposta->>'casos_sem_responsavel')::integer,0) = 0 then
    raise exception 'SEM_CLASSIFICACAO_DEVE_CONTAR_UM: %', resposta;
  end if;

  update identidade.configuracao_sistema set valor = '2' where chave = 'ffcm.complexidade.pesos.baixa';
  resposta := pg_temp.pedir(sid_admin,'indicadores','{}')->'carteira';
  if resposta#>>'{responsaveis,0,carga_ponderada}' is distinct from '2'
    or resposta#>>'{pesos_complexidade,baixa}' is distinct from '2'
    or (resposta->>'carga_sem_responsavel')::numeric is distinct from (resposta->>'casos_sem_responsavel')::numeric * 2
    or exists (select 1 from cadastro.complexidade_caso) then
    raise exception 'SEM_CLASSIFICACAO_USA_PESO_BAIXA_SEM_CRIAR_NIVEL: %', resposta;
  end if;

  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  if pg_temp.pedir(sid_cm,'consultar',paciente)->'nivel' is distinct from 'null'::jsonb
    or pg_temp.pedir(sid_cm,'classificar',entrada,false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_cm,'classificar',entrada)->>'nivel' is distinct from 'intensiva'
    or pg_temp.pedir(sid_cm,'classificar',entrada)#>>'{erro,codigo}' is distinct from 'conflito_versao' then
    raise exception 'CM_CLASSIFICACAO_OU_CONCORRENCIA';
  end if;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  if pg_temp.pedir(sid_admin,'indicadores','{}')#>>'{carteira,responsaveis,0,carga_ponderada}' is distinct from '3' then
    raise exception 'INTENSIVA_DEVE_CONTAR_TRES';
  end if;
  update identidade.configuracao_sistema set valor = '7' where chave = 'ffcm.complexidade.pesos.intensiva';
  if pg_temp.pedir(sid_admin,'indicadores','{}')#>>'{carteira,responsaveis,0,carga_ponderada}' is distinct from '7' then
    raise exception 'PESO_NAO_RECALCULADO';
  end if;
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(),
    revogado_por_usuario_id = admin, motivo_revogacao_cifrado = motivo_concessao_cifrado
    where paciente_id = caso_a and usuario_id = admin and revogada_em is null;
  if exists (select 1 from cadastro.acesso_paciente where paciente_id = caso_a
      and usuario_id = admin and revogada_em is null)
    or pg_temp.pedir(sid_admin,'consultar',paciente)->'justificativa' is distinct from entrada->'justificativa' then
    raise exception 'ADMIN_SEM_VINCULO_NAO_LEU_JUSTIFICATIVA';
  end if;
  resposta := pg_temp.pedir(sid_admin,'classificar',entrada || jsonb_build_object('id',gen_random_uuid(),
    'versao', 1,'nivel','moderada'));
  if resposta->>'versao' is distinct from '2'
    or (select array_agg(nivel order by versao) from cadastro.complexidade_caso where paciente_id = caso_a)
      is distinct from array['intensiva','moderada'] then raise exception 'HISTORICO_OU_ADMIN: %', resposta; end if;
  if not exists (
    select 1 from cadastro.complexidade_caso c join auditoria.evento e on e.id = c.auditoria_id
    where c.paciente_id = caso_a and c.versao = 2 and e.ator_usuario_id = admin
      and e.objeto_id = caso_a and e.acao = 'api.complexidade_caso.classificar' and e.resultado = 'permitido'
  ) or not exists (
    select 1 from auditoria.evento e where e.ator_usuario_id = admin and e.objeto_id = caso_a
      and e.acao = 'api.complexidade_caso.consultar' and e.resultado = 'permitido'
  ) then
    raise exception 'ADMIN_SEM_VINCULO_NAO_AUDITADA';
  end if;

  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin, motivo_revogacao_cifrado = motivo_concessao_cifrado
    where paciente_id = caso_a and usuario_id = cm;
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  if pg_temp.pedir(sid_cm,'consultar',paciente)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir(sid_cm,'classificar',entrada)#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'VINCULO_REVOGADO_CONTINUA_COM_ACESSO';
  end if;
end $$;
rollback;
\ir ../drafts/20261213400000_complexidade_caso_rollback.sql
