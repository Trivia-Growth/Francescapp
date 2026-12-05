-- J4b (FR-103): Equipe do caso gerida pelo CM responsável, com o gate único da J4a.
-- Prova pelas RPCs reais (barreira, conceder, revogar, listar vínculos e catálogo): o CM
-- responsável (titular ou substituto vigente, com vínculo) gere a equipe do próprio caso; CM de
-- outro caso, responsável sem vínculo, profissional comum, família, ex-responsável e
-- responsável com vínculo revogado são recusados sem efeito e com a recusa auditada; a
-- Administradora segue como antes. Dados fictícios.
\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261126200000_financeiro_concessao.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261208400000_meus_casos_gestao_caso.sql
\ir ../migrations/20261208900000_equipe_caso_cm.sql

create function pg_temp.barreira(op text, extra jsonb default '{}') returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); t jsonb; r jsonb;
begin
  t := public.acessos_assinar_fixture(jsonb_build_object('request_id', pedido, 'operacao', op) || extra, op);
  set local role authenticated;
  r := api.acesso_barreira_composicao(t);
  reset role;
  return r;
end $$;

-- Ids derivados como a tela do CM os deriva (`cadastro.cm_id_derivado`); a Administradora
-- também pode usá-los (o caminho dela não os confere).
create function pg_temp.id(variadic partes text[]) returns uuid language sql as $$
  select cadastro.cm_id_derivado(variadic partes)
$$;

-- Reserva com a época atual (1 quando a consulta é recusada: a reserva é recusada antes).
-- Sem `reserva`, usa o id derivado do caso; com ela, prova a recusa de um id qualquer.
create function pg_temp.reservar(caso uuid, acesso uuid default null, versao integer default null,
  reserva uuid default null)
returns jsonb language plpgsql as $$
declare epoca bigint; r jsonb;
begin
  epoca := coalesce((pg_temp.barreira('api.consultar_barreira_concessao_acesso_profissional')#>>'{dados,epoca}')::bigint, 1);
  reserva := coalesce(reserva, pg_temp.id('reserva', auth.uid()::text, caso::text, epoca::text,
    case when acesso is null then 'conceder' else 'revogar' end, coalesce(acesso::text, '')));
  r := pg_temp.barreira('api.reservar_concessao_acesso_profissional', jsonb_strip_nulls(jsonb_build_object(
    'epoca', epoca, 'reserva_id', reserva, 'paciente_id', caso,
    'acao', case when acesso is null then 'conceder' else 'revogar' end,
    'acesso_id', acesso, 'versao_esperada', versao)));
  return r || jsonb_build_object('epoca', epoca, 'reserva', reserva);
end $$;

-- Encerra a reserva e reconhece o recibo, deixando a barreira livre para a próxima operação.
create function pg_temp.fechar(epoca bigint, reserva uuid) returns text language plpgsql as $$
declare comando uuid := pg_temp.id('comando', auth.uid()::text, epoca::text, coalesce(reserva::text, '')); estado text;
begin
  estado := pg_temp.barreira('api.encerrar_concessao_acesso_profissional', jsonb_build_object(
    'epoca', epoca, 'reserva_id', reserva, 'comando_id', comando))#>>'{dados,estado}';
  if estado in ('cancelada', 'confirmada') then
    perform pg_temp.barreira('api.reconhecer_barreira_concessao_acesso_profissional',
      jsonb_build_object('comando_id', comando));
  end if;
  return estado;
end $$;

-- Sem `acesso`, o id do vínculo é o derivado de (ator, caso, profissional, chave).
create function pg_temp.chamar_conceder(caso uuid, destinatario uuid, chave text, reserva uuid, epoca bigint,
  acesso uuid default null)
returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); t jsonb; r jsonb;
begin
  acesso := coalesce(acesso, pg_temp.id('acesso', auth.uid()::text, caso::text, destinatario::text, chave));
  t := public.acessos_assinar_fixture(jsonb_build_object('request_id', pedido, 'paciente_id', caso,
    'acesso_id', acesso, 'usuario_id', destinatario, 'reserva_id', reserva, 'geracao_reserva', epoca,
    'auditoria_id', gen_random_uuid(), 'chave_idempotencia', chave,
    'digest_idempotencia', repeat('j', 43), 'motivo', public.acessos_envelope_fixture()),
    'api.conceder_acesso_paciente');
  set local role authenticated;
  r := api.conceder_acesso_paciente_privado(t);
  reset role;
  return r;
end $$;

-- Ciclo completo da tela: reservar → conceder → encerrar → reconhecer.
create function pg_temp.conceder(caso uuid, destinatario uuid, acesso uuid default null)
returns jsonb language plpgsql as $$
declare res jsonb; r jsonb;
begin
  res := pg_temp.reservar(caso);
  if res#>>'{dados,estado}' is distinct from 'aberta' then return res; end if;
  r := pg_temp.chamar_conceder(caso, destinatario, gen_random_uuid()::text, (res->>'reserva')::uuid,
    (res->>'epoca')::bigint, acesso);
  perform pg_temp.fechar((res->>'epoca')::bigint, (res->>'reserva')::uuid);
  return r;
end $$;

create function pg_temp.chamar_revogar(caso uuid, acesso uuid, versao integer, reserva uuid, epoca bigint,
  chave text default null)
returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); t jsonb; r jsonb;
begin
  t := public.acessos_assinar_fixture(jsonb_build_object('request_id', pedido, 'paciente_id', caso,
    'acesso_id', acesso, 'auditoria_id', gen_random_uuid(),
    'chave_idempotencia', coalesce(chave, 'j4b-rev-' || pedido),
    'digest_idempotencia', repeat('r', 43), 'versao_esperada', versao, 'reserva_id', reserva,
    'geracao_reserva', epoca, 'motivo', public.acessos_envelope_fixture(),
    'motivo_auditoria', public.acessos_envelope_fixture()), 'api.revogar_acesso_paciente');
  set local role authenticated;
  r := api.revogar_acesso_paciente_privado(t);
  reset role;
  return r;
end $$;

create function pg_temp.revogar(caso uuid, acesso uuid, chave text default null) returns jsonb language plpgsql as $$
declare versao integer; res jsonb; r jsonb;
begin
  select x.versao into strict versao from cadastro.acesso_paciente x where x.id = acesso;
  res := pg_temp.reservar(caso, acesso, versao);
  if res#>>'{dados,estado}' is distinct from 'aberta' then
    -- Mesmo sem a reserva, a operação direta precisa ser recusada pelo gate (não só pela barreira).
    return res || jsonb_build_object('direta', pg_temp.chamar_revogar(caso, acesso, versao, gen_random_uuid(), 1));
  end if;
  r := pg_temp.chamar_revogar(caso, acesso, versao, (res->>'reserva')::uuid, (res->>'epoca')::bigint, chave);
  perform pg_temp.fechar((res->>'epoca')::bigint, (res->>'reserva')::uuid);
  return r;
end $$;

create function pg_temp.vinculos(caso uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  set local role authenticated;
  r := api.listar_vinculos_profissionais_privado(gen_random_uuid(), caso, null);
  reset role;
  return r;
end $$;

create function pg_temp.catalogo(caso uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  set local role authenticated;
  r := api.equipe_caso_catalogo(gen_random_uuid(), caso);
  reset role;
  return r;
end $$;

create function pg_temp.ativos(r jsonb) returns integer language sql as $$
  select count(*)::integer from jsonb_array_elements(r#>'{dados,itens}') x where x->>'revogado' = 'false'
$$;

create function pg_temp.vinculo(caso uuid, usuario uuid) returns uuid language sql as $$
  select x.id from cadastro.acesso_paciente x where x.paciente_id = caso and x.usuario_id = usuario
    and x.revogada_em is null
$$;

create function pg_temp.negados(ator uuid, acao text) returns bigint language sql as $$
  select count(*) from auditoria.evento x where x.ator_usuario_id = ator and x.acao = acao and x.resultado = 'negado'
$$;

-- Vetor fixo, o mesmo de web/id-equipe-caso.test.ts: banco e tela derivam o mesmo id.
do $$ begin
  if cadastro.cm_id_derivado('acesso', '10000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000031',
      '10000000-0000-4000-8000-000000000004', 'chave-ficticia') <> '26d42ad8-178b-8a8d-99f3-f45b631a5bc3'
    or cadastro.cm_id_derivado('comando', '10000000-0000-4000-8000-000000000002', '3', '') <> 'bff13f67-5256-84ba-a572-6124c881f364'
  then raise exception 'EQUIPE_ID_DERIVADO_DIVERGENTE'; end if;
end $$;

begin;
do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  a constant uuid := '44000000-0000-4000-8000-000000000001';
  b constant uuid := '44000000-0000-4000-8000-000000000002';
  c constant uuid := '44000000-0000-4000-8000-000000000003';
  cm uuid; cm2 uuid; sid_cm2 uuid; prof uuid; prof2 uuid; familiar uuid;
  sid_cm uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid();
  sid_fam uuid := gen_random_uuid();
  env jsonb := public.acessos_envelope_fixture();
  r jsonb; res jsonb; original jsonb; aud uuid; acesso uuid; antes bigint; repetida uuid;
begin
  -- Fronteiras de privilégio: a aplicação só alcança as RPCs; o papel do catálogo é estreito.
  if has_function_privilege('authenticated', 'cadastro.cm_gere_equipe(uuid,uuid)', 'execute')
    or has_function_privilege('authenticated', 'cadastro.cm_pode_conceder(uuid,uuid,uuid)', 'execute')
    or has_function_privilege('authenticated', 'cadastro.cm_pode_revogar(uuid,uuid,uuid)', 'execute')
    or has_function_privilege('authenticated', 'cadastro.cm_ve_vinculo(uuid,uuid,uuid)', 'execute')
    or has_function_privilege('authenticated', 'cadastro.cm_gere_algum_caso(uuid)', 'execute')
    or has_function_privilege('anon', 'api.equipe_caso_catalogo(uuid,uuid)', 'execute')
    or has_function_privilege('service_role', 'api.equipe_caso_catalogo(uuid,uuid)', 'execute')
    or not has_function_privilege('authenticated', 'api.equipe_caso_catalogo(uuid,uuid)', 'execute')
    or has_table_privilege('ffcmapp_equipe_caso_owner', 'cadastro.acesso_paciente', 'select,insert,update,delete')
    or has_column_privilege('ffcmapp_equipe_caso_owner', 'identidade.concessao_equipe', 'email_hmac', 'select')
    or exists (select 1 from pg_auth_members m where m.roleid = 'ffcmapp_equipe_caso_owner'::regrole)
    or (select rolcanlogin or rolbypassrls or rolsuper from pg_roles where rolname = 'ffcmapp_equipe_caso_owner')
    or has_schema_privilege('ffcmapp_equipe_caso_owner', 'api', 'create')
    or has_schema_privilege('ffcmapp_listar_vinculos_owner', 'api', 'create')
  then raise exception 'EQUIPE_PRIVILEGIOS_AMPLOS'; end if;

  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id, sid into strict cm2, sid_cm2 from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict prof2 from acessos_contas_fixture where funcao = 'profissional' and metodo = 'google_workspace';
  select usuario_id into strict familiar from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  if not exists (select 1 from public.usuario u where u.id = prof2 and u.perfil = 'profissional' and u.ativo)
  then raise exception 'EQUIPE_FIXTURE_PROF2'; end if;
  update identidade.sessao set encerrada_em = null where session_id = sid_cm2;
  insert into auth.sessions values (sid_cm, cm, null), (sid_prof, prof, null), (sid_fam, familiar, null);
  foreach aud in array array[cm, prof, familiar] loop
    perform public.acessos_claims_fixture(aud, case aud when cm then sid_cm when prof then sid_prof else sid_fam end, 'password');
    set local role authenticated;
    r := api.admitir_sessao_interna_nativa(gen_random_uuid());
    reset role;
    if r#>>'{usuario,id}' is distinct from aud::text then raise exception 'EQUIPE_ADMISSAO: %', r; end if;
  end loop;

  -- Casos: A (cm titular, cm2 substituto vigente; vínculos cm, cm2, prof, família),
  -- B (cm2 titular; só cm2), C (cm titular SEM vínculo: inconsistência, não alçada).
  insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id) values (c, env, admin);
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), x.p, x.u, admin, env from (values
      (a, cm), (a, cm2), (a, prof), (a, familiar), (b, cm2)) x(p, u);
  foreach aud in array array[a, b, c] loop
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', aud, 'permitido', gen_random_uuid());
    insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
      values (gen_random_uuid(), aud, 1, 'ativo', case aud when b then cm2 else cm end,
        (select x.id from auditoria.evento x where x.objeto_id = aud order by x.instante desc limit 1), admin);
  end loop;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'api.registrar_substituicao_cm', 'paciente', a, 'permitido', gen_random_uuid())
    returning id into aud;
  insert into cadastro.substituicao_case_manager(id, paciente_id, versao, responsavel_usuario_id,
      substituto_usuario_id, inicio, fim, motivo_cifrado, auditoria_id, registrada_por_usuario_id)
    values (gen_random_uuid(), a, 1, cm, cm2, clock_timestamp() - interval '1 day',
      clock_timestamp() + interval '6 days', env, aud, admin);

  -- 1. CM titular no próprio caso: catálogo, lista, conceder e revogar, auditados.
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  r := pg_temp.catalogo(a);
  if r->>'ok' is distinct from 'true'
    or not (r#>'{dados,profissionais}' @> jsonb_build_array(jsonb_build_object('id', prof2)))
    or not (r#>'{dados,profissionais}' @> jsonb_build_array(jsonb_build_object('id', prof)))
    or r::text like '%' || familiar::text || '%' or r::text like '%' || admin::text || '%'
    or r#>>'{dados,profissionais,0,nome,campo}' not in ('nome', 'email')
    or not (r#>'{dados,profissionais}' @> jsonb_build_array(jsonb_build_object('id', cm, 'gestor', true)))
    or not (r#>'{dados,profissionais}' @> jsonb_build_array(jsonb_build_object('id', cm2, 'gestor', true)))
    or not (r#>'{dados,profissionais}' @> jsonb_build_array(jsonb_build_object('id', prof2, 'gestor', false, 'elegivel', true)))
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm
      and x.acao = 'api.equipe_caso_catalogo' and x.objeto_id = a and x.resultado = 'permitido')
  then raise exception 'EQUIPE_CM_CATALOGO: %', r; end if;
  r := pg_temp.vinculos(a);
  if r->>'ok' is distinct from 'true' or pg_temp.ativos(r) is distinct from 3
    or r::text like '%' || familiar::text || '%'
  then raise exception 'EQUIPE_CM_LISTA: %', r; end if;
  r := pg_temp.conceder(a, prof2);
  acesso := (r#>>'{dados,id}')::uuid;
  if r->>'ok' is distinct from 'true'
    or not exists (select 1 from cadastro.acesso_paciente x where x.id = acesso and x.paciente_id = a
      and x.usuario_id = prof2 and x.concedido_por_usuario_id = cm and x.revogada_em is null)
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm
      and x.acao = 'api.conceder_acesso_paciente' and x.objeto_id = acesso and x.resultado = 'permitido')
  then raise exception 'EQUIPE_CM_CONCEDE: %', r; end if;
  if pg_temp.ativos(pg_temp.vinculos(a)) is distinct from 4
  then raise exception 'EQUIPE_CM_LISTA_APOS_CONCEDER'; end if;
  r := pg_temp.revogar(a, acesso);
  if r->>'ok' is distinct from 'true'
    or not exists (select 1 from cadastro.acesso_paciente x where x.id = acesso
      and x.revogada_em is not null and x.revogado_por_usuario_id = cm)
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm
      and x.acao = 'api.revogar_acesso_paciente' and x.objeto_id = acesso and x.resultado = 'permitido')
  then raise exception 'EQUIPE_CM_REVOGA: %', r; end if;

  -- O id do vínculo não é confiado ao cliente: o id de um vínculo de outro caso (ou qualquer id
  -- que não seja o derivado de ator, caso, profissional e chave) é recusado e auditado.
  select count(*) into antes from cadastro.acesso_paciente;
  r := pg_temp.conceder(a, prof2, pg_temp.vinculo(b, cm2));
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao' or (select count(*) from cadastro.acesso_paciente) <> antes
    or pg_temp.conceder(a, prof2, gen_random_uuid())#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or (select count(*) from cadastro.acesso_paciente) <> antes
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm and x.acao = 'api.conceder_acesso_paciente'
      and x.objeto_id = pg_temp.vinculo(b, cm2) and x.resultado = 'negado')
  then raise exception 'EQUIPE_CM_COLISAO_ENTRE_CASOS: %', r; end if;

  -- Profissional ativo com vínculo e sem concessão profissional (dado legado): o catálogo segue
  -- válido, com o profissional não elegível.
  update identidade.concessao_equipe set perfil = 'administrador' where usuario_id = prof;
  r := pg_temp.catalogo(a);
  update identidade.concessao_equipe set perfil = 'profissional' where usuario_id = prof;
  if r->>'ok' is distinct from 'true'
    or not (r#>'{dados,profissionais}' @> jsonb_build_array(jsonb_build_object('id', prof, 'elegivel', false)))
    or exists (select 1 from jsonb_array_elements(r#>'{dados,profissionais}') x where jsonb_typeof(x->'elegivel') <> 'boolean')
  then raise exception 'EQUIPE_CM_CATALOGO_LEGADO: %', r; end if;

  -- Profissional inativo com vínculo vigente: identificado na lista, mas não elegível.
  update public.usuario set ativo = false where id = prof;
  r := pg_temp.catalogo(a);
  update public.usuario set ativo = true where id = prof;
  if not (r#>'{dados,profissionais}' @> jsonb_build_array(jsonb_build_object('id', prof, 'elegivel', false)))
  then raise exception 'EQUIPE_CM_CATALOGO_INATIVO: %', r; end if;

  -- Destinatário fora da equipe (o próprio CM, a família, a Administradora): recusado no gate.
  select count(*) into antes from cadastro.acesso_paciente;
  if pg_temp.conceder(a, cm)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.conceder(a, familiar)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.conceder(a, admin)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or (select count(*) from cadastro.acesso_paciente) <> antes
  then raise exception 'EQUIPE_CM_DESTINATARIO_INDEVIDO'; end if;
  -- Vínculo de quem gere o caso (o substituto e o próprio) fica com a Administradora.
  r := pg_temp.revogar(a, pg_temp.vinculo(a, cm2));
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao' or r#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.revogar(a, pg_temp.vinculo(a, cm))#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculo(a, cm2) is null or pg_temp.vinculo(a, cm) is null
  then raise exception 'EQUIPE_CM_REVOGA_GESTOR: %', r; end if;
  -- Vínculo da família não é da equipe: nem a reserva de revogação passa.
  if pg_temp.revogar(a, pg_temp.vinculo(a, familiar))#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculo(a, familiar) is null
  then raise exception 'EQUIPE_CM_REVOGA_FAMILIA'; end if;
  -- Revogar no próprio caso apontando o vínculo de outro caso: recusado no gate.
  if pg_temp.revogar(a, pg_temp.vinculo(b, cm2))#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculo(b, cm2) is null
  then raise exception 'EQUIPE_CM_REVOGA_ID_DE_OUTRO_CASO'; end if;

  -- Barreira: a reserva precisa ser a derivada do caso do gate; um id qualquer ou o derivado de
  -- outro caso são recusados sem abrir reserva, e o encerramento só aceita o comando derivado.
  select count(*) into antes from operacao.reserva_concessao_acesso_profissional;
  res := pg_temp.barreira('api.consultar_barreira_concessao_acesso_profissional');
  if pg_temp.reservar(a, reserva => gen_random_uuid())#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.reservar(a, reserva => pg_temp.id('reserva', cm::text, b::text, res#>>'{dados,epoca}', 'conceder', ''))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or (select count(*) from operacao.reserva_concessao_acesso_profissional) <> antes
    or pg_temp.barreira('api.encerrar_concessao_acesso_profissional', jsonb_build_object(
      'epoca', (res#>>'{dados,epoca}')::bigint, 'reserva_id', null, 'comando_id', gen_random_uuid()))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.negados(cm, 'api.reservar_concessao_acesso_profissional') < 2
  then raise exception 'EQUIPE_CM_BARREIRA_ID_QUALQUER'; end if;
  -- Reserva aberta num caso não serve para conceder em outro caso que o CM também gere.
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), c, cm, admin, env);
  res := pg_temp.reservar(a);
  r := pg_temp.chamar_conceder(c, prof2, 'j4b-outro-caso', (res->>'reserva')::uuid, (res->>'epoca')::bigint);
  perform pg_temp.fechar((res->>'epoca')::bigint, (res->>'reserva')::uuid);
  delete from cadastro.acesso_paciente where paciente_id = c and usuario_id = cm;
  if res#>>'{dados,estado}' is distinct from 'aberta' or r#>>'{erro,codigo}' is distinct from 'conflito'
    or pg_temp.vinculo(c, prof2) is not null
  then raise exception 'EQUIPE_CM_RESERVA_DE_OUTRO_CASO: % %', res, r; end if;

  -- Duas abas do mesmo CM no mesmo caso e época recebem a mesma reserva derivada, mas só uma
  -- escrita confirma: a outra (outra chave) responde conflito de idempotência, sem gravar, e a
  -- reserva continua reconciliável pelo encerramento.
  select count(*) into antes from cadastro.acesso_paciente;
  res := pg_temp.reservar(a);
  r := pg_temp.reservar(a);
  if res#>>'{dados,estado}' is distinct from 'aberta' or r#>>'{dados,estado}' is distinct from 'aberta'
    or res->>'reserva' is distinct from r->>'reserva'
  then raise exception 'EQUIPE_CM_DUAS_ABAS_RESERVA: % %', res, r; end if;
  -- Em passos separados: a ordem de avaliação de um OR em SQL não é garantida.
  r := pg_temp.chamar_conceder(a, prof2, 'j4b-aba-1', (res->>'reserva')::uuid, (res->>'epoca')::bigint);
  if r->>'ok' is distinct from 'true' then raise exception 'EQUIPE_CM_DUAS_ABAS_PRIMEIRA: %', r; end if;
  r := pg_temp.chamar_conceder(a, prof2, 'j4b-aba-2', (res->>'reserva')::uuid, (res->>'epoca')::bigint);
  if r#>>'{erro,codigo}' is distinct from 'conflito_idempotencia' or (select count(*) from cadastro.acesso_paciente) <> antes + 1
  then raise exception 'EQUIPE_CM_DUAS_ABAS_SEGUNDA: %', r; end if;
  -- Resposta perdida no encerramento: repetir o mesmo comando devolve o mesmo recibo e não
  -- avança a barreira de novo.
  r := pg_temp.barreira('api.encerrar_concessao_acesso_profissional', jsonb_build_object(
    'epoca', (res->>'epoca')::bigint, 'reserva_id', res->>'reserva',
    'comando_id', pg_temp.id('comando', cm::text, res->>'epoca', res->>'reserva')));
  antes := (pg_temp.barreira('api.consultar_barreira_concessao_acesso_profissional')#>>'{dados,epoca}')::bigint;
  if r#>>'{dados,estado}' is distinct from 'confirmada'
    or pg_temp.barreira('api.encerrar_concessao_acesso_profissional', jsonb_build_object(
      'epoca', (res->>'epoca')::bigint, 'reserva_id', res->>'reserva',
      'comando_id', pg_temp.id('comando', cm::text, res->>'epoca', res->>'reserva')))#>>'{dados,estado}' is distinct from 'confirmada'
    or (pg_temp.barreira('api.consultar_barreira_concessao_acesso_profissional')#>>'{dados,epoca}')::bigint <> antes
    or antes <> (res->>'epoca')::bigint + 1
  then raise exception 'EQUIPE_CM_ENCERRAMENTO_REPETIDO: %', r; end if;
  perform pg_temp.barreira('api.reconhecer_barreira_concessao_acesso_profissional', jsonb_build_object(
    'comando_id', pg_temp.id('comando', cm::text, res->>'epoca', res->>'reserva')));
  if pg_temp.revogar(a, pg_temp.vinculo(a, prof2))->>'ok' is distinct from 'true'
  then raise exception 'EQUIPE_CM_DUAS_ABAS_LIMPEZA'; end if;

  -- 2. CM de outro caso (B: sem responsabilidade nem vínculo) e responsável sem vínculo (C).
  select count(*) into antes from cadastro.acesso_paciente;
  if pg_temp.catalogo(b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculos(b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.reservar(b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.chamar_conceder(b, prof2, gen_random_uuid()::text, gen_random_uuid(), 1)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.revogar(b, pg_temp.vinculo(b, cm2))#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.catalogo(c)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculos(c)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.reservar(c)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or (select count(*) from cadastro.acesso_paciente) <> antes
    or pg_temp.vinculo(b, cm2) is null
  then raise exception 'EQUIPE_CM_OUTRO_CASO'; end if;
  if pg_temp.negados(cm, 'api.equipe_caso_catalogo') < 2 or pg_temp.negados(cm, 'api.listar_vinculos_profissionais') < 2
    or pg_temp.negados(cm, 'api.reservar_concessao_acesso_profissional') < 2
    or pg_temp.negados(cm, 'api.conceder_acesso_paciente') < 4
    or pg_temp.negados(cm, 'api.revogar_acesso_paciente') < 4
  then raise exception 'EQUIPE_CM_RECUSAS_NAO_AUDITADAS'; end if;

  -- 3. Profissional comum com vínculo em A: recusado em tudo, inclusive na barreira.
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  select count(*) into antes from cadastro.acesso_paciente;
  if pg_temp.barreira('api.consultar_barreira_concessao_acesso_profissional')#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.reservar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculos(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.catalogo(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.chamar_conceder(a, prof2, gen_random_uuid()::text, gen_random_uuid(), 1)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.revogar(a, pg_temp.vinculo(a, cm2))#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
    or (select count(*) from cadastro.acesso_paciente) <> antes
    or exists (select 1 from operacao.barreira_concessao_acesso_profissional x where x.ator_usuario_id = prof)
  then raise exception 'EQUIPE_PROFISSIONAL_COMUM'; end if;
  if pg_temp.negados(prof, 'api.consultar_barreira_concessao_acesso_profissional') < 2
    or pg_temp.negados(prof, 'api.equipe_caso_catalogo') < 1 or pg_temp.negados(prof, 'api.listar_vinculos_profissionais') < 1
  then raise exception 'EQUIPE_PROFISSIONAL_COMUM_SEM_AUDITORIA'; end if;

  -- 4. Família: recusada.
  perform public.acessos_claims_fixture(familiar, sid_fam, 'password');
  if pg_temp.catalogo(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculos(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.barreira('api.consultar_barreira_concessao_acesso_profissional')#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.chamar_conceder(a, prof2, gen_random_uuid()::text, gen_random_uuid(), 1)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.negados(familiar, 'api.equipe_caso_catalogo') < 1
    or pg_temp.negados(familiar, 'api.listar_vinculos_profissionais') < 1
    or pg_temp.negados(familiar, 'api.conceder_acesso_paciente') < 1
  then raise exception 'EQUIPE_FAMILIA'; end if;

  -- 5. Substituto vigente: concede e revoga no caso substituído, mas não o vínculo do titular.
  perform public.acessos_claims_fixture(cm2, sid_cm2, 'oauth');
  r := pg_temp.conceder(a, prof2);
  acesso := (r#>>'{dados,id}')::uuid;
  if r->>'ok' is distinct from 'true'
    or pg_temp.catalogo(a)->>'ok' is distinct from 'true'
  then raise exception 'EQUIPE_SUBSTITUTO_CONCEDE'; end if;
  if pg_temp.revogar(a, pg_temp.vinculo(a, cm))#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'EQUIPE_SUBSTITUTO_REVOGA_TITULAR'; end if;
  if pg_temp.revogar(a, acesso)->>'ok' is distinct from 'true'
  then raise exception 'EQUIPE_SUBSTITUTO_REVOGA'; end if;
  -- Substituição vencida pelo relógio: a alçada acaba sem nenhuma escrita nova.
  -- O registro é imutável pela aplicação; aqui a fixture só simula a passagem do tempo.
  set local session_replication_role = replica;
  update cadastro.substituicao_case_manager set fim = clock_timestamp() - interval '1 second' where paciente_id = a;
  set local session_replication_role = origin;
  if pg_temp.catalogo(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.reservar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'EQUIPE_SUBSTITUICAO_VENCIDA'; end if;
  set local session_replication_role = replica;
  update cadastro.substituicao_case_manager set fim = clock_timestamp() + interval '6 days' where paciente_id = a;
  set local session_replication_role = origin;

  -- 6. Revogação do vínculo do titular: ele perde a alçada (o substituto, não).
  acesso := pg_temp.vinculo(a, cm);
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = env where id = acesso;
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  select count(*) into antes from cadastro.acesso_paciente;
  if pg_temp.catalogo(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculos(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.barreira('api.consultar_barreira_concessao_acesso_profissional')->>'ok' is distinct from 'true'
    or pg_temp.reservar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.chamar_conceder(a, prof2, gen_random_uuid()::text, gen_random_uuid(), 1)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or (select count(*) from cadastro.acesso_paciente) <> antes
  then raise exception 'EQUIPE_VINCULO_REVOGADO'; end if;
  update cadastro.acesso_paciente set revogada_em = null, revogado_por_usuario_id = null,
    motivo_revogacao_cifrado = null where id = acesso;

  -- 7. Transferência de A para prof: o ex-titular e o substituto do titular anterior perdem a
  -- alçada, inclusive com uma reserva aberta antes; o novo titular (com vínculo) ganha.
  perform public.acessos_claims_fixture(cm2, sid_cm2, 'oauth');
  -- Concessão confirmada com a reserva ainda aberta: a repetição depois da transferência usa a
  -- mesma chave, a mesma reserva e a mesma época.
  res := pg_temp.reservar(a);
  r := pg_temp.chamar_conceder(a, prof2, 'j4b-repetida', (res->>'reserva')::uuid, (res->>'epoca')::bigint);
  repetida := (r#>>'{dados,id}')::uuid;
  if r->>'ok' is distinct from 'true'
    or pg_temp.chamar_conceder(a, prof2, 'j4b-repetida', (res->>'reserva')::uuid, (res->>'epoca')::bigint)->>'ok' is distinct from 'true'
  then raise exception 'EQUIPE_ANTES_DA_TRANSFERENCIA'; end if;
  original := res;
  if pg_temp.fechar((res->>'epoca')::bigint, (res->>'reserva')::uuid) is distinct from 'confirmada'
  then raise exception 'EQUIPE_ANTES_DA_TRANSFERENCIA_FECHAR'; end if;
  if pg_temp.revogar(a, repetida, 'j4b-rev-repetida')->>'ok' is distinct from 'true'
  then raise exception 'EQUIPE_ANTES_DA_TRANSFERENCIA_REVOGA'; end if;
  res := pg_temp.reservar(a);
  if res#>>'{dados,estado}' is distinct from 'aberta' then raise exception 'EQUIPE_RESERVA_ANTES: %', res; end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', a, 'permitido', gen_random_uuid())
    returning id into aud;
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), a, 2, 'ativo', prof, aud, admin);
  r := pg_temp.chamar_conceder(a, prof2, 'j4b-caduco', (res->>'reserva')::uuid, (res->>'epoca')::bigint);
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculo(a, prof2) is not null
  then raise exception 'EQUIPE_SUBSTITUTO_CADUCO_CONCEDE: %', r; end if;
  -- A repetição de operações já confirmadas não responde "permitido" depois da perda da alçada:
  -- nem a concessão com a mesma chave, reserva e época originais, nem a revogação.
  if pg_temp.chamar_conceder(a, prof2, 'j4b-repetida', (original->>'reserva')::uuid, (original->>'epoca')::bigint)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'EQUIPE_REPETICAO_ORIGINAL_SEM_ALCADA'; end if;
  if pg_temp.chamar_conceder(a, prof2, gen_random_uuid()::text, (res->>'reserva')::uuid, (res->>'epoca')::bigint)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.chamar_revogar(a, repetida, 2, gen_random_uuid(), 1, 'j4b-rev-repetida')#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'EQUIPE_REPETICAO_SEM_ALCADA'; end if;
  -- A própria reserva aberta ainda pode ser encerrada (limpeza, sem efeito no caso).
  if pg_temp.fechar((res->>'epoca')::bigint, (res->>'reserva')::uuid) is distinct from 'cancelada'
  then raise exception 'EQUIPE_SUBSTITUTO_CADUCO_ENCERRA'; end if;
  if pg_temp.reservar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vinculos(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'EQUIPE_SUBSTITUTO_CADUCO'; end if;
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  if pg_temp.reservar(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.revogar(a, pg_temp.vinculo(a, prof))#>>'{direta,erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.catalogo(a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'EQUIPE_EX_RESPONSAVEL'; end if;
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  if pg_temp.conceder(a, prof2)->>'ok' is distinct from 'true'
    or pg_temp.revogar(a, pg_temp.vinculo(a, cm))->>'ok' is distinct from 'true'
  then raise exception 'EQUIPE_NOVO_TITULAR'; end if;

  -- 8. Administradora: regras inalteradas (alcança todos, inclusive o vínculo de quem gere).
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  -- Ids aleatórios no caminho dela, como antes.
  if pg_temp.catalogo(b)->>'ok' is distinct from 'true'
    or pg_temp.vinculos(b)->>'ok' is distinct from 'true'
    or pg_temp.conceder(b, prof2, gen_random_uuid())->>'ok' is distinct from 'true'
    or pg_temp.revogar(b, pg_temp.vinculo(b, cm2))->>'ok' is distinct from 'true'
  then raise exception 'EQUIPE_ADMINISTRADORA'; end if;
end $$;
rollback;
