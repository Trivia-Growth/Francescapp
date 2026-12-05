-- FR-106: usa as duas formas de admissão de família com JWTs e dados fictícios.
\ir acompanhamento_familia_local.sql
\ir ../migrations/20261126300000_avisos_no_app.sql
-- Instala a Central antes dos avisos para provar a convivência dos dois papéis.
\ir ../migrations/20261128100000_configuracao_sistema_faixa.sql
\ir ../migrations/20261202210000_etapas_e_andamento.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261208100000_central_atencao.sql
\ir ../migrations/20261208200000_avisos_familia.sql

begin;
set local role ffcmapp_portal_familia_owner;
do $$ begin
  if exists (select 1 from api.origens_avisos_plano_familia(gen_random_uuid())) then
    raise exception 'ORIGEM_DE_PLANO_AUSENTE_PROJETADA';
  end if;
  if exists (select 1 from api.origens_avisos_compromisso_familia(gen_random_uuid())) then
    raise exception 'ORIGEM_DE_COMPROMISSO_AUSENTE_PROJETADA';
  end if;
end $$;
reset role;

-- Simula apenas a presença da assinatura, sem conceder EXECUTE ao owner.
create function operacao.revisoes_plano_publicadas(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language sql stable set search_path = '' as $$
  select p_caso, 1, statement_timestamp()
$$;
revoke all on function operacao.revisoes_plano_publicadas(uuid) from public, anon, authenticated, service_role;
create function operacao.compromissos_avisos_familia(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language sql stable set search_path = '' as $$
  select '66000000-0000-4000-8000-000000000001'::uuid, 2, timestamptz '2030-01-01 10:00:00+00'
  where p_caso = '44000000-0000-4000-8000-000000000001'::uuid
$$;
revoke all on function operacao.compromissos_avisos_familia(uuid) from public, anon, authenticated, service_role;
set local role ffcmapp_portal_familia_owner;
do $$ begin
  if exists (select 1 from api.origens_avisos_plano_familia(gen_random_uuid())) then
    raise exception 'ORIGEM_DE_PLANO_SEM_GRANT_PROJETADA';
  end if;
  if exists (select 1 from api.origens_avisos_compromisso_familia('44000000-0000-4000-8000-000000000001')) then
    raise exception 'ORIGEM_DE_COMPROMISSO_SEM_GRANT_PROJETADA';
  end if;
end $$;
reset role;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  outro_caso constant uuid := '44000000-0000-4000-8000-000000000002';
  compromisso constant uuid := '66000000-0000-4000-8000-000000000001';
  legado uuid := gen_random_uuid();
  gerenciado uuid;
  sid_legado uuid := gen_random_uuid();
  sid_gerenciado uuid := gen_random_uuid();
  doc uuid := gen_random_uuid();
  doc_interno uuid := gen_random_uuid();
  relato uuid := gen_random_uuid();
  retorno uuid := gen_random_uuid();
  resultado jsonb;
  pagina_seguinte jsonb;
  cursor_aviso jsonb;
  envelope jsonb := public.acessos_envelope_fixture();
  ciencias bigint := (select count(*) from cadastro.diario_ciencia_turno);
  vistos bigint := (select count(*) from cadastro.portal_familia_visto);
  assinatura constant text := 'api.avisos_familia(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,uuid)';
begin
  if has_function_privilege('anon', assinatura, 'execute')
    or has_function_privilege('service_role', assinatura, 'execute')
    or has_function_privilege('ffcmapp_central_atencao_owner', assinatura, 'execute')
    or has_function_privilege('ffcmapp_portal_familia_owner', 'operacao.motivos_atencao(uuid[])', 'execute')
    or has_function_privilege('authenticated', 'api.origens_avisos_familia(uuid,text[])', 'execute')
    or has_function_privilege('authenticated', 'api.origens_avisos_plano_familia(uuid)', 'execute')
    or has_function_privilege('authenticated', 'api.origens_avisos_compromisso_familia(uuid)', 'execute')
    or has_table_privilege('authenticated', 'cadastro.aviso_leitura', 'insert')
    or has_table_privilege('authenticated', 'cadastro.aviso_leitura', 'select')
    or has_column_privilege('ffcmapp_portal_familia_owner', 'cadastro.documento_caso_versao', 'conteudo_cifrado', 'select')
    or has_column_privilege('ffcmapp_portal_familia_owner', 'cadastro.diario_registro_versao', 'conteudo_cifrado', 'select')
  then raise exception 'GRANTS_INDEVIDOS'; end if;

  insert into auth.users (id, email) values (legado, 'avisos-familia@example.test');
  insert into public.usuario (id, perfil) values (legado, 'familia');
  select usuario_id into strict gerenciado from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  insert into cadastro.acesso_paciente
    (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso, legado, admin, envelope), (gen_random_uuid(), caso, gerenciado, admin, envelope);
  insert into auth.sessions values (sid_legado, legado, null), (sid_gerenciado, gerenciado, null);
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  if api.admitir_sessao_familiar_nativa(gen_random_uuid())#>>'{usuario,id}' is distinct from legado::text
    then raise exception 'ADMISSAO_LEGADA'; end if;
  reset role;
  perform public.acessos_claims_fixture(gerenciado, sid_gerenciado, 'password');
  set local role authenticated;
  if api.admitir_sessao_interna_nativa(gen_random_uuid())#>>'{usuario,id}' is distinct from gerenciado::text
    then raise exception 'ADMISSAO_GERENCIADA'; end if;
  reset role;

  update identidade.configuracao_sistema set valor = 'true' where chave in
    ('ffcm.portal_familia.ativo', 'ffcm.documentos.ativo', 'ffcm.diario.ativo');
  insert into cadastro.documento_caso (id, paciente_id, criado_por_usuario_id)
    values (doc, caso, admin), (doc_interno, caso, admin);
  insert into cadastro.documento_caso_versao
    (id, documento_id, paciente_id, versao, categoria, audiencia, estado, conteudo_cifrado, criado_por_usuario_id)
    values
      (gen_random_uuid(), doc, caso, 1, 'Prova J8', 'equipe_e_familia', 'disponivel', envelope, admin),
      (gen_random_uuid(), doc_interno, caso, 1, 'Prova J8', 'equipe', 'disponivel', envelope, admin);
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id)
    values (relato, caso, 'relato_familiar', legado), (retorno, caso, 'evolucao_profissional', admin);
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, responde_registro_id, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), relato, 1, 'publicado', 'equipe', null, envelope, legado),
      (gen_random_uuid(), retorno, 1, 'publicado', 'equipe_e_familia', relato, envelope, admin);

  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  resultado := api.avisos_familia(sid_legado, gen_random_uuid(), caso);
  if (resultado->>'nao_lidos')::integer is distinct from 2
    or not (resultado->'itens' @> jsonb_build_array(
      jsonb_build_object('tipo','retorno_relato','origem_id',retorno,'lido',false),
      jsonb_build_object('tipo','documento_publicado','origem_id',doc,'lido',false)))
  then raise exception 'PROJECAO_INCORRETA: %', resultado; end if;
  if api.avisos_familia(sid_legado, gen_random_uuid(), outro_caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or api.avisos_familia(sid_legado, gen_random_uuid(), caso, 'documento_publicado', doc_interno, 1)
      #>>'{erro,codigo}' is distinct from 'sem_permissao'
    or api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'ACESSO_INDEVIDO'; end if;
  reset role;
  if exists (select 1 from cadastro.aviso_leitura where usuario_id = legado)
    then raise exception 'ABRIR_MARCOU_LEITURA'; end if;

  set local role authenticated;
  for tentativa in 1..2 loop
    resultado := api.avisos_familia(sid_legado, gen_random_uuid(), caso, 'documento_publicado', doc, 1);
    if (resultado->>'nao_lidos')::integer is distinct from 1 or not (resultado->'itens' @>
      jsonb_build_array(jsonb_build_object('origem_id',doc,'lido',true)))
    then raise exception 'MARCA_DE_LEITURA: %', resultado; end if;
  end loop;
  reset role;
  if (select count(*) from cadastro.diario_ciencia_turno) <> ciencias
    or (select count(*) from cadastro.portal_familia_visto) <> vistos
    or (select count(*) from cadastro.aviso_leitura where usuario_id = legado) <> 1
    or (select count(*) from auditoria.evento e where e.ator_usuario_id = legado
      and e.acao = 'api.marcar_aviso_familia_lido' and e.objeto_id = caso and e.resultado = 'permitido') <> 1
  then raise exception 'LEITURA_COM_EFEITO_COLATERAL'; end if;

  perform public.acessos_claims_fixture(gerenciado, sid_gerenciado, 'password');
  set local role authenticated;
  resultado := api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso);
  if (resultado->>'nao_lidos')::integer is distinct from 1
    or resultado#>>'{itens,0,origem_id}' is distinct from doc::text
    or api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso, 'retorno_relato', retorno, 1)
      #>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'RESPOSTA_OU_MARCA_DE_TERCEIRO: %', resultado; end if;
  reset role;

  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  set local role authenticated;
  if api.avisos_familia(sid_admin, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'EQUIPE_ENTROU_NA_RPC_FAMILIAR'; end if;
  reset role;

  insert into cadastro.documento_caso_versao
    (id, documento_id, paciente_id, versao, versao_esperada, categoria, audiencia, estado, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), doc, caso, 2, 1, 'Prova J8', 'equipe_e_familia', 'disponivel', envelope, admin);
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  resultado := api.avisos_familia(sid_legado, gen_random_uuid(), caso);
  if (resultado->>'nao_lidos')::integer is distinct from 2
    or not (resultado->'itens' @> jsonb_build_array(jsonb_build_object('origem_id',doc,'versao',2,'lido',false)))
  then raise exception 'NOVA_VERSAO_HERDOU_A_LEITURA: %', resultado; end if;
  reset role;

  insert into cadastro.documento_caso_versao
    (id, documento_id, paciente_id, versao, versao_esperada, categoria, audiencia, estado, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), doc, caso, 3, 2, 'Prova J8', 'equipe', 'disponivel', envelope, admin);
  perform public.acessos_claims_fixture(gerenciado, sid_gerenciado, 'password');
  set local role authenticated;
  resultado := api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso);
  if resultado is distinct from '{"itens":[],"nao_lidos":0,"proximo_cursor":null}'::jsonb
    or api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso, 'documento_publicado', doc, 2)
      #>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'RETIRADA_NAO_APLICADA: %', resultado; end if;
  reset role;

  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope, versao = versao + 1
    where usuario_id = legado and paciente_id = caso;
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  if api.avisos_familia(sid_legado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or api.avisos_familia(sid_legado, gen_random_uuid(), caso, 'retorno_relato', retorno, 1)
      #>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'REVOGACAO_NAO_APLICADA'; end if;
  reset role;

  with novos as (
    insert into cadastro.documento_caso (id, paciente_id, criado_por_usuario_id)
      select gen_random_uuid(), caso, admin from generate_series(1, 52) returning id
  )
  insert into cadastro.documento_caso_versao
    (id, documento_id, paciente_id, versao, categoria, audiencia, estado, conteudo_cifrado, criado_por_usuario_id, criado_em)
    select gen_random_uuid(), id, caso, 1, 'Prova J8', 'equipe_e_familia', 'disponivel', envelope, admin, statement_timestamp()
    from novos;
  perform public.acessos_claims_fixture(gerenciado, sid_gerenciado, 'password');
  set local role authenticated;
  resultado := api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso);
  cursor_aviso := resultado->'proximo_cursor';
  pagina_seguinte := api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso,
    p_antes_instante => (cursor_aviso->>'instante')::timestamptz,
    p_antes_tipo => cursor_aviso->>'tipo', p_antes_origem_id => (cursor_aviso->>'origem_id')::uuid);
  if jsonb_array_length(resultado->'itens') is distinct from 50
    or jsonb_array_length(pagina_seguinte->'itens') is distinct from 2
    or pagina_seguinte->'proximo_cursor' is distinct from 'null'::jsonb
    or (pagina_seguinte->>'nao_lidos')::integer is distinct from 52
    or exists (
      select 1 from jsonb_array_elements(resultado->'itens') a
      join jsonb_array_elements(pagina_seguinte->'itens') b on a->>'origem_id' = b->>'origem_id'
    )
  then raise exception 'PAGINACAO_INCORRETA'; end if;
  reset role;

  grant execute on function operacao.compromissos_avisos_familia(uuid) to ffcmapp_portal_familia_owner;
  set local role ffcmapp_portal_familia_owner;
  if not exists (select 1 from api.origens_avisos_familia(caso, '{}'::text[]) a
    where a.tipo = 'compromisso' and a.origem_id = compromisso and a.versao = 2
      and a.instante = timestamptz '2030-01-01 10:00:00+00')
  then raise exception 'COMPROMISSO_EXIGIU_INTERRUPTOR_NA_J8'; end if;
  reset role;

  set local role authenticated;
  resultado := api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso);
  if (resultado->>'nao_lidos')::integer is distinct from 53
    or not (resultado->'itens' @> jsonb_build_array(
      jsonb_build_object('tipo','compromisso','origem_id',compromisso,'versao',2,'lido',false)))
    or api.avisos_familia(sid_gerenciado, gen_random_uuid(), outro_caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'COMPROMISSO_NAO_PROJETADO_NO_CASO_AUTORIZADO'; end if;

  resultado := api.avisos_familia(sid_gerenciado, gen_random_uuid(), caso, 'compromisso', compromisso, 2);
  if (resultado->>'nao_lidos')::integer is distinct from 52 or not (resultado->'itens' @>
    jsonb_build_array(jsonb_build_object('tipo','compromisso','origem_id',compromisso,'lido',true)))
  then raise exception 'LEITURA_DE_COMPROMISSO_INCORRETA'; end if;
  reset role;
end $$;
rollback;
\echo 'FR-106 com J3 instalada: sessão, audiência, vínculo, revogação, leitura individual, auditoria, paginação e origem de compromisso passaram.'
