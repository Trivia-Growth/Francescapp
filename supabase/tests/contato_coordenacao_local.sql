\set ON_ERROR_STOP on
\ir conversao_diario_tarefa_fixture_local.sql
\ir ../migrations/20261208700000_registro_modelos.sql
\ir ../migrations/20261212800001_contato_coordenacao.sql

begin;
\ir supervisao_financeiro_fixture_local.sql
do $$
declare
  profissional uuid := '10000000-0000-4000-8000-000000000002';
  sessao_prof uuid := '20000000-0000-4000-8000-000000000002';
  familia uuid := '10000000-0000-4000-8000-000000000004';
  sessao_fam uuid := '20000000-0000-4000-8000-000000000004';
  financeiro uuid := gen_random_uuid();
  sessao_fin uuid := gen_random_uuid();
  caso uuid := '40000000-0000-4000-8000-000000000001';
  outro_caso uuid := '40000000-0000-4000-8000-000000000002';
  contato uuid := gen_random_uuid();
  tarefa uuid := gen_random_uuid();
  reserva uuid := gen_random_uuid();
  chave text := gen_random_uuid()::text;
  geracao bigint;
  comando jsonb; diario jsonb; resposta jsonb; sem_tarefa jsonb;
  dados jsonb; ator record; tentativa uuid; versao uuid;
begin
  if has_function_privilege('anon','api.registrar_contato_coordenacao(jsonb,jsonb)','execute')
    or has_function_privilege('service_role','api.registrar_contato_coordenacao(jsonb,jsonb)','execute')
    or has_any_column_privilege('ffcmapp_contato_coordenacao_owner','cadastro.diario_registro_versao','select,insert,update')
  then raise exception 'GRANTS_CONTATO'; end if;

  geracao := public.reserva_conversao_fixture(profissional,caso,tarefa,reserva);
  comando := public.transporte_conversao_fixture(profissional,caso,gen_random_uuid(),1,tarefa,
    contato,reserva,geracao,chave,repeat('c',43))->'entrada';
  dados := ((comando#>'{diario,entrada}') - 'atestado') ||
    '{"area":"Coordenação do caso","atencao":false}'::jsonb;
  diario := public.assinar_diario_fixture(dados, 'api.gravar_diario', profissional, sessao_prof);

  -- Composição sem tarefa requerida para AAD/ID de outro caso mantém o seguinte erro
  -- de autorização do Diário, inclusive com identidade autenticada válida.
  sem_tarefa := (dados - 'tarefa_id') || jsonb_build_object('paciente_id', outro_caso,
    'aad', public.aad_diario_fixture(outro_caso,contato,(dados->>'registro_id')::uuid,1,'conteudo'));
  sem_tarefa := public.assinar_diario_fixture(sem_tarefa,'api.gravar_diario',profissional,sessao_prof);
  set local role authenticated;
  resposta := api.registrar_contato_coordenacao(sem_tarefa,null);
  reset role;
  if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'CONTATO_FORA_DO_VINCULO: %', resposta;
  end if;

  -- Uma recusa no segundo domínio não confirma a reserva nem deixa tarefa ou contato.
  set local role authenticated;
  resposta := api.registrar_contato_coordenacao(
    jsonb_set(diario,'{entrada,atestado,mac}',to_jsonb(repeat('a',43))),comando->'tarefa');
  reset role;
  if resposta#>>'{erro,codigo}' is null
    or exists(select 1 from cadastro.tarefa_cuidado t where t.id = tarefa)
    or exists(select 1 from cadastro.diario_registro d where d.id = contato)
    or (select r.estado from operacao.reserva_tarefa_cuidado r where r.id = reserva) <> 'aberta'
  then raise exception 'CONTATO_GRAVACAO_PARCIAL: %', resposta; end if;

  set local role authenticated;
  resposta := api.registrar_contato_coordenacao(diario,comando->'tarefa');
  reset role;
  if resposta->>'diario_registro_id' is distinct from contato::text
    or resposta->>'tarefa_id' is distinct from tarefa::text
    or not exists (select 1 from cadastro.diario_registro_versao v
      where v.diario_registro_id = contato and v.tarefa_id = tarefa and v.audiencia = 'equipe'
        and v.area = 'Coordenação do caso' and v.estado = 'publicado')
    or not exists (select 1 from cadastro.tarefa_cuidado t where t.id = tarefa and t.paciente_id = caso)
  then raise exception 'CONTATO_COM_TAREFA: %', resposta; end if;

  -- A audiência permanece equipe quando alguém insere uma retificação.
  begin
    insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,estado,audiencia,area,
      conteudo_cifrado,criado_por_usuario_id)
    values (gen_random_uuid(),contato,2,'retificado','equipe_e_familia','Coordenação do caso',
      public.envelope_diario_fixture('a'),profissional);
    raise exception 'RETIFICACAO_AMPLIOU_AUDIENCIA';
  exception when insufficient_privilege then
    if sqlerrm <> 'AUDIENCIA_CONTATO_COORDENACAO' then raise; end if;
  end;

  perform public.claims_diario_fixture(familia,sessao_fam,'password');
  resposta := api.diario_privado(public.assinar_diario_fixture(
    jsonb_build_object('request_id',gen_random_uuid(),'paciente_id',caso),'api.ler_diario',familia,sessao_fam));
  if resposta->>'ok' is distinct from 'true'
    or exists (select 1 from jsonb_array_elements(resposta->'dados') d
      where d->>'diario_registro_id' = contato::text)
  then raise exception 'FAMILIA_LEU_CONTATO_INTERNO'; end if;

  perform pg_temp.ator_financeiro(financeiro, sessao_fin, public.envelope_diario_fixture('a'));
  -- Força vínculo na fixture para exercitar a barreira de perfil do Diário
  -- mesmo diante de um vínculo indevido de uma conta de Financeiro.
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),caso,financeiro,'10000000-0000-4000-8000-000000000001',public.envelope_diario_fixture('a'));
  for ator in select * from (values
      (familia,sessao_fam,'password','entrada_invalida','FAMILIA'),
      (financeiro,sessao_fin,'oauth','sem_permissao','FINANCEIRO')
    ) p(id,sid,metodo,erro,perfil) loop
    tentativa := gen_random_uuid();
    versao := gen_random_uuid();
    perform public.claims_diario_fixture(ator.id,ator.sid,ator.metodo);
    sem_tarefa := public.assinar_diario_fixture((dados - 'tarefa_id') ||
      jsonb_build_object('request_id',gen_random_uuid(),'diario_registro_id',tentativa,
        'registro_id',versao,'chave_idempotencia',gen_random_uuid()::text,
        'aad',public.aad_diario_fixture(caso,tentativa,versao,1,'conteudo')),
      'api.gravar_diario',ator.id,ator.sid);
    set local role authenticated;
    resposta := api.registrar_contato_coordenacao(sem_tarefa,null);
    reset role;
    if resposta#>>'{erro,codigo}' is distinct from ator.erro
      or exists (select 1 from cadastro.diario_registro d where d.id = tentativa) then
      raise exception '%_GRAVOU_CONTATO: %', ator.perfil, resposta;
    end if;
  end loop;

  update cadastro.acesso_paciente a set revogada_em = clock_timestamp(),
    revogado_por_usuario_id = '10000000-0000-4000-8000-000000000001', motivo_revogacao_cifrado = motivo_concessao_cifrado
  where a.paciente_id = caso and a.usuario_id = profissional and a.revogada_em is null;
  perform public.claims_diario_fixture(profissional,sessao_prof,'oauth');
  set local role authenticated;
  resposta := api.registrar_contato_coordenacao(diario,comando->'tarefa');
  reset role;
  if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'REVOGADO_REPETIU_CONTATO: %', resposta;
  end if;
end $$;
rollback;
\ir ../drafts/20261212800001_contato_coordenacao_rollback.sql
