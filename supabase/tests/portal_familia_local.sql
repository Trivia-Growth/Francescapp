-- Auth e Vault fictícios. A prova usa a RPC, as policies e os grants reais.
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261202204000_portal_da_familia.sql

begin;
do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sessao_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  familiar_a uuid := gen_random_uuid();
  familiar_b uuid;
  sessao_a uuid := gen_random_uuid();
  sessao_b uuid := gen_random_uuid();
  ator_sem_cadastro uuid := gen_random_uuid();
  sessao_sem_cadastro uuid := gen_random_uuid();
  conta record;
  sid uuid;
  req uuid := gen_random_uuid();
  objeto uuid;
  ocultada uuid := gen_random_uuid();
  documento uuid := gen_random_uuid();
  removido uuid := gen_random_uuid();
  documento_interno uuid := gen_random_uuid();
  documento_indisponivel uuid := gen_random_uuid();
  relato uuid := gen_random_uuid();
  devolutiva uuid := gen_random_uuid();
  diario_publico uuid := gen_random_uuid();
  rascunho uuid := gen_random_uuid();
  interno uuid := gen_random_uuid();
  outros_casos uuid := gen_random_uuid();
  envelope jsonb := public.acessos_envelope_fixture();
  instante timestamptz := clock_timestamp() - interval '1 day';
  corte timestamptz;
  primeira jsonb;
  seguinte jsonb;
  resposta jsonb;
  ids uuid[];
  papel text;
  total_consultas bigint := (select count(*) from cadastro.diario_consulta);
  assinatura constant text := 'api.portal_familia(uuid,uuid,uuid,boolean,timestamptz,timestamptz,text,uuid,text)';
begin
  foreach papel in array array['anon', 'service_role'] loop
    if has_function_privilege(papel, assinatura, 'execute') then
      raise exception 'EXECUTE_INDEVIDO_%', papel;
    end if;
  end loop;
  if has_function_privilege('authenticated', 'identidade.assinar_cursor_portal_familia(jsonb)', 'execute')
    or has_function_privilege('ffcmapp_portal_familia_owner', 'identidade.ler_chave_atestado_vault(text)', 'execute')
    or has_table_privilege('authenticated', 'cadastro.portal_familia_visto', 'select')
    or has_table_privilege('authenticated', 'cadastro.portal_familia_visto', 'insert')
    or has_column_privilege('ffcmapp_portal_familia_owner', 'cadastro.diario_registro_versao', 'conteudo_cifrado', 'select')
    or has_column_privilege('ffcmapp_portal_familia_owner', 'cadastro.documento_caso_versao', 'conteudo_cifrado', 'select')
    or has_column_privilege('ffcmapp_portal_familia_owner', 'cadastro.orientacao_versao', 'conteudo_cifrado', 'select')
  then raise exception 'GRANT_FORA_DA_PROJECAO'; end if;

  insert into auth.users (id, email) values (familiar_a, 'familiar-portal@example.test');
  insert into public.usuario (id, perfil) values (familiar_a, 'familia');
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso_a, familiar_a, admin, envelope);
  select usuario_id into strict familiar_b from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso_a, familiar_b, admin, envelope);
  insert into auth.sessions values (sessao_a, familiar_a, null), (sessao_b, familiar_b, null);
  perform public.acessos_claims_fixture(familiar_a, sessao_a, 'password');
  set local role authenticated;
  resposta := api.admitir_sessao_familiar_nativa(gen_random_uuid());
  if resposta#>>'{usuario,id}' is distinct from familiar_a::text then raise exception 'SESSAO_LEGADA'; end if;
  if api.portal_familia(sessao_a, gen_random_uuid(), caso_a)#>>'{erro,codigo}' is distinct from 'nao_encontrado'
  then raise exception 'FLAG_DEFAULT_ABERTA'; end if;
  reset role;
  perform public.acessos_claims_fixture(familiar_b, sessao_b, 'password');
  set local role authenticated;
  resposta := api.admitir_sessao_interna_nativa(gen_random_uuid());
  if resposta#>>'{usuario,id}' is distinct from familiar_b::text then raise exception 'SESSAO_GERENCIADA'; end if;
  reset role;

  update identidade.configuracao_sistema set valor = 'true' where chave in (
    'ffcm.portal_familia.ativo', 'ffcm.orientacoes.ativo', 'ffcm.documentos.ativo', 'ffcm.diario.ativo'
  );
  for objeto in select gen_random_uuid() from generate_series(1, 20) loop
    insert into cadastro.orientacao (id, paciente_id) values (objeto, caso_a);
    insert into cadastro.orientacao_versao (id, orientacao_id, versao, situacao, visibilidade, criado_por_usuario_id, conteudo_cifrado, criado_em)
      values (gen_random_uuid(), objeto, 1, 'vigente', 'publica', admin, envelope, instante);
  end loop;
  insert into cadastro.orientacao (id, paciente_id) values (ocultada, caso_a), (outros_casos, caso_b);
  insert into cadastro.orientacao_versao (id, orientacao_id, versao, versao_esperada, situacao, visibilidade, criado_por_usuario_id, conteudo_cifrado, criado_em)
    values (gen_random_uuid(), ocultada, 1, null, 'vigente', 'publica', admin, envelope, instante),
      (gen_random_uuid(), ocultada, 2, 1, 'vigente', 'interna', admin, envelope, instante),
      (gen_random_uuid(), outros_casos, 1, null, 'vigente', 'publica', admin, envelope, instante);

  insert into cadastro.documento_caso (id, paciente_id, criado_por_usuario_id) values
    (documento, caso_a, admin), (removido, caso_a, admin), (documento_interno, caso_a, admin),
    (documento_indisponivel, caso_a, admin);
  insert into cadastro.documento_caso_versao (
    id, documento_id, paciente_id, versao, versao_esperada, categoria, audiencia, estado, conteudo_cifrado, criado_por_usuario_id, criado_em
  ) values
    (gen_random_uuid(), documento, caso_a, 1, null, 'Portal fixture', 'equipe_e_familia', 'disponivel', envelope, admin, instante),
    (gen_random_uuid(), removido, caso_a, 1, null, 'Portal fixture', 'equipe_e_familia', 'disponivel', envelope, admin, instante),
    (gen_random_uuid(), removido, caso_a, 2, 1, 'Portal fixture', 'equipe_e_familia', 'removido', envelope, admin, instante),
    (gen_random_uuid(), documento_interno, caso_a, 1, null, 'Portal fixture', 'equipe', 'disponivel', envelope, admin, instante),
    (gen_random_uuid(), documento_indisponivel, caso_a, 1, null, 'Portal fixture', 'equipe_e_familia', 'disponivel', envelope, admin, instante),
    (gen_random_uuid(), documento_indisponivel, caso_a, 2, 1, 'Portal fixture', 'equipe_e_familia', 'indisponivel', envelope, admin, instante);

  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id) values
    (relato, caso_a, 'relato_familiar', familiar_a),
    (devolutiva, caso_a, 'evolucao_profissional', admin),
    (diario_publico, caso_a, 'evolucao_profissional', admin),
    (rascunho, caso_a, 'evolucao_profissional', admin),
    (interno, caso_a, 'evolucao_profissional', admin);
  insert into cadastro.diario_registro_versao (
    id, diario_registro_id, versao, estado, audiencia, responde_registro_id, conteudo_cifrado, criado_por_usuario_id, criado_em
  ) values
    (gen_random_uuid(), relato, 1, 'publicado', 'equipe', null, envelope, familiar_a, instante),
    (gen_random_uuid(), devolutiva, 1, 'publicado', 'equipe_e_familia', relato, envelope, admin, instante),
    (gen_random_uuid(), diario_publico, 1, 'publicado', 'equipe_e_familia', null, envelope, admin, instante),
    (gen_random_uuid(), rascunho, 1, 'rascunho', 'equipe_e_familia', null, envelope, admin, instante),
    (gen_random_uuid(), interno, 1, 'publicado', 'equipe', null, envelope, admin, instante);

  perform public.acessos_claims_fixture(familiar_a, sessao_a, 'password');
  set local role authenticated;
  primeira := api.portal_familia(sessao_a, req, caso_a);
  corte := (primeira->>'corte')::timestamptz;
  seguinte := api.portal_familia(sessao_a, gen_random_uuid(), caso_a, false, corte,
    (primeira#>>'{proximo_cursor,instante}')::timestamptz, primeira#>>'{proximo_cursor,tipo}',
    (primeira#>>'{proximo_cursor,id}')::uuid, primeira#>>'{proximo_cursor,mac}');
  resposta := api.portal_familia(sessao_a, gen_random_uuid(), caso_a, false, corte - interval '1 second',
    (primeira#>>'{proximo_cursor,instante}')::timestamptz, primeira#>>'{proximo_cursor,tipo}',
    (primeira#>>'{proximo_cursor,id}')::uuid, primeira#>>'{proximo_cursor,mac}');
  if resposta#>>'{erro,codigo}' is distinct from 'entrada_invalida' or resposta ? 'itens'
  then raise exception 'CURSOR_ADULTERADO_ACEITO'; end if;
  reset role;
  if jsonb_array_length(primeira->'itens') is distinct from 20
    or jsonb_array_length(seguinte->'itens') is distinct from 3
    or seguinte->'proximo_cursor' is distinct from 'null'::jsonb
    or (seguinte->>'corte')::timestamptz is distinct from corte
    or primeira->'equipe' is distinct from '[]'::jsonb
  then raise exception 'PAGINACAO_OU_CONTRATO: % %', primeira, seguinte; end if;
  select array_agg(distinct (i->>'id')::uuid) into ids
    from jsonb_array_elements((primeira->'itens') || (seguinte->'itens')) i;
  if cardinality(ids) <> 23 or not ids @> array[documento, devolutiva, diario_publico]
    or ids && array[ocultada, removido, documento_interno, documento_indisponivel, relato, rascunho, interno, outros_casos]
    or exists (select 1 from jsonb_array_elements(primeira->'itens') i
      where i->>'novo' is distinct from 'true' or i - array['tipo','id','publicado_em','novo'] <> '{}'::jsonb)
  then raise exception 'AUDIENCIA_OU_METADADOS'; end if;
  if exists (select 1 from cadastro.portal_familia_visto)
    or (select count(*) from cadastro.diario_consulta) <> total_consultas
    or not exists (select 1 from auditoria.evento where request_id = req and paciente_id = caso_a
      and ator_usuario_id = familiar_a and acao = 'api.consultar_portal_familia' and resultado = 'permitido')
  then raise exception 'GET_MARCOU_LEITURA_OU_SEM_TRILHA'; end if;

  req := gen_random_uuid();
  set local role authenticated;
  resposta := api.portal_familia(sessao_a, req, caso_a, true, corte);
  if (resposta->>'visto_ate')::timestamptz is distinct from corte
    or api.portal_familia(sessao_a, gen_random_uuid(), caso_a, true, corte) is distinct from resposta
    or api.portal_familia(sessao_a, gen_random_uuid(), caso_a, true, corte - interval '1 second') is distinct from resposta
    or api.portal_familia(sessao_a, gen_random_uuid(), caso_a, true, corte + interval '1 day')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
  then raise exception 'CORTE_NAO_MONOTONICO_OU_FUTURO'; end if;
  resposta := api.portal_familia(sessao_a, gen_random_uuid(), caso_a);
  if exists (select 1 from jsonb_array_elements(resposta->'itens') i where i->>'novo' <> 'false')
    or api.portal_familia(sessao_b, gen_random_uuid(), caso_a)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    or api.portal_familia(sessao_a, gen_random_uuid(), caso_b, true, corte)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or api.portal_familia(sessao_a, gen_random_uuid(), caso_b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'MARCA_OU_ESCOPO_INCORRETO'; end if;
  reset role;
  if not exists (select 1 from auditoria.evento where request_id = req and paciente_id = caso_a
    and ator_usuario_id = familiar_a and acao = 'api.marcar_portal_familia_visto' and resultado = 'permitido')
    or (select count(*) from auditoria.evento where ator_usuario_id = familiar_a
      and acao = 'api.marcar_portal_familia_visto' and resultado = 'permitido') <> 1
  then raise exception 'MARCA_SEM_AUDITORIA_OU_REPLAY_AUDITADO_COMO_ESCRITA'; end if;

  perform public.acessos_claims_fixture(familiar_b, sessao_b, 'password');
  -- Prova também a policy do dono, independente da projeção do RPC.
  set local role ffcmapp_portal_familia_owner;
  if exists (select 1 from cadastro.portal_familia_visto) then raise exception 'RLS_MARCA_DE_OUTRO'; end if;
  reset role;
  set local role authenticated;
  resposta := api.portal_familia(sessao_b, gen_random_uuid(), caso_a);
  if jsonb_array_length(resposta->'itens') is distinct from 20
    or not exists (select 1 from jsonb_array_elements(resposta->'itens') i where i->>'novo' = 'true')
    or exists (select 1 from jsonb_array_elements(resposta->'itens') i where i->>'id' = devolutiva::text)
  then raise exception 'SEGUNDO_FAMILIAR_HERDOU_MARCA_OU_DEVOLUTIVA'; end if;
  reset role;

  -- A falha da trilha no caminho gerenciado deve desfazer o avanço da marca.
  perform set_config('fixture.acessos_suprimir', 'sim', true);
  set local role authenticated;
  begin
    perform api.portal_familia(sessao_b, gen_random_uuid(), caso_a, true, corte);
    raise exception 'MARCA_CONFIRMADA_SEM_AUDITORIA';
  exception when no_data_found then
    if sqlerrm <> 'AUDITORIA_NAO_INSERIDA' then raise; end if;
  end;
  reset role;
  perform set_config('fixture.acessos_suprimir', 'nao', true);
  if exists (select 1 from cadastro.portal_familia_visto m join cadastro.acesso_paciente a
    on a.id = m.acesso_paciente_id where a.usuario_id = familiar_b)
  then raise exception 'MARCA_PERSISTIU_SEM_AUDITORIA'; end if;

  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.documentos.ativo';
  set local role authenticated;
  resposta := api.portal_familia(sessao_b, gen_random_uuid(), caso_a);
  if exists (select 1 from jsonb_array_elements(resposta->'itens') i where i->>'tipo' = 'documento')
  then raise exception 'FONTE_DESLIGADA_EXPOSTA'; end if;
  reset role;

  perform public.acessos_claims_fixture(admin, sessao_admin, 'oauth');
  set local role authenticated;
  if api.portal_familia(sessao_admin, gen_random_uuid(), caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'ADMIN_LEU_PORTAL'; end if;
  reset role;
  for conta in select * from acessos_contas_fixture where funcao in ('case_manager','profissional') loop
    insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
      values (gen_random_uuid(), caso_a, conta.usuario_id, admin, envelope);
    sid := gen_random_uuid();
    insert into auth.sessions values (sid, conta.usuario_id, null);
    perform public.acessos_claims_fixture(conta.usuario_id, sid, case conta.metodo when 'interno' then 'password' else 'oauth' end);
    set local role authenticated;
    resposta := case conta.metodo when 'interno' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    if resposta#>>'{usuario,id}' is distinct from conta.usuario_id::text
      or api.portal_familia(sid, gen_random_uuid(), caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
      or api.portal_familia(sid, gen_random_uuid(), caso_a, true, corte)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'EQUIPE_ACESSOU_PORTAL'; end if;
    reset role;
  end loop;

  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso_b, familiar_a, admin, envelope);
  perform public.acessos_claims_fixture(familiar_a, sessao_a, 'password');
  set local role authenticated;
  resposta := api.portal_familia(sessao_a, gen_random_uuid(), caso_b, false, corte,
    (primeira#>>'{proximo_cursor,instante}')::timestamptz, primeira#>>'{proximo_cursor,tipo}',
    (primeira#>>'{proximo_cursor,id}')::uuid, primeira#>>'{proximo_cursor,mac}');
  if resposta#>>'{erro,codigo}' is distinct from 'entrada_invalida' or resposta ? 'itens'
  then raise exception 'CURSOR_DE_OUTRO_CASO_ACEITO'; end if;
  reset role;

  update public.usuario set ativo = false where id = familiar_a;
  req := gen_random_uuid();
  set local role authenticated;
  if api.portal_familia(sessao_a, req, caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or api.portal_familia(sessao_a, gen_random_uuid(), caso_a, true, corte)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'USUARIO_INATIVO_ACEITO'; end if;
  reset role;
  if not exists (select 1 from auditoria.evento where request_id = req and ator_usuario_id = familiar_a
    and operador_restrito is null and resultado = 'negado' and objeto_id is null)
  then raise exception 'USUARIO_INATIVO_SEM_AUDITORIA'; end if;
  update public.usuario set ativo = true where id = familiar_a;

  insert into auth.users (id, email) values (ator_sem_cadastro, 'sem-cadastro-portal@example.test');
  insert into auth.sessions values (sessao_sem_cadastro, ator_sem_cadastro, null);
  perform public.acessos_claims_fixture(ator_sem_cadastro, sessao_sem_cadastro, 'password');
  req := gen_random_uuid();
  set local role authenticated;
  if api.portal_familia(sessao_sem_cadastro, req, caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'USUARIO_SEM_CADASTRO_ACEITO'; end if;
  reset role;
  if not exists (select 1 from auditoria.evento where request_id = req and ator_usuario_id is null
    and operador_restrito = 'sistema.auth_nativo' and resultado = 'negado' and objeto_id is null)
  then raise exception 'USUARIO_SEM_CADASTRO_SEM_OPERADOR_RESTRITO'; end if;

  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope where usuario_id = familiar_a and paciente_id = caso_a and revogada_em is null;
  perform public.acessos_claims_fixture(familiar_a, sessao_a, 'password');
  set local role authenticated;
  if api.portal_familia(sessao_a, gen_random_uuid(), caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or api.portal_familia(sessao_a, gen_random_uuid(), caso_a, true, corte)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'MESMA_SESSAO_MANTEVE_VINCULO_REVOGADO'; end if;
  resposta := api.portal_familia(sessao_a, gen_random_uuid(), caso_b);
  if jsonb_array_length(resposta->'itens') is distinct from 1
    or resposta#>>'{itens,0,novo}' is distinct from 'true'
    or resposta#>>'{itens,0,id}' is distinct from outros_casos::text
  then raise exception 'OUTRO_CASO_HERDOU_MARCA_OU_REVOGACAO'; end if;
  reset role;
  if (select count(*) from cadastro.diario_consulta) <> total_consultas then raise exception 'DIARIO_MARCADO'; end if;

  perform public.acessos_claims_fixture(familiar_b, sessao_b, 'password');
  update auth.sessions set not_after = clock_timestamp() - interval '1 second' where id = sessao_b;
  set local role authenticated;
  if api.portal_familia(sessao_b, gen_random_uuid(), caso_a)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'SESSAO_EXPIRADA'; end if;
end $$;
rollback;
