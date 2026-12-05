\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261128100000_configuracao_sistema_faixa.sql
\ir ../migrations/20261202210000_etapas_e_andamento.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
-- J4 já instalada: o papel dela recebe EXECUTE na regra única (sem ele, a base de produção
-- aplica a migration sem o papel, em verificar:banco).
create role ffcmapp_meus_casos_owner nologin;
\ir ../migrations/20261208100000_central_atencao.sql

-- J3 (FR-100, FR-101): positivos e negativos da regra de atenção e dos indicadores.
begin;
create function pg_temp.pedir(rpc text, sid uuid, entrada jsonb default '{}', assinar boolean default true)
returns jsonb language plpgsql as $$
declare
  resposta jsonb;
  pedido uuid := gen_random_uuid();
  transporte jsonb;
begin
  if assinar then
    transporte := public.acessos_assinar_fixture(entrada || jsonb_build_object('request_id', pedido),
      case rpc when 'atencao' then 'api.operacao_atencao' else 'api.operacao_indicadores' end);
  end if;
  set local role authenticated;
  if rpc = 'atencao' then resposta := api.operacao_atencao(sid, pedido, transporte);
  else resposta := api.operacao_indicadores(sid, pedido, transporte); end if;
  reset role;
  return resposta;
end $$;

-- Atestado assinado para outra operação: o banco recusa.
create function pg_temp.pedir_com(rpc text, sid uuid, operacao text) returns jsonb language plpgsql as $$
declare resposta jsonb; pedido uuid := gen_random_uuid(); transporte jsonb;
begin
  transporte := public.acessos_assinar_fixture(jsonb_build_object('request_id', pedido), operacao);
  set local role authenticated;
  if rpc = 'atencao' then resposta := api.operacao_atencao(sid, pedido, transporte);
  else resposta := api.operacao_indicadores(sid, pedido, transporte); end if;
  reset role;
  return resposta;
end $$;

-- Instante ao meio-dia de São Paulo, `dias` antes de hoje: evita a virada do dia civil.
create function pg_temp.dia(dias integer) returns timestamptz language sql as $$
  select (((clock_timestamp() at time zone 'America/Sao_Paulo')::date - dias)::timestamp + time '12:00')
    at time zone 'America/Sao_Paulo'
$$;
create function pg_temp.data(dias integer) returns text language sql as $$
  select to_char((clock_timestamp() at time zone 'America/Sao_Paulo')::date - dias, 'YYYY-MM-DD')
$$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  pa constant uuid := '44000000-0000-4000-8000-000000000001';
  pb constant uuid := '44000000-0000-4000-8000-000000000002';
  pc constant uuid := '44000000-0000-4000-8000-000000000003';
  pd constant uuid := '44000000-0000-4000-8000-000000000004';
  pf constant uuid := '44000000-0000-4000-8000-000000000006';
  profissional uuid;
  colega uuid;
  familiar uuid;
  sid_prof uuid := gen_random_uuid();
  sid_fam uuid := gen_random_uuid();
  envelope jsonb := public.acessos_envelope_fixture();
  relato_a uuid := gen_random_uuid();
  relato_b uuid := gen_random_uuid();
  relato_a2 uuid := gen_random_uuid();
  so_equipe_a2 uuid := gen_random_uuid();
  relato_b2 uuid := gen_random_uuid();
  resposta_b2 uuid := gen_random_uuid();
  relato_b3 uuid := gen_random_uuid();
  resposta_b3 uuid := gen_random_uuid();
  sid_cm uuid := gen_random_uuid();
  resposta_b uuid := gen_random_uuid();
  evolucao_a uuid := gen_random_uuid();
  auditoria_d uuid := gen_random_uuid();
  r jsonb;
begin
  if has_function_privilege('anon', 'api.operacao_atencao(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.operacao_indicadores(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.casos_em_atencao(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.motivos_atencao(uuid[])', 'execute')
    or has_function_privilege('authenticated', 'operacao.central_admitir(uuid,uuid,jsonb,text,text[])', 'execute')
    or not has_function_privilege('authenticated', 'api.operacao_atencao(uuid,uuid,jsonb)', 'execute')
    or has_column_privilege('ffcmapp_central_atencao_owner', 'cadastro.diario_registro_versao', 'conteudo_cifrado', 'select')
    or has_column_privilege('ffcmapp_central_atencao_owner', 'cadastro.turno', 'parametros', 'select')
    or has_column_privilege('ffcmapp_central_atencao_owner', 'cadastro.turno_escala_versao', 'motivo_cifrado', 'select')
    or has_column_privilege('ffcmapp_central_atencao_owner', 'identidade.configuracao_sistema', 'valor', 'update')
  then raise exception 'CENTRAL_GRANTS_AMPLOS'; end if;
  if not has_function_privilege('ffcmapp_meus_casos_owner', 'operacao.motivos_atencao(uuid[])', 'execute')
    or has_function_privilege('ffcmapp_meus_casos_owner', 'operacao.casos_em_atencao(uuid,uuid,jsonb)', 'execute')
  then raise exception 'CENTRAL_GRANT_J4'; end if;
  if (select valor from identidade.configuracao_sistema where chave = 'ffcm.atencao.dias_sem_registro') <> '7'::jsonb
  then raise exception 'CENTRAL_X_PADRAO'; end if;
  begin
    update identidade.configuracao_sistema set valor = '91' where chave = 'ffcm.atencao.dias_sem_registro';
    raise exception 'CENTRAL_X_FORA_DA_FAIXA_ACEITO';
  exception when check_violation then null;
  end;

  select usuario_id into strict profissional from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict colega from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict familiar from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  insert into auth.sessions values (sid_prof, profissional, null), (sid_fam, familiar, null), (sid_cm, colega, null);

  -- FR-115: sem relato no período, a mediana é nula (não zero) e ninguém aguarda.
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  r := pg_temp.pedir('indicadores', sid_admin);
  if r->'familia' is distinct from
    '{"aguardando":0,"mais_antigo":null,"respondidos_30d":0,"mediana_dias_30d":null}'::jsonb
  then raise exception 'CENTRAL_FAMILIA_VAZIA: %', r; end if;

  insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id, criado_em) values
    (pc, envelope, admin, pg_temp.dia(30)), (pd, envelope, admin, pg_temp.dia(30)), (pf, envelope, admin, pg_temp.dia(30));
  -- Os casos da fixture nasceram agora: recuam para que só os registros decidam.
  alter table cadastro.paciente disable trigger user;
  update cadastro.paciente set criado_em = pg_temp.dia(30) where id in (pa, pb);
  alter table cadastro.paciente enable trigger user;
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), pa, profissional, admin, envelope),
           (gen_random_uuid(), pa, familiar, admin, envelope);

  -- A: evolução há 8 dias e relato da família com retorno pedido há 2 dias, sem resposta.
  insert into cadastro.diario_registro(id, paciente_id, tipo, autor_usuario_id, criado_em) values
    (evolucao_a, pa, 'evolucao_profissional', admin, pg_temp.dia(8)),
    (relato_a, pa, 'relato_familiar', familiar, pg_temp.dia(2)),
    (relato_b, pb, 'relato_familiar', familiar, pg_temp.dia(4)),
    (resposta_b, pb, 'evolucao_profissional', admin, pg_temp.dia(3)),
    (relato_a2, pb, 'relato_familiar', familiar, pg_temp.dia(5)),
    (so_equipe_a2, pb, 'evolucao_profissional', admin, pg_temp.dia(4)),
    (relato_b2, pb, 'relato_familiar', familiar, pg_temp.dia(10)),
    (resposta_b2, pb, 'evolucao_profissional', admin, pg_temp.dia(8)),
    (relato_b3, pb, 'relato_familiar', familiar, pg_temp.dia(12)),
    (resposta_b3, pb, 'evolucao_profissional', admin, pg_temp.dia(7));
  insert into cadastro.diario_registro_versao(id, diario_registro_id, versao, estado, audiencia,
    retorno_solicitado, responde_registro_id, conteudo_cifrado, criado_por_usuario_id, criado_em) values
    (gen_random_uuid(), evolucao_a, 1, 'publicado', 'equipe', false, null, envelope, admin, pg_temp.dia(8)),
    (gen_random_uuid(), relato_a, 1, 'publicado', 'equipe_e_familia', true, null, envelope, familiar, pg_temp.dia(2)),
    -- B: o retorno pedido foi respondido à família, e a evolução tem 3 dias.
    (gen_random_uuid(), relato_b, 1, 'publicado', 'equipe_e_familia', true, null, envelope, familiar, pg_temp.dia(4)),
    (gen_random_uuid(), resposta_b, 1, 'publicado', 'equipe_e_familia', false, relato_b, envelope, admin, pg_temp.dia(3)),
    -- B: um relato foi respondido só para a equipe; continua aguardando retorno.
    (gen_random_uuid(), relato_a2, 1, 'publicado', 'equipe_e_familia', true, null, envelope, familiar, pg_temp.dia(5)),
    (gen_random_uuid(), so_equipe_a2, 1, 'publicado', 'equipe', false, relato_a2, envelope, admin, pg_temp.dia(4)),
    -- B: retornos em 2 e 5 dias (mais o de 1 dia acima): mediana 2.
    (gen_random_uuid(), relato_b2, 1, 'publicado', 'equipe_e_familia', true, null, envelope, familiar, pg_temp.dia(10)),
    (gen_random_uuid(), resposta_b2, 1, 'publicado', 'equipe_e_familia', false, relato_b2, envelope, admin, pg_temp.dia(8)),
    (gen_random_uuid(), relato_b3, 1, 'publicado', 'equipe_e_familia', true, null, envelope, familiar, pg_temp.dia(12)),
    (gen_random_uuid(), resposta_b3, 1, 'publicado', 'equipe_e_familia', false, relato_b3, envelope, admin, pg_temp.dia(7));

  -- D: encerrado, sem registro, não pede atenção.
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (auditoria_d, admin, 'fixture', 'acompanhamento', 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), pd, 1, 'encerrado', auditoria_d, admin);
  -- Encerrado com responsável não entra na carga do CM.
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values ('46000000-0000-4000-8000-000000000004', admin, 'fixture', 'acompanhamento', 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), pd, 2, 'encerrado', colega, '46000000-0000-4000-8000-000000000004', admin);

  -- F: revisão acordada para 3 dias atrás e turno encerrado ontem.
  insert into cadastro.acordo_acompanhamento(id, paciente_id, versao, dias_entre_atualizacoes,
    dias_antecedencia_revisao, dias_retorno_encaminhamento, proxima_revisao_em, ator_usuario_id)
    values (gen_random_uuid(), pf, 1, null, 5, 30, (pg_temp.data(3))::date, admin);
  insert into cadastro.turno(id, paciente_id, profissional_usuario_id, aberto_em, encerrado_em, situacao, parametros)
    values (gen_random_uuid(), pf, colega, pg_temp.dia(1) - interval '2 hours', pg_temp.dia(1), 'encerrado', '{}');

  -- Administradora: A (2 motivos), C (nunca registrou), B (relato respondido só à equipe), F (pendência vencida). D fora.
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  r := pg_temp.pedir('atencao', sid_admin);
  if r->>'total' is distinct from '4' or (r->>'dias_sem_registro')::int is distinct from 7
    or r#>>'{casos,0,paciente_id}' is distinct from pa::text
    or r#>'{casos,0,motivos}' is distinct from jsonb_build_array(
      jsonb_build_object('motivo', 'familia_sem_retorno', 'desde', pg_temp.data(2)),
      jsonb_build_object('motivo', 'sem_registro', 'desde', pg_temp.data(8)))
    or r#>>'{casos,1,paciente_id}' is distinct from pc::text
    or r#>'{casos,1,motivos}' is distinct from '[{"motivo":"sem_registro","desde":null}]'::jsonb
    or r#>>'{casos,2,paciente_id}' is distinct from pb::text
    or r#>'{casos,2,motivos}' is distinct from jsonb_build_array(
      jsonb_build_object('motivo', 'familia_sem_retorno', 'desde', pg_temp.data(5)))
    or r#>>'{casos,3,paciente_id}' is distinct from pf::text
    or r#>'{casos,3,motivos}' is distinct from jsonb_build_array(
      jsonb_build_object('motivo', 'pendencia_vencida', 'desde', pg_temp.data(3)))
    or jsonb_array_length(r->'pacientes') is distinct from 4
    or r ? 'erro' or r::text ~ 'valor|recebid|repasse'
  then raise exception 'CENTRAL_ADMIN: %', r; end if;

  -- Página: limite 1 devolve o cursor; o cursor devolve o segundo.
  r := pg_temp.pedir('atencao', sid_admin, '{"limite":"1"}');
  if jsonb_array_length(r->'casos') <> 1 or r->>'proximo_cursor' is distinct from '1'
    or jsonb_array_length(r->'pacientes') <> 1
    or pg_temp.pedir('atencao', sid_admin, '{"limite":"1","cursor":"1"}')#>>'{casos,0,paciente_id}' is distinct from pc::text
    or pg_temp.pedir('atencao', sid_admin, '{"limite":"1","cursor":"3"}')->>'proximo_cursor' is not null
  then raise exception 'CENTRAL_PAGINA: %', r; end if;

  -- Alterar X muda a marcação: com 10, A sai de "sem registro" (8 dias); C continua.
  update identidade.configuracao_sistema set valor = '10' where chave = 'ffcm.atencao.dias_sem_registro';
  r := pg_temp.pedir('atencao', sid_admin, jsonb_build_object('paciente_id', pa));
  if r->>'dias_sem_registro' is distinct from '10'
    or r#>'{casos,0,motivos}' is distinct from jsonb_build_array(
      jsonb_build_object('motivo', 'familia_sem_retorno', 'desde', pg_temp.data(2)))
    or pg_temp.pedir('atencao', sid_admin, jsonb_build_object('paciente_id', pc))->>'total' is distinct from '1'
  then raise exception 'CENTRAL_X_ALTERADO: %', r; end if;
  update identidade.configuracao_sistema set valor = '7' where chave = 'ffcm.atencao.dias_sem_registro';

  -- Resolver a pendência tira F da atenção.
  insert into cadastro.pendencia_tratativa(id, paciente_id, tipo, chave_origem, acao, ator_usuario_id)
    values (gen_random_uuid(), pf, 'revisao_proxima', 'revisao:' || pg_temp.data(3), 'resolvida', admin);
  if pg_temp.pedir('atencao', sid_admin, jsonb_build_object('paciente_id', pf))->>'total' is distinct from '0'
  then raise exception 'CENTRAL_PENDENCIA_RESOLVIDA'; end if;

  -- Entradas recusadas e transporte sem atestado.
  if pg_temp.pedir('atencao', sid_admin, '{"limite":"51"}')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.pedir('atencao', sid_admin, '{"cursor":"-1"}')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.pedir('atencao', sid_admin, '{"paciente_id":"x"}')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.pedir('atencao', sid_admin, '{"extra":"1"}')#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir('atencao', sid_admin, assinar => false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir('indicadores', sid_admin, assinar => false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir('atencao', gen_random_uuid())#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    or pg_temp.pedir_com('atencao', sid_admin, 'api.operacao_indicadores')#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_com('indicadores', sid_admin, 'api.agenda_periodo')#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'CENTRAL_ENTRADA'; end if;

  -- Indicadores de operação, sem financeiro.
  insert into cadastro.turno(id, paciente_id, profissional_usuario_id, aberto_em, encerrado_em, situacao, parametros)
    values (gen_random_uuid(), pa, profissional, pg_temp.dia(0) - interval '1 hour', null, 'aberto', '{}'),
           (gen_random_uuid(), pb, colega, pg_temp.dia(2), null, 'aberto', '{}'),
           -- Plantão noturno aberto há menos de 24 h continua em andamento.
           (gen_random_uuid(), pf, admin, clock_timestamp() - interval '10 hours', null, 'aberto', '{}');
  insert into cadastro.turno_escala_versao(escala_id, versao, anterior, paciente_id, profissional_previsto_usuario_id,
    inicio_previsto, fim_previsto, tipo, autor_usuario_id)
    values (gen_random_uuid(), 1, null, pa, profissional, pg_temp.dia(0), pg_temp.dia(0) + interval '6 hours', 'previsto', admin),
           (gen_random_uuid(), 1, null, pa, profissional, pg_temp.dia(1), pg_temp.dia(1) + interval '6 hours', 'previsto', admin);
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.etapas_caso.ativo';
  -- B1: responsáveis vigentes. B fica sem responsável; D está encerrado.
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    select x, admin, 'fixture', 'acompanhamento', 'permitido', gen_random_uuid()
    from unnest(array['46000000-0000-4000-8000-000000000001', '46000000-0000-4000-8000-000000000003',
      '46000000-0000-4000-8000-000000000006']::uuid[]) x;
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), pa, 1, 'ativo', colega, '46000000-0000-4000-8000-000000000001', admin),
           (gen_random_uuid(), pc, 1, 'ativo', profissional, '46000000-0000-4000-8000-000000000003', admin),
           (gen_random_uuid(), pf, 1, 'ativo', colega, '46000000-0000-4000-8000-000000000006', admin);
  -- C ganha revisão vencida: a carga do profissional passa a mostrar pendência vencida.
  insert into cadastro.acordo_acompanhamento(id, paciente_id, versao, dias_entre_atualizacoes,
    dias_antecedencia_revisao, dias_retorno_encaminhamento, proxima_revisao_em, ator_usuario_id)
    values (gen_random_uuid(), pc, 1, null, 5, 30, (pg_temp.data(2))::date, admin);
  r := pg_temp.pedir('indicadores', sid_admin);
  if r->>'data' is distinct from pg_temp.data(0)
    or r#>>'{casos,total}' is distinct from '5'
    or r#>>'{casos,por_situacao,encerrado}' is distinct from '1'
    or r#>>'{casos,por_situacao,ativo}' is distinct from '3'
    or r#>>'{casos,sem_situacao}' is distinct from '1'
    or r#>'{casos,por_etapa}' is distinct from '{}'::jsonb
    or r->'turnos' is distinct from '{"previstos_hoje":1,"em_andamento":2,"encerrados_hoje":0,"nao_encerrados":1}'::jsonb
    -- B2: A aguarda há 2 dias; B foi respondido em 24 h, dentro dos 30 dias.
    or r->'familia' is distinct from jsonb_build_object('aguardando', 2, 'mais_antigo', pg_temp.data(5),
      'respondidos_30d', 3, 'mediana_dias_30d', 2.0)
    -- A resposta não leva nome, texto nem id de paciente ou de registro.
    or r::text ~ '44000000-0000-4000-8000'
    or exists (select 1 from unnest(array[relato_a, relato_b, relato_a2, so_equipe_a2, relato_b2, resposta_b2,
      relato_b3, resposta_b3, resposta_b, evolucao_a]) x where r::text like '%' || x::text || '%')
    -- B1: CM com A (em atenção) e F (pendência resolvida); profissional com C (sem registro).
    or r#>>'{carteira,casos_sem_responsavel}' is distinct from '1'
    or r#>>'{carteira,sem_responsavel_em_atencao}' is distinct from '1'
    or jsonb_array_length(r#>'{carteira,responsaveis}') is distinct from 2
    or (r#>'{carteira,responsaveis,0}') - 'nome' is distinct from jsonb_build_object('responsavel_id', colega,
      'casos', 2, 'em_atencao', 1, 'com_pendencia_vencida', 0)
    or (r#>'{carteira,responsaveis,1}') - 'nome' is distinct from jsonb_build_object('responsavel_id', profissional,
      'casos', 1, 'em_atencao', 1, 'com_pendencia_vencida', 1)
    or not (r#>'{carteira,responsaveis,0}' ? 'nome')
    or r::text ~ 'valor|recebid|repasse|despesa'
  then raise exception 'CENTRAL_INDICADORES: %', r; end if;
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.etapas_caso.ativo';
  if pg_temp.pedir('indicadores', sid_admin)#>'{casos,por_etapa}' is distinct from 'null'::jsonb
  then raise exception 'CENTRAL_ETAPAS_DESLIGADAS'; end if;

  -- Ponto de extensão J9: sem a função, nenhum plano vencido; instalada sem EXECUTE para o owner,
  -- continua ausente; com EXECUTE, o motivo entra com a data de referência.
  create function operacao.planos_vencidos(p uuid[]) returns table(paciente_id uuid, desde date)
    language sql stable as $f$ select x, current_date - 5 from unnest(p) x
      where x = '44000000-0000-4000-8000-000000000003' $f$;
  revoke all on function operacao.planos_vencidos(uuid[]) from public;
  if pg_temp.pedir('atencao', sid_admin, jsonb_build_object('paciente_id', pc))::text like '%plano_vencido%'
  then raise exception 'CENTRAL_EXTENSAO_SEM_GRANT'; end if;
  grant execute on function operacao.planos_vencidos(uuid[]) to ffcmapp_central_atencao_owner;
  r := pg_temp.pedir('atencao', sid_admin, jsonb_build_object('paciente_id', pc));
  if r#>'{casos,0,motivos}' is distinct from jsonb_build_array(
      jsonb_build_object('motivo', 'pendencia_vencida', 'desde', pg_temp.data(2)),
      jsonb_build_object('motivo', 'plano_vencido', 'desde', to_char(current_date - 5, 'YYYY-MM-DD')),
      jsonb_build_object('motivo', 'sem_registro', 'desde', null))
  then raise exception 'CENTRAL_EXTENSAO: %', r; end if;
  drop function operacao.planos_vencidos(uuid[]);

  -- Profissional: só o caso com vínculo; caso sem vínculo é recusado, e indicadores também.
  perform public.acessos_claims_fixture(profissional, sid_prof, 'password');
  set local role authenticated;
  r := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if r#>>'{usuario,id}' is distinct from profissional::text then raise exception 'CENTRAL_ADMISSAO_PROF: %', r; end if;
  r := pg_temp.pedir('atencao', sid_prof);
  if r->>'total' is distinct from '1' or r#>>'{casos,0,paciente_id}' is distinct from pa::text
    or r::text like '%' || pc::text || '%' or r::text like '%' || pf::text || '%'
    or pg_temp.pedir('atencao', sid_prof, jsonb_build_object('paciente_id', pc))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir('indicadores', sid_prof)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'CENTRAL_PROFISSIONAL: %', r; end if;
  if not exists (select 1 from auditoria.evento where ator_usuario_id = profissional
      and acao = 'api.operacao_indicadores' and resultado = 'negado')
    or not exists (select 1 from auditoria.evento where ator_usuario_id = profissional
      and acao = 'api.operacao_atencao' and resultado = 'negado')
  then raise exception 'CENTRAL_AUDITORIA_NEGADA'; end if;

  -- CM (perfil profissional responsável) também não lê os indicadores da operação.
  perform public.acessos_claims_fixture(colega, sid_cm, 'password');
  set local role authenticated;
  r := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if r#>>'{usuario,funcao}' is distinct from 'case_manager'
    or pg_temp.pedir('indicadores', sid_cm)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'CENTRAL_CM_INDICADORES: %', r; end if;
  if not exists (select 1 from auditoria.evento where ator_usuario_id = colega
      and acao = 'api.operacao_indicadores' and resultado = 'negado')
  then raise exception 'CENTRAL_CM_AUDITORIA'; end if;
  perform public.acessos_claims_fixture(profissional, sid_prof, 'password');

  -- Revogar o vínculo retira o caso e recusa a consulta direta.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope where paciente_id = pa and usuario_id = profissional;
  if pg_temp.pedir('atencao', sid_prof)->>'total' is distinct from '0'
    or pg_temp.pedir('atencao', sid_prof, jsonb_build_object('paciente_id', pa))#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'CENTRAL_REVOGACAO'; end if;

  -- Família: nenhuma das duas leituras.
  perform public.acessos_claims_fixture(familiar, sid_fam, 'password');
  set local role authenticated;
  r := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if r#>>'{usuario,id}' is distinct from familiar::text
    or pg_temp.pedir('atencao', sid_fam)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir('indicadores', sid_fam)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'CENTRAL_FAMILIA: %', r; end if;
end $$;
rollback;
