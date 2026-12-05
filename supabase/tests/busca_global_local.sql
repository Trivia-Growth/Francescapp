\set ON_ERROR_STOP on
\ir lista_casos_rica_local.sql
\ir ../migrations/20261209400000_busca_global.sql

begin;
create function pg_temp.pedir_busca(sid uuid, entrada jsonb default '{}', assinar boolean default true)
returns jsonb language plpgsql as $$
declare
  req uuid := gen_random_uuid();
  transporte jsonb;
  resposta jsonb;
begin
  entrada := entrada || jsonb_build_object('request_id', req);
  transporte := case when assinar then public.acessos_assinar_fixture(entrada, 'api.busca_global')
    else jsonb_build_object('entrada', entrada) end;
  set local role authenticated;
  resposta := api.busca_global(sid, req, transporte);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  publicado constant uuid := '51000000-0000-4000-8000-000000000001';
  interno constant uuid := '51000000-0000-4000-8000-000000000002';
  outro constant uuid := '51000000-0000-4000-8000-000000000003';
  profissional uuid;
  familia uuid;
  sid_prof uuid := gen_random_uuid();
  sid_fam uuid := gen_random_uuid();
  envelope jsonb := public.acessos_envelope_fixture();
  resposta jsonb;
  conta record;
begin
  if has_function_privilege('anon', 'api.busca_global(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.busca_global(uuid,uuid,jsonb)', 'execute')
    or not has_function_privilege('authenticated', 'api.busca_global(uuid,uuid,jsonb)', 'execute')
    or pg_has_role('authenticated', 'ffcmapp_busca_owner', 'SET')
    or has_column_privilege('authenticated', 'cadastro.documento_caso_versao', 'conteudo_cifrado', 'SELECT') then
    raise exception 'GRANTS_INCORRETOS';
  end if;
  select usuario_id into strict profissional from acessos_contas_fixture
    where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familia from acessos_contas_fixture
    where funcao = 'familia' and metodo = 'interno';
  update identidade.configuracao_sistema set valor = 'true'
    where chave in ('ffcm.documentos.ativo', 'ffcm.rede_cuidado.ativa');
  for conta in select * from (values (profissional,sid_prof,false),(familia,sid_fam,true)) c(ator,sid,familiar) loop
    insert into auth.sessions values (conta.sid,conta.ator,null);
    perform public.acessos_claims_fixture(conta.ator,conta.sid,'password');
    set local role authenticated;
    resposta := api.admitir_sessao_interna_nativa(gen_random_uuid());
    reset role;
    if resposta#>>'{usuario,id}' is distinct from conta.ator::text then raise exception 'FIXTURE_SEM_SESSAO'; end if;
  end loop;
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),caso_a,profissional,admin,envelope),
      (gen_random_uuid(),caso_a,familia,admin,envelope) on conflict do nothing;
  insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id)
    values (publicado,caso_a,admin),(interno,caso_a,admin),(outro,caso_b,admin);
  insert into cadastro.documento_caso_versao
    (id,documento_id,paciente_id,versao,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id)
    values (gen_random_uuid(),publicado,caso_a,1,'Plano','equipe_e_familia','disponivel',envelope,admin),
      (gen_random_uuid(),interno,caso_a,1,'Plano','equipe','disponivel',envelope,admin),
      (gen_random_uuid(),outro,caso_b,1,'Plano','equipe_e_familia','disponivel',envelope,admin);
  insert into cadastro.rede_cuidado_versao(id,paciente_id,versao,conteudo_cifrado,criado_por_usuario_id)
    values (gen_random_uuid(),caso_a,1,envelope,admin),(gen_random_uuid(),caso_b,1,envelope,admin);
  -- Mais itens invisíveis que o limite não podem afetar a seleção ou o aviso de recorte.
  with extras as (
    insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id)
    select gen_random_uuid(),caso_b,admin from generate_series(1,105) returning id
  ) insert into cadastro.documento_caso_versao
    (id,documento_id,paciente_id,versao,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id)
    select gen_random_uuid(),id,caso_b,1,'Plano','equipe_e_familia','disponivel',envelope,admin from extras;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resposta := pg_temp.pedir_busca(sid_admin);
  if jsonb_array_length(resposta->'documentos') is distinct from 101
    or jsonb_array_length(resposta->'rede') is distinct from 2
    or resposta->'compromissos' is distinct from 'null'::jsonb
    or resposta->'tem_extensao' is distinct from 'false'::jsonb then
    raise exception 'ADMIN_OU_LIMITE_INCORRETO: %', resposta->'erro';
  end if;
  perform public.acessos_claims_fixture(profissional,sid_prof,'password');
  resposta := pg_temp.pedir_busca(sid_prof);
  if jsonb_array_length(resposta->'casos') is distinct from 1
    or resposta#>>'{casos,0,paciente_id}' is distinct from caso_a::text
    or jsonb_array_length(resposta->'documentos') is distinct from 2
    or jsonb_array_length(resposta->'rede') is distinct from 1
    or jsonb_array_length(resposta->'equipe') is distinct from 0 then
    raise exception 'PROFISSIONAL_FORA_DO_ESCOPO: %', resposta->'erro';
  end if;
  if pg_temp.pedir_busca(sid_prof,'{}',false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_busca(sid_fam)#>>'{erro,codigo}' is distinct from 'nao_autenticado' then
    raise exception 'ATESTADO_OU_SESSAO_ACEITA';
  end if;
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope, versao = versao + 1
    where usuario_id = profissional and paciente_id = caso_a and revogada_em is null;
  resposta := pg_temp.pedir_busca(sid_prof);
  if jsonb_array_length(resposta->'casos') is distinct from 0
    or jsonb_array_length(resposta->'documentos') is distinct from 0
    or jsonb_array_length(resposta->'rede') is distinct from 0 then raise exception 'REVOGACAO_IGNORADA'; end if;

  perform public.acessos_claims_fixture(familia,sid_fam,'password');
  resposta := pg_temp.pedir_busca(sid_fam);
  if jsonb_array_length(resposta->'casos') is distinct from 1
    or resposta#>>'{casos,0,codigo}' is not null
    or jsonb_array_length(resposta->'documentos') is distinct from 1
    or resposta#>>'{documentos,0,id}' is distinct from publicado::text
    or jsonb_array_length(resposta->'rede') is distinct from 0 then
    raise exception 'AUDIENCIA_FAMILIAR_IGNORADA: %', resposta->'erro';
  end if;
  insert into cadastro.documento_caso_versao
    (id,documento_id,paciente_id,versao,versao_esperada,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id)
    values (gen_random_uuid(),publicado,caso_a,2,1,'Plano','equipe','disponivel',envelope,admin);
  if jsonb_array_length(pg_temp.pedir_busca(sid_fam,'{"tipo":"documento"}')->'documentos') is distinct from 0 then
    raise exception 'VERSAO_PUBLICA_REVOGADA_REAPARECEU';
  end if;

  -- Doubles do contrato opcional: a função ausente foi provada no começo.
  -- Sem EXECUTE o corpo não roda, e uma função com grant ainda passa pela interseção de casos.
  execute format($ext$
    create function operacao.compromissos_busca(integer) returns jsonb language sql
    set search_path = '' as $f$
      select jsonb_build_array(
        jsonb_build_object('paciente_id', %L, 'rotulo', 'Publicado'),
        jsonb_build_object('paciente_id', %L, 'rotulo', 'Outro caso'))
    $f$
  $ext$, caso_a, caso_b);
  revoke all on function operacao.compromissos_busca(integer) from public,anon,authenticated,service_role;
  if pg_temp.pedir_busca(sid_fam,'{"tipo":"compromisso"}')->'tem_extensao' is distinct from 'false'::jsonb then
    raise exception 'EXTENSAO_SEM_GRANT';
  end if;
  grant execute on function operacao.compromissos_busca(integer) to ffcmapp_busca_owner;
  resposta := pg_temp.pedir_busca(sid_fam,'{"tipo":"compromisso"}');
  if resposta->'tem_extensao' is distinct from 'true'::jsonb
    or jsonb_array_length(resposta->'compromissos') is distinct from 1
    or resposta#>>'{compromissos,0,paciente_id}' is distinct from caso_a::text then
    raise exception 'ESCOPO_DA_EXTENSAO_INCORRETO';
  end if;
  if exists (select 1 from auditoria.evento where acao = 'api.busca_global' and objeto_id is not null) then
    raise exception 'AUDITORIA_EXPOE_RESULTADO';
  end if;
end $$;
rollback;
