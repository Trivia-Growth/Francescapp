-- J4a (FR-102, FR-103): "Meus casos" e o gate "responsável vigente" no Acesso da família.
-- Prova: titular e substituto vigente veem os seus casos na ordem da regra de atenção, com
-- os casos em que só atuam à parte; o contrato com J3 e J9 é exercitado por funções
-- fictícias com as mesmas assinaturas. Pré-autorizar, listar e cancelar o acesso da família:
-- CM responsável aceito; CM de outro caso, profissional comum, ex-responsável e responsável
-- com vínculo revogado recusados, sem efeito e com a recusa auditada. Dados fictícios.
\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261126200000_financeiro_concessao.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql

-- Contrato de J3 e J9 (assinaturas de #220 e do pedido à J9). As versões reais conferem o
-- alcance dentro delas; aqui só a forma e a ordem importam.
create function operacao.motivos_atencao(p_paciente_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb) from (values
    (1, '44000000-0000-4000-8000-000000000003'::uuid, jsonb_build_object(
      'paciente_id', '44000000-0000-4000-8000-000000000003', 'motivos', jsonb_build_array(
        jsonb_build_object('motivo', 'pendencia_vencida', 'desde', '2020-11-01'),
        jsonb_build_object('motivo', 'sem_registro', 'desde', null)))),
    (2, '44000000-0000-4000-8000-000000000004'::uuid, jsonb_build_object(
      'paciente_id', '44000000-0000-4000-8000-000000000004', 'motivos', jsonb_build_array(
        jsonb_build_object('motivo', 'familia_sem_retorno', 'desde', '2020-11-15'))))
  ) x(o, id, v) where x.id = any (p_paciente_ids)
$$;
create function operacao.proximas_revisoes_plano(p_paciente_ids uuid[])
returns table (paciente_id uuid, proxima_revisao date, estado text)
language sql stable security definer set search_path = '' as $$
  select x.id, x.d, x.e from (values
    ('44000000-0000-4000-8000-000000000001'::uuid, date '2020-12-10', 'em_dia')) x(id, d, e)
  where x.id = any (p_paciente_ids)
$$;
revoke all on function operacao.motivos_atencao(uuid[]), operacao.proximas_revisoes_plano(uuid[])
  from public, anon, authenticated, service_role;

\ir ../migrations/20261208400000_meus_casos_gestao_caso.sql

create function pg_temp.meus_casos(sid uuid, caso uuid default null, assinar boolean default true)
returns jsonb language plpgsql as $$
declare resposta jsonb; pedido uuid := gen_random_uuid(); transporte jsonb;
begin
  if assinar then
    transporte := public.acessos_assinar_fixture(jsonb_strip_nulls(jsonb_build_object(
      'paciente_id', caso, 'request_id', pedido)), 'api.meus_casos');
  end if;
  set local role authenticated;
  resposta := api.meus_casos(sid, pedido, transporte);
  reset role;
  return resposta;
end $$;

create function pg_temp.papeis(resposta jsonb) returns text language sql as $$
  select string_agg(right(c->>'paciente_id', 1) || ':' || (c->>'papel'), ',' order by o)
  from jsonb_array_elements(resposta->'casos') with ordinality x(c, o)
$$;

create function pg_temp.preautorizar(convite uuid, acesso uuid default gen_random_uuid()) returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); resposta jsonb; t jsonb;
begin
  t := public.acessos_assinar_fixture(jsonb_build_object(
    'request_id', pedido, 'convite_id', convite, 'acesso_id', acesso,
    'motivo_cifrado', public.acessos_envelope_fixture(), 'digest_autorizacao', 'dg-' || convite),
    'api.preautorizar_acesso_familiar');
  set local role authenticated;
  resposta := api.preautorizar_acesso_familiar_privado(t);
  reset role;
  return resposta;
end $$;

create function pg_temp.listar(caso uuid) returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
  set local role authenticated;
  resposta := api.listar_preautorizacoes_familiares_privado(gen_random_uuid(), caso);
  reset role;
  return resposta;
end $$;

create function pg_temp.cancelar(convite uuid, chave text default null) returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); resposta jsonb; t jsonb;
begin
  t := public.acessos_assinar_fixture(jsonb_build_object(
    'request_id', pedido, 'convite_id', convite, 'motivo_cifrado', public.acessos_envelope_fixture(),
    'chave_idempotencia', coalesce(chave, pedido::text), 'digest_idempotencia', repeat('d', 43)),
    'api.cancelar_preautorizacao_familiar');
  set local role authenticated;
  resposta := api.cancelar_preautorizacao_familiar_privado(t);
  reset role;
  return resposta;
end $$;

create function pg_temp.entrar(usuario uuid, sid uuid, metodo text) returns void language plpgsql as $$
begin
  perform public.acessos_claims_fixture(usuario, sid, metodo);
end $$;

begin;
do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  a constant uuid := '44000000-0000-4000-8000-000000000001';
  b constant uuid := '44000000-0000-4000-8000-000000000002';
  c constant uuid := '44000000-0000-4000-8000-000000000003';
  d constant uuid := '44000000-0000-4000-8000-000000000004';
  e constant uuid := '44000000-0000-4000-8000-000000000005';
  cm uuid; cm2 uuid; sid_cm2 uuid; prof uuid; familiar uuid;
  sid_cm uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid();
  sid_fam uuid := gen_random_uuid();
  env jsonb := public.acessos_envelope_fixture();
  convite_a1 uuid := gen_random_uuid(); convite_a2 uuid := gen_random_uuid();
  convite_a3 uuid := gen_random_uuid(); convite_b uuid := gen_random_uuid();
  convite_c uuid := gen_random_uuid(); convite_v uuid := gen_random_uuid();
  vinculo_prof uuid; acesso_familia uuid; familiar2 uuid;
  r jsonb;
  antes bigint;
  aud uuid;
  escala uuid := gen_random_uuid();
begin
  -- Fronteiras de privilégio: nada além da API e do gate para a aplicação.
  if has_function_privilege('anon', 'api.meus_casos(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.meus_casos(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.meus_casos(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'cadastro.gere_caso(uuid,uuid)', 'execute')
    or has_function_privilege('ffcmapp_meus_casos_owner', 'cadastro.gere_caso(uuid,uuid)', 'execute')
    or not has_function_privilege('ffcmapp_meus_casos_owner', 'operacao.motivos_atencao(uuid[])', 'execute')
    or not has_function_privilege('ffcmapp_meus_casos_owner', 'operacao.proximas_revisoes_plano(uuid[])', 'execute')
    or has_column_privilege('ffcmapp_meus_casos_owner', 'cadastro.turno', 'parametros', 'select')
    or has_column_privilege('ffcmapp_meus_casos_owner', 'cadastro.diario_registro_versao', 'conteudo_cifrado', 'select')
    or has_table_privilege('ffcmapp_meus_casos_owner', 'cadastro.acesso_paciente', 'insert,update,delete')
    or exists (select 1 from pg_auth_members m where m.roleid = 'ffcmapp_meus_casos_owner'::regrole)
    or (select rolcanlogin or rolbypassrls or rolsuper from pg_roles where rolname = 'ffcmapp_meus_casos_owner')
  then raise exception 'MEUS_CASOS_PRIVILEGIOS_AMPLOS'; end if;

  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id, sid into strict cm2, sid_cm2 from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familiar from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  select usuario_id into strict familiar2 from acessos_contas_fixture where funcao = 'familia' and metodo = 'google_workspace';
  update identidade.sessao set encerrada_em = null where session_id = sid_cm2;
  insert into auth.sessions values (sid_cm, cm, null), (sid_prof, prof, null), (sid_fam, familiar, null);
  foreach aud in array array[cm, prof, familiar] loop
    perform pg_temp.entrar(aud, case aud when cm then sid_cm when prof then sid_prof else sid_fam end, 'password');
    set local role authenticated;
    r := api.admitir_sessao_interna_nativa(gen_random_uuid());
    reset role;
    if r#>>'{usuario,id}' is distinct from aud::text then raise exception 'MEUS_CASOS_ADMISSAO: %', r; end if;
  end loop;

  -- Casos: A (cm titular, cm2 substituto vigente), B (cm2 titular; cm sem vínculo),
  -- C e D (cm titular), E (prof titular; cm só atua). Encerrado não aparece.
  insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id)
    values (c, env, admin), (d, env, admin), (e, env, admin);
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), x.p, x.u, admin, env from (values
      (a, cm), (a, cm2), (a, prof), (a, familiar), (b, cm2), (c, cm), (d, cm), (e, cm), (e, prof)) x(p, u);
  foreach aud in array array[a, b, c, d, e] loop
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', aud, 'permitido', gen_random_uuid());
    insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
      values (gen_random_uuid(), aud, 1, 'ativo',
        case aud when b then cm2 when e then prof else cm end,
        (select x.id from auditoria.evento x where x.objeto_id = aud order by x.instante desc limit 1), admin);
  end loop;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'api.registrar_substituicao_cm', 'paciente', a, 'permitido', gen_random_uuid())
    returning id into aud;
  insert into cadastro.substituicao_case_manager(id, paciente_id, versao, responsavel_usuario_id,
      substituto_usuario_id, inicio, fim, motivo_cifrado, auditoria_id, registrada_por_usuario_id)
    values (gen_random_uuid(), a, 1, cm, cm2, clock_timestamp() - interval '1 day',
      clock_timestamp() + interval '6 days', env, aud, admin);
  insert into cadastro.turno_escala_versao
    (escala_id, versao, anterior, paciente_id, profissional_previsto_usuario_id, profissional_assumiu_usuario_id,
      inicio_previsto, fim_previsto, tipo, motivo_cifrado, autor_usuario_id)
    values (escala, 1, null, a, prof, null, clock_timestamp() + interval '1 day',
      clock_timestamp() + interval '1 day 4 hours', 'previsto', null, admin);
  insert into cadastro.turno(id, paciente_id, profissional_usuario_id, aberto_em, encerrado_em, situacao, parametros)
    values (gen_random_uuid(), c, prof, clock_timestamp() - interval '2 hours', null, 'aberto', '{}');

  -- 1. Titular: responsáveis primeiro pela regra de J3 (C com dois motivos, D com um, A
  -- sem motivo), depois os casos em que só atua (E). B, sem vínculo, nunca aparece.
  perform pg_temp.entrar(cm, sid_cm, 'password');
  r := pg_temp.meus_casos(sid_cm);
  if pg_temp.papeis(r) is distinct from '3:titular,4:titular,1:titular,5:atuo'
    or r->>'motivos_disponiveis' is distinct from 'true' or r->>'revisao_disponivel' is distinct from 'true'
    or jsonb_array_length(r#>'{casos,0,motivos}') is distinct from 2
    or not (r#>'{casos,0,motivos,1}' ? 'desde') or r#>>'{casos,0,motivos,1,desde}' is not null
    or jsonb_array_length(r#>'{casos,2,motivos}') is distinct from 0
    or r#>>'{casos,2,proxima_revisao,data}' is distinct from '2020-12-10'
    or r#>>'{casos,2,proximo_turno,profissional_id}' is distinct from prof::text
    or r#>>'{casos,0,turno_aberto,profissional_id}' is distinct from prof::text
    or r::text like '%' || b::text || '%'
    or jsonb_array_length(r->'pacientes') is distinct from 4
    or jsonb_array_length(r->'profissionais') is distinct from 1
  then raise exception 'MEUS_CASOS_TITULAR: %', r; end if;
  if pg_temp.papeis(pg_temp.meus_casos(sid_cm, a)) is distinct from '1:titular'
    or jsonb_array_length(pg_temp.meus_casos(sid_cm, b)->'casos') is distinct from 0
    or pg_temp.meus_casos(sid_cm, assinar => false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'MEUS_CASOS_FILTRO_ATESTADO'; end if;
  if (select count(*) from auditoria.evento x where x.ator_usuario_id = cm and x.acao = 'api.meus_casos'
      and x.resultado = 'negado' and x.rota = 'GET /api/meus-casos') is distinct from 1::bigint
  then raise exception 'MEUS_CASOS_RECUSA_NAO_AUDITADA'; end if;

  -- 2. Substituto vigente: A como substituto; B como titular.
  perform pg_temp.entrar(cm2, sid_cm2, 'oauth');
  if pg_temp.papeis(pg_temp.meus_casos(sid_cm2)) is distinct from '1:substituto,2:titular'
  then raise exception 'MEUS_CASOS_SUBSTITUTO: %', pg_temp.meus_casos(sid_cm2); end if;

  -- 3. Profissional comum: só atua em A; é titular de E.
  perform pg_temp.entrar(prof, sid_prof, 'password');
  if pg_temp.papeis(pg_temp.meus_casos(sid_prof)) is distinct from '5:titular,1:atuo'
  then raise exception 'MEUS_CASOS_PROFISSIONAL: %', pg_temp.meus_casos(sid_prof); end if;

  -- 4. Família é recusada; Administradora sem responsabilidade recebe lista vazia.
  perform pg_temp.entrar(familiar, sid_fam, 'password');
  if pg_temp.meus_casos(sid_fam)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'MEUS_CASOS_FAMILIA'; end if;
  perform pg_temp.entrar(admin, sid_admin, 'oauth');
  if jsonb_array_length(pg_temp.meus_casos(sid_admin)->'casos') is distinct from 0
  then raise exception 'MEUS_CASOS_ADMIN_SEM_RESPONSABILIDADE'; end if;

  -- 5. Acesso da família. Convites fictícios pendentes em A, B e C.
  insert into identidade.convite_familiar(id, paciente_id, email_hmac, digest_entrada, email_cifrado,
      motivo_cifrado, criado_por_usuario_id)
    select x.id, x.p, 'hmac-' || x.id, 'dig-' || x.id, env, env, admin
    from (values (convite_a1, a), (convite_a2, a), (convite_a3, a), (convite_b, b), (convite_c, c), (convite_v, a)) x(id, p);

  -- CM titular pré-autoriza no próprio caso, com auditoria de autor e caso.
  perform pg_temp.entrar(cm, sid_cm, 'password');
  r := pg_temp.preautorizar(convite_a1);
  if r->>'ok' is distinct from 'true'
    or not exists (select 1 from identidade.convite_familiar x where x.id = convite_a1
      and x.acesso_autorizado_por = cm and x.acesso_preautorizado_id is not null)
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm
      and x.acao = 'preautorizar_acesso_familiar' and x.objeto_id = convite_a1 and x.resultado = 'permitido')
  then raise exception 'FAMILIA_CM_TITULAR_PREAUTORIZA: %', r; end if;
  if pg_temp.preautorizar(convite_a3)->>'ok' is distinct from 'true'
  then raise exception 'FAMILIA_CM_TITULAR_PREAUTORIZA_A3'; end if;
  r := pg_temp.listar(a);
  if r->>'ok' is distinct from 'true' or jsonb_array_length(r#>'{dados,itens}') is distinct from 4
  then raise exception 'FAMILIA_CM_TITULAR_LISTA: %', r; end if;

  -- CM de outro caso (B: sem vínculo nem responsabilidade): recusa sem efeito, auditada.
  r := pg_temp.preautorizar(convite_b);
  if r->>'codigo' is distinct from 'sem_permissao'
    or exists (select 1 from identidade.convite_familiar x where x.id = convite_b and x.acesso_preautorizado_id is not null)
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm
      and x.acao = 'preautorizar_acesso_familiar' and x.objeto_id = convite_b and x.resultado = 'negado')
    or pg_temp.listar(b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.preautorizar(gen_random_uuid())->>'codigo' is distinct from 'sem_permissao'
  then raise exception 'FAMILIA_CM_OUTRO_CASO: %', r; end if;

  -- Profissional comum com vínculo em A: recusado em tudo.
  perform pg_temp.entrar(prof, sid_prof, 'password');
  if pg_temp.preautorizar(convite_a2)->>'codigo' is distinct from 'sem_permissao'
    or exists (select 1 from identidade.convite_familiar x where x.id = convite_a2 and x.acesso_preautorizado_id is not null)
    or pg_temp.listar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.cancelar(convite_a1)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or exists (select 1 from identidade.convite_familiar x where x.id = convite_a1 and x.acesso_revogado_em is not null)
  then raise exception 'FAMILIA_PROFISSIONAL_COMUM'; end if;

  -- Família: recusada.
  perform pg_temp.entrar(familiar, sid_fam, 'password');
  if pg_temp.listar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.preautorizar(convite_a2)->>'codigo' is distinct from 'sem_permissao'
    or pg_temp.cancelar(convite_a1)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or exists (select 1 from identidade.convite_familiar x where x.id = convite_a2 and x.acesso_preautorizado_id is not null)
    or exists (select 1 from identidade.convite_familiar x where x.id = convite_a1 and x.acesso_revogado_em is not null)
  then raise exception 'FAMILIA_CONTA_FAMILIAR'; end if;
  -- As três recusas ficam auditadas com a ação de cada operação.
  if (select count(distinct x.acao) from auditoria.evento x where x.ator_usuario_id = familiar and x.resultado = 'negado'
      and x.acao in ('api.listar_preautorizacoes_familiares', 'preautorizar_acesso_familiar',
        'api.cancelar_preautorizacao_familiar')) is distinct from 3::bigint
  then raise exception 'FAMILIA_CONTA_FAMILIAR_SEM_AUDITORIA'; end if;

  -- Substituto vigente: aceito no caso substituído.
  perform pg_temp.entrar(cm2, sid_cm2, 'oauth');
  if pg_temp.preautorizar(convite_a2)->>'ok' is distinct from 'true'
  then raise exception 'FAMILIA_SUBSTITUTO_VIGENTE'; end if;

  -- Administradora continua alcançando todos.
  perform pg_temp.entrar(admin, sid_admin, 'oauth');
  if pg_temp.preautorizar(convite_b)->>'ok' is distinct from 'true'
    or pg_temp.listar(c)->>'ok' is distinct from 'true'
  then raise exception 'FAMILIA_ADMINISTRADORA'; end if;

  -- CM titular cancela a própria pré-autorização.
  perform pg_temp.entrar(cm, sid_cm, 'password');
  r := pg_temp.cancelar(convite_a1, 'chave-j4a-a1');
  if r->>'ok' is distinct from 'true'
    or not exists (select 1 from identidade.convite_familiar x where x.id = convite_a1 and x.acesso_revogado_por = cm)
  then raise exception 'FAMILIA_CM_CANCELA: %', r; end if;

  -- Pré-autorização apontada para o vínculo de um profissional do mesmo caso: cancelar não
  -- fecha esse vínculo (só o acesso materializado pela própria conta familiar).
  select x.id into strict vinculo_prof from cadastro.acesso_paciente x
    where x.paciente_id = a and x.usuario_id = prof and x.revogada_em is null;
  if pg_temp.preautorizar(convite_v, vinculo_prof)->>'codigo' is distinct from 'operacao_divergente'
    or exists (select 1 from identidade.convite_familiar x where x.id = convite_v and x.acesso_preautorizado_id is not null)
  then raise exception 'FAMILIA_PREAUTORIZOU_ID_DE_VINCULO'; end if;
  -- Id de vínculo de outro caso não vira oráculo: a resposta é a mesma de um id livre.
  select x.id into strict acesso_familia from cadastro.acesso_paciente x
    where x.paciente_id = b and x.revogada_em is null limit 1;
  if pg_temp.preautorizar(convite_v, acesso_familia)->>'ok' is distinct from 'true'
  then raise exception 'FAMILIA_ORACULO_ENTRE_CASOS'; end if;
  update identidade.convite_familiar set acesso_preautorizado_id = null, acesso_autorizado_por = null,
    acesso_autorizado_em = null, motivo_acesso_cifrado = null, digest_autorizacao = null where id = convite_v;
  -- Mesmo com o id forçado fora da API (dado legado), cancelar não fecha o vínculo profissional.
  update identidade.convite_familiar set acesso_preautorizado_id = vinculo_prof, acesso_autorizado_por = cm,
    acesso_autorizado_em = clock_timestamp(), motivo_acesso_cifrado = env, digest_autorizacao = 'legado'
    where id = convite_v;
  if pg_temp.cancelar(convite_v)->>'ok' is distinct from 'true'
    or exists (select 1 from cadastro.acesso_paciente x where x.id = vinculo_prof and x.revogada_em is not null)
  then raise exception 'FAMILIA_CANCELAR_FECHOU_VINCULO_PROFISSIONAL'; end if;

  -- Positivo com o acesso já materializado pela conta familiar: o CM fecha esse acesso.
  select x.acesso_preautorizado_id into strict acesso_familia from identidade.convite_familiar x where x.id = convite_a3;
  update identidade.convite_familiar set estado = 'ativado', usuario_id = familiar2, ativado_em = clock_timestamp(),
    tentativa_envio_id = null where id = convite_a3;
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (acesso_familia, a, familiar2, cm, env);
  r := pg_temp.cancelar(convite_a3);
  if r->>'ok' is distinct from 'true' or r->>'acessos_fechados' is distinct from '1'
    or not exists (select 1 from cadastro.acesso_paciente x where x.id = acesso_familia
      and x.revogada_em is not null and x.revogado_por_usuario_id = cm)
  then raise exception 'FAMILIA_CM_FECHA_ACESSO_MATERIALIZADO: %', r; end if;

  -- Revogação do vínculo do responsável: perde a alçada e o caso sai de "Meus casos".
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = env where paciente_id = c and usuario_id = cm;
  if pg_temp.listar(c)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.preautorizar(convite_c)->>'codigo' is distinct from 'sem_permissao'
    or pg_temp.meus_casos(sid_cm)::text like '%' || c::text || '%'
  then raise exception 'FAMILIA_VINCULO_REVOGADO'; end if;

  -- Transferência da responsabilidade de A para prof: o ex-titular e o substituto (cuja
  -- substituição era do titular anterior) perdem a alçada; o novo titular ganha.
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', a, 'permitido', gen_random_uuid())
    returning id into aud;
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), a, 2, 'ativo', prof, aud, admin);
  select count(*) into antes from auditoria.evento x where x.ator_usuario_id = cm and x.resultado = 'negado';
  r := pg_temp.cancelar(convite_a2);
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or exists (select 1 from identidade.convite_familiar x where x.id = convite_a2 and x.acesso_revogado_em is not null)
  then raise exception 'FAMILIA_EX_RESPONSAVEL_CANCELA: %', r; end if;
  r := pg_temp.preautorizar(convite_a3);
  if r->>'codigo' is distinct from 'sem_permissao' then raise exception 'FAMILIA_EX_RESPONSAVEL_PREAUTORIZA: %', r; end if;
  if pg_temp.listar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.papeis(pg_temp.meus_casos(sid_cm)) is distinct from '4:titular,1:atuo,5:atuo'
  then raise exception 'FAMILIA_EX_RESPONSAVEL_LISTA: %', pg_temp.meus_casos(sid_cm); end if;
  if (select count(*) from auditoria.evento x where x.ator_usuario_id = cm and x.resultado = 'negado') < antes + 3
  then raise exception 'FAMILIA_EX_RESPONSAVEL_AUDITORIA'; end if;
  -- A mesma chave do cancelamento já feito não responde "permitido" depois da perda da alçada.
  r := pg_temp.cancelar(convite_a1, 'chave-j4a-a1');
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'FAMILIA_REPETICAO_SEM_ALCADA: %', r; end if;
  perform pg_temp.entrar(cm2, sid_cm2, 'oauth');
  if pg_temp.listar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.papeis(pg_temp.meus_casos(sid_cm2)) is distinct from '2:titular,1:atuo'
  then raise exception 'FAMILIA_SUBSTITUICAO_CADUCA'; end if;
  perform pg_temp.entrar(prof, sid_prof, 'password');
  if pg_temp.cancelar(convite_a2)->>'ok' is distinct from 'true'
  then raise exception 'FAMILIA_NOVO_TITULAR'; end if;

  -- Caso encerrado sai de "Meus casos" (a alçada de gestão não depende da situação).
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', e, 'permitido', gen_random_uuid())
    returning id into aud;
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), e, 2, 'encerrado', prof, aud, admin);
  if pg_temp.papeis(pg_temp.meus_casos(sid_prof)) is distinct from '1:titular'
  then raise exception 'MEUS_CASOS_ENCERRADO: %', pg_temp.meus_casos(sid_prof); end if;
end $$;
rollback;

-- Sem as fontes de J3 e J9 o campo fica ausente, nunca falso.
begin;
revoke execute on function operacao.motivos_atencao(uuid[]), operacao.proximas_revisoes_plano(uuid[])
  from ffcmapp_meus_casos_owner;
do $$
declare
  cm uuid; sid uuid := gen_random_uuid(); r jsonb;
begin
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  insert into auth.sessions values (sid, cm, null);
  perform public.acessos_claims_fixture(cm, sid, 'password');
  set local role authenticated;
  r := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), '44000000-0000-4000-8000-000000000001', cm,
      '11000000-0000-4000-8000-000000000001', public.acessos_envelope_fixture());
  r := pg_temp.meus_casos(sid);
  if r->>'motivos_disponiveis' is distinct from 'false' or r->>'revisao_disponivel' is distinct from 'false'
    or r#>'{casos,0}' ? 'motivos' or r#>'{casos,0}' ? 'proxima_revisao'
    or r#>>'{casos,0,papel}' is distinct from 'atuo'
  then raise exception 'MEUS_CASOS_SEM_FONTES: %', r; end if;
end $$;
rollback;
