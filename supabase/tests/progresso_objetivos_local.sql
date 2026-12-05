-- B4 · FR-117. Dados e sessões fictícios. Prova a escala de −2 a +2 na revisão (J9), a audiência
-- familiar, o histórico preservado e as recusas sem acesso ao plano.
\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
create role ffcmapp_central_atencao_owner nologin nobypassrls;
grant usage on schema operacao to ffcmapp_central_atencao_owner;
\ir ../migrations/20261208300000_revisao_plano.sql
\ir ../migrations/20261211150000_progresso_objetivos.sql

begin;
-- Monta o comando como a Edge: duas provas assinadas no mesmo pedido, uma para a J9 e outra para B4.
create function pg_temp.registrar(sid uuid, caso uuid, versao integer, niveis jsonb,
  assinar boolean default true, caso_revisao uuid default null)
returns jsonb language plpgsql as $$
declare
  req uuid := gen_random_uuid();
  dados jsonb := jsonb_build_object('paciente_id', caso, 'versao', versao, 'niveis', niveis);
  comando jsonb;
  resposta jsonb;
begin
  if assinar then
    comando := public.acessos_assinar_fixture(dados || jsonb_build_object('request_id', req),
      'api.progresso_objetivos.registrar');
  else
    comando := jsonb_build_object('entrada', dados || jsonb_build_object('request_id', req));
  end if;
  comando := comando || jsonb_build_object('revisao', public.acessos_assinar_fixture(
    jsonb_build_object('paciente_id', coalesce(caso_revisao, caso), 'versao', versao, 'request_id', req),
    'api.revisao_plano.registrar'));
  set local role authenticated;
  resposta := api.progresso_objetivos(sid, req, 'registrar', comando);
  reset role;
  return resposta;
end $$;

create function pg_temp.ler(sid uuid, caso uuid, operacao text default 'consultar')
returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
  set local role authenticated;
  resposta := api.progresso_objetivos(sid, gen_random_uuid(), operacao, jsonb_build_object('paciente_id', caso));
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
  envelope jsonb := public.acessos_envelope_fixture();
  cm uuid;
  outro_cm uuid;
  familia uuid;
  profissional uuid;
  sid_profissional uuid := gen_random_uuid();
  legado uuid := gen_random_uuid();
  sid_cm uuid := gen_random_uuid();
  sid_outro uuid := gen_random_uuid();
  sid_familia uuid := gen_random_uuid();
  sid_legado uuid := gen_random_uuid();
  auditoria uuid := gen_random_uuid();
  publico uuid := gen_random_uuid();
  interno uuid := gen_random_uuid();
  sem_medida uuid := gen_random_uuid();
  alheio uuid := gen_random_uuid();
  resposta jsonb;
  caso record;
begin
  if has_table_privilege('authenticated', 'cadastro.nivel_objetivo', 'select,insert,update,delete')
    or has_table_privilege('service_role', 'cadastro.nivel_objetivo', 'select,insert,update,delete')
    or has_table_privilege('ffcmapp_progresso_objetivo_owner', 'cadastro.nivel_objetivo', 'update,delete')
    or has_function_privilege('anon', 'api.progresso_objetivos(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.progresso_objetivos(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.progresso_objetivos_leitura(uuid,boolean)', 'execute')
    or not has_function_privilege('ffcmapp_progresso_objetivo_owner', 'api.revisao_plano(uuid,uuid,text,jsonb)', 'execute')
    or pg_has_role('authenticated', 'ffcmapp_progresso_objetivo_owner', 'SET') then
    raise exception 'ACL_B4_INCORRETA';
  end if;

  insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
    values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor')
    on conflict (chave) do update set valor = excluded.valor;
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict outro_cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  select usuario_id into strict profissional from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';

  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values (auditoria, admin, 'api.editar_paciente', 'paciente', caso_a, 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
    values (gen_random_uuid(),caso_a,1,'ativo',cm,auditoria,admin,statement_timestamp() - interval '20 days');
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', caso_b, 'permitido', gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id,criado_em)
    values (gen_random_uuid(),caso_b,1,'ativo',outro_cm,auditoria,admin,statement_timestamp() - interval '20 days');
  -- Objetivo antigo, sem medida: o envelope não muda e continua válido.
  insert into cadastro.objetivo_cuidado(id,paciente_id) values (publico,caso_a),(interno,caso_a),(sem_medida,caso_a),(alheio,caso_b);
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    values (gen_random_uuid(),publico,1,envelope,cm,'publica'),(gen_random_uuid(),interno,1,envelope,cm,'interna'),
      (gen_random_uuid(),sem_medida,1,envelope,cm,'publica'),(gen_random_uuid(),alheio,1,envelope,outro_cm,'publica');

  insert into auth.users (id, email) values (legado, 'progresso-familia@example.test');
  insert into public.usuario (id, perfil) values (legado, 'familia');
  insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    select gen_random_uuid(),v.caso,v.ator,admin,envelope
    from (values (caso_a,cm),(caso_a,familia),(caso_a,profissional),(caso_b,outro_cm),(caso_b,legado)) v(caso,ator)
    where not exists (select 1 from cadastro.acesso_paciente a
      where a.paciente_id = v.caso and a.usuario_id = v.ator and a.revogada_em is null);
  insert into auth.sessions values (sid_legado, legado, null);
  for caso in select * from (values (cm,sid_cm,'password'),(outro_cm,sid_outro,'oauth'),(familia,sid_familia,'password'),
      (profissional,sid_profissional,'password'))
      as c(ator,sid,metodo) loop
    insert into auth.sessions values (caso.sid,caso.ator,null);
    perform public.acessos_claims_fixture(caso.ator,caso.sid,caso.metodo);
    set local role authenticated;
    resposta := case when caso.metodo = 'password' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from caso.ator::text then raise exception 'FIXTURE_SEM_SESSAO'; end if;
  end loop;
  perform public.acessos_claims_fixture(legado,sid_legado,'password');
  set local role authenticated;
  if api.admitir_sessao_familiar_nativa(gen_random_uuid())#>>'{usuario,id}' is distinct from legado::text then
    raise exception 'FIXTURE_SEM_SESSAO_LEGADA';
  end if;
  reset role;

  -- Objetivo sem medida nem nível é lido normalmente.
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  resposta := pg_temp.ler(sid_cm, caso_a);
  if jsonb_array_length(resposta->'objetivos') <> 3
    or exists (select 1 from jsonb_array_elements(resposta->'objetivos') o where o->'niveis' <> '[]'::jsonb) then
    raise exception 'OBJETIVO_SEM_MEDIDA: %', resposta;
  end if;

  -- Fora da faixa, não inteiro, objetivo de outro caso e item malformado são recusados, sem revisão gravada.
  if pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',3)))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',-3)))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',0.5)))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel','1')))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',alheio,'nivel',1)))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',1,'extra',1)))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',1,'observacao','{"formato":2}'::jsonb)))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, '[]'::jsonb)#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',1)), true, caso_b)#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',1)), false)#>>'{erro,codigo}' is distinct from negado
    or exists (select 1 from cadastro.revisao_plano where paciente_id = caso_a)
    or exists (select 1 from cadastro.nivel_objetivo) then
    raise exception 'ENTRADA_INVALIDA_GRAVOU';
  end if;
  begin
    insert into cadastro.nivel_objetivo values (gen_random_uuid(),caso_a,publico,1,3,null,true,now(),cm,auditoria);
    raise exception 'FAIXA_SEM_RESTRICAO_NO_BANCO';
  exception when check_violation then null;
  end;

  -- Primeira revisão: dois níveis, um público e um interno, com observação cifrada.
  resposta := pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',-1,'observacao',envelope),
    jsonb_build_object('id',gen_random_uuid(),'objetivo_id',interno,'nivel',0)));
  if resposta#>>'{revisao,revisao_versao}' is distinct from '1'
    or (select count(*) from cadastro.nivel_objetivo where revisao_versao = 1) <> 2
    or (select count(*) from cadastro.revisao_plano where paciente_id = caso_a) <> 1 then
    raise exception 'PRIMEIRA_REVISAO: %', resposta;
  end if;
  -- Repetir a mesma versão esperada não sobrescreve.
  if pg_temp.registrar(sid_cm, caso_a, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',2)))#>>'{erro,codigo}' is distinct from 'conflito_versao' then
    raise exception 'REPETICAO_SOBRESCREVEU';
  end if;
  -- Segunda revisão: o histórico preserva a sequência.
  resposta := pg_temp.registrar(sid_cm, caso_a, 1, jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',1),
    jsonb_build_object('id',gen_random_uuid(),'objetivo_id',interno,'nivel',2)));
  if (select jsonb_agg(n->'nivel') from jsonb_array_elements(resposta->'progresso'->'objetivos') o,
      jsonb_array_elements(o->'niveis') n where o->>'objetivo_id' = publico::text) is distinct from '[-1, 1]'::jsonb
    or (select n->'observacao' from jsonb_array_elements(resposta->'progresso'->'objetivos') o,
      jsonb_array_elements(o->'niveis') n where o->>'objetivo_id' = publico::text and n->>'nivel' = '-1') is distinct from envelope
    or (select n->>'autor_usuario_id' from jsonb_array_elements(resposta->'progresso'->'objetivos') o,
      jsonb_array_elements(o->'niveis') n where o->>'objetivo_id' = publico::text and n->>'nivel' = '1') is distinct from cm::text then
    raise exception 'HISTORICO_PERDIDO: %', resposta;
  end if;

  -- Família vê só o objetivo e os níveis publicados, sem observação nem autor.
  perform public.acessos_claims_fixture(familia,sid_familia,'password');
  resposta := pg_temp.ler(sid_familia, caso_a, 'familia');
  if jsonb_array_length(resposta->'objetivos') <> 2
    or exists (select 1 from jsonb_array_elements(resposta->'objetivos') o where o->>'objetivo_id' = interno::text)
    or (select jsonb_agg(n->'nivel') from jsonb_array_elements(resposta->'objetivos') o,
      jsonb_array_elements(o->'niveis') n) is distinct from '[-1, 1]'::jsonb
    or jsonb_path_exists(resposta, '$.objetivos[*].niveis[*].observacao')
    or jsonb_path_exists(resposta, '$.objetivos[*].niveis[*].autor_usuario_id') then
    raise exception 'AUDIENCIA_FAMILIAR: %', resposta;
  end if;
  if pg_temp.ler(sid_familia, caso_a, 'consultar')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.ler(sid_familia, caso_b, 'familia')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.registrar(sid_familia, caso_a, 2, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',2)))#>>'{erro,codigo}' is distinct from negado then
    raise exception 'FAMILIA_FORA_DA_AUDIENCIA';
  end if;
  -- Retirar a publicação esconde o objetivo e seus níveis antigos.
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    values (gen_random_uuid(),publico,2,1,envelope,cm,'interna');
  resposta := pg_temp.ler(sid_familia, caso_a, 'familia');
  if jsonb_array_length(resposta->'objetivos') <> 1 or resposta#>>'{objetivos,0,objetivo_id}' is distinct from sem_medida::text then
    raise exception 'PUBLICACAO_RETIRADA_AINDA_VISIVEL: %', resposta;
  end if;
  -- Nível registrado enquanto interno não aparece mesmo após publicar.
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    values (gen_random_uuid(),interno,2,1,envelope,cm,'publica');
  resposta := pg_temp.ler(sid_familia, caso_a, 'familia');
  if (select o->'niveis' from jsonb_array_elements(resposta->'objetivos') o where o->>'objetivo_id' = interno::text) is distinct from '[]'::jsonb then
    raise exception 'NIVEL_INTERNO_VAZOU: %', resposta;
  end if;
  -- Sessão familiar legada lê o próprio caso.
  perform public.acessos_claims_fixture(legado,sid_legado,'password');
  resposta := pg_temp.ler(sid_legado, caso_b, 'familia');
  if jsonb_array_length(resposta->'objetivos') <> 1 or pg_temp.ler(sid_legado, caso_a, 'familia')#>>'{erro,codigo}' is distinct from negado then
    raise exception 'FAMILIA_LEGADA: %', resposta;
  end if;

  -- Vínculo sem ser o CM vigente: lê o progresso, mas não registra nível nem revisão.
  perform public.acessos_claims_fixture(profissional,sid_profissional,'password');
  if jsonb_array_length(pg_temp.ler(sid_profissional, caso_a)->'objetivos') <> 3
    or pg_temp.registrar(sid_profissional, caso_a, 2, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',2)))#>>'{erro,codigo}' is distinct from negado
    or (select count(*) from cadastro.revisao_plano where paciente_id = caso_a) <> 2
    or (select count(*) from cadastro.nivel_objetivo) <> 4 then
    raise exception 'VINCULO_SEM_CM_REGISTROU';
  end if;
  -- Sem acesso ao plano: CM de outro caso não registra no caso A nem lê pela rota familiar.
  perform public.acessos_claims_fixture(outro_cm,sid_outro,'oauth');
  if pg_temp.ler(sid_outro, caso_b)#>>'{objetivos,0,objetivo_id}' is distinct from alheio::text
    or pg_temp.registrar(sid_outro, caso_a, 2, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',2)))#>>'{erro,codigo}' is distinct from negado
    or pg_temp.ler(sid_outro, caso_b, 'familia')#>>'{erro,codigo}' is distinct from negado then
    raise exception 'PROFISSIONAL_SEM_PAPEL';
  end if;
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  if pg_temp.ler(sid_cm, caso_b)#>>'{erro,codigo}' is distinct from negado
    or pg_temp.registrar(sid_cm, caso_b, 0, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',alheio,'nivel',1)))#>>'{erro,codigo}' is distinct from negado then
    raise exception 'CASO_SEM_VINCULO_ACESSADO';
  end if;
  -- Administradora lê qualquer caso, mas não registra sem ser a CM vigente.
  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  if pg_temp.ler(sid_admin, caso_b)#>>'{objetivos,0,objetivo_id}' is distinct from alheio::text
    or pg_temp.registrar(sid_admin, caso_a, 2, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',2)))#>>'{erro,codigo}' is distinct from negado then
    raise exception 'ADMINISTRADORA';
  end if;
  -- Revogação do vínculo da CM.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope where usuario_id = cm and paciente_id = caso_a and revogada_em is null;
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  if pg_temp.registrar(sid_cm, caso_a, 2, jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'objetivo_id',publico,'nivel',2)))#>>'{erro,codigo}' is distinct from negado
    or pg_temp.ler(sid_cm, caso_a)#>>'{erro,codigo}' is distinct from negado then
    raise exception 'REVOGACAO_IGNORADA';
  end if;
  if (select count(*) from cadastro.nivel_objetivo) <> 4
    or (select count(*) from auditoria.evento where acao = 'api.progresso_objetivos.registrar' and resultado = 'negado') < 10 then
    raise exception 'AUDITORIA_OU_CONTAGEM';
  end if;
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.plano.ativo';
  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  if pg_temp.ler(sid_admin, caso_a)#>>'{erro,codigo}' is distinct from 'nao_encontrado' then raise exception 'FLAG_IGNORADA'; end if;
end $$;
rollback;
\echo 'B4: escala, audiência familiar, histórico e recusas passaram.'
