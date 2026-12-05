-- J5 e J6 (FR-104, FR-105). Contas, sessões e envelopes fictícios; RPCs, policies e grants reais.
\set ON_ERROR_STOP on
\ir portal_familia_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261202221000_publicacoes_acompanhamento_familia.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261209100000_compromissos_caso.sql
-- O owner da J14 (#235) nasce depois; aqui ele existe antes para provar o grant condicional.
create role ffcmapp_busca_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema auth_privado to ffcmapp_busca_owner;
\ir ../migrations/20261209100100_compromissos_busca.sql

begin;
-- Entra com a conta e devolve a sessão admitida.
create function pg_temp.entrar(usuario uuid, metodo text) returns uuid language plpgsql as $$
declare sid uuid := gen_random_uuid(); r jsonb;
begin
  insert into auth.sessions values (sid, usuario, null);
  perform public.acessos_claims_fixture(usuario, sid, case when metodo = 'google_workspace' then 'oauth' else 'password' end);
  set local role authenticated;
  r := case when metodo = 'google_workspace' then api.admitir_sessao_nativa(gen_random_uuid())
    when metodo = 'familia' then api.admitir_sessao_familiar_nativa(gen_random_uuid())
    else api.admitir_sessao_interna_nativa(gen_random_uuid()) end;
  reset role;
  if r#>>'{usuario,id}' is distinct from usuario::text then raise exception 'ADMISSAO: % %', metodo, r; end if;
  return sid;
end $$;

-- A Edge assina a entrada; aqui a assinatura fictícia faz o mesmo papel.
create function pg_temp.equipe(usuario uuid, sid uuid, entrada jsonb, assinar boolean default true)
returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); r jsonb; transporte jsonb;
begin
  perform public.acessos_claims_fixture(usuario, sid, coalesce(
    (select 'oauth' from acessos_contas_fixture c where c.usuario_id = usuario and c.metodo = 'google_workspace'),
    case when usuario = '11000000-0000-4000-8000-000000000001' then 'oauth' else 'password' end));
  entrada := entrada || jsonb_build_object('request_id', pedido);
  transporte := case when assinar then public.acessos_assinar_fixture(entrada, 'api.compromissos_caso')
    else jsonb_build_object('entrada', entrada) end;
  set local role authenticated;
  r := api.compromissos_caso(sid, pedido, transporte);
  reset role;
  return r;
end $$;

-- Busca global (J14): chamada pelo owner da J14 com a identidade de quem pede.
create function pg_temp.buscar(usuario uuid, limite integer default 20) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform public.acessos_claims_fixture(usuario, gen_random_uuid(), 'password');
  set local role ffcmapp_busca_owner;
  select coalesce(jsonb_agg(to_jsonb(b) order by b.inicio, b.compromisso_id), '[]') into r
    from operacao.compromissos_busca(limite) b;
  reset role;
  return r;
end $$;

create function pg_temp.familia(usuario uuid, sid uuid, caso uuid, entrada jsonb) returns jsonb language plpgsql as $$
declare pedido uuid := gen_random_uuid(); r jsonb; transporte jsonb;
begin
  perform public.acessos_claims_fixture(usuario, sid, 'password');
  entrada := entrada || jsonb_build_object('request_id', pedido, 'paciente_id', caso);
  transporte := public.acessos_assinar_fixture(entrada, 'api.compromissos_familia');
  set local role authenticated;
  r := api.compromissos_familia(sid, pedido, caso, transporte);
  reset role;
  return r;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  outro constant uuid := '44000000-0000-4000-8000-000000000002';
  envelope jsonb := public.acessos_envelope_fixture();
  prof uuid; colega uuid; cm uuid; gerenciada uuid; legado uuid := gen_random_uuid();
  sid_prof uuid; sid_colega uuid; sid_cm uuid; sid_ger uuid; sid_leg uuid;
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid();
  v1 uuid := gen_random_uuid();
  amanha timestamptz := date_trunc('hour', clock_timestamp()) + interval '2 days';
  base jsonb;
  r jsonb;
  pedido uuid := gen_random_uuid();
  item jsonb;
begin
  if has_function_privilege('anon', 'api.compromissos_caso(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.compromissos_caso(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('anon', 'api.compromissos_familia(uuid,uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.compromissos_gravar(uuid,text,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.compromissos_avisos_familia(uuid)', 'execute')
    or has_table_privilege('authenticated', 'cadastro.compromisso_caso_versao', 'select')
    or has_table_privilege('authenticated', 'cadastro.pedido_remarcacao', 'select')
    or has_table_privilege('service_role', 'cadastro.compromisso_caso_versao', 'insert')
    or has_column_privilege('ffcmapp_compromissos_caso_owner', 'cadastro.paciente', 'data_nascimento_cifrada', 'select')
    or has_column_privilege('ffcmapp_compromissos_caso_owner', 'cadastro.acesso_paciente', 'motivo_concessao_cifrado', 'select')
    or (select rolcanlogin or rolbypassrls from pg_roles where rolname = 'ffcmapp_compromissos_caso_owner')
  then raise exception 'COMPROMISSOS_GRANTS_AMPLOS'; end if;

  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict colega from acessos_contas_fixture where funcao = 'profissional' and metodo = 'google_workspace';
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict gerenciada from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  insert into auth.users (id, email) values (legado, 'compromissos-familia@example.test');
  insert into public.usuario (id, perfil) values (legado, 'familia');
  -- A matriz de acessos revoga os vínculos da fixture ao final; esta prova concede os seus.
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), caso, u, admin, envelope from unnest(array[legado, prof, colega, cm, gerenciada]) u;
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (v1, admin, 'fixture.compromissos', 'paciente', caso, 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso (id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), caso, 1, 'ativo', cm, v1, admin);
  v1 := gen_random_uuid();

  sid_prof := pg_temp.entrar(prof, 'interno');
  sid_colega := pg_temp.entrar(colega, 'google_workspace');
  sid_cm := pg_temp.entrar(cm, 'interno');
  sid_ger := pg_temp.entrar(gerenciada, 'interno');
  sid_leg := pg_temp.entrar(legado, 'familia');

  base := jsonb_build_object('acao', 'criar', 'id', c1, 'versao_id', v1, 'paciente_id', caso, 'tipo', 'sessao',
    'profissional_id', prof, 'inicio', amanha, 'fim', amanha + interval '1 hour', 'modalidade', 'presencial',
    'local', envelope, 'audiencia', 'equipe_e_familia');

  -- Interruptor desligado: nenhuma leitura nem escrita.
  if pg_temp.equipe(prof, sid_prof, base)#>>'{erro,codigo}' is distinct from 'nao_encontrado'
  then raise exception 'INTERRUPTOR_DESLIGADO'; end if;
  update identidade.configuracao_sistema set valor = 'true'
    where chave in ('ffcm.agenda_caso.ativo', 'ffcm.portal_familia.ativo');

  -- Sem atestado, sem sessão própria e família na RPC da equipe: recusados.
  if pg_temp.equipe(prof, sid_prof, base, false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.equipe(prof, sid_colega, base)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    or pg_temp.equipe(gerenciada, sid_ger, base)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'EQUIPE_PORTA_ABERTA'; end if;

  -- Profissional com vínculo cria; reenvio devolve o recibo; outro caso e outro profissional são recusados.
  r := pg_temp.equipe(prof, sid_prof, base);
  if r is distinct from jsonb_build_object('id', c1, 'paciente_id', caso, 'versao', 1)
    or pg_temp.equipe(prof, sid_prof, base) is distinct from r
    or pg_temp.equipe(prof, sid_prof, base || jsonb_build_object('versao_id', gen_random_uuid()))#>>'{erro,codigo}'
      is distinct from 'conflito_idempotencia'
    or pg_temp.equipe(prof, sid_prof, base || jsonb_build_object('id', gen_random_uuid(), 'versao_id', gen_random_uuid(),
      'paciente_id', outro))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.equipe(prof, sid_prof, base || jsonb_build_object('id', gen_random_uuid(), 'versao_id', gen_random_uuid(),
      'profissional_id', colega))#>>'{erro,codigo}' is distinct from 'responsavel_invalido'
    or pg_temp.equipe(prof, sid_prof, base || jsonb_build_object('id', gen_random_uuid(), 'versao_id', gen_random_uuid(),
      'tipo', 'festa'))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
  then raise exception 'CRIACAO_PROFISSIONAL: %', r; end if;
  if not exists (select 1 from cadastro.compromisso_caso_versao v where v.compromisso_id = c1 and v.versao = 1
      and v.autor_usuario_id = prof and v.criado_em is not null)
    or not exists (select 1 from auditoria.evento e where e.acao = 'api.criar_compromisso_caso'
      and e.objeto_id = c1 and e.paciente_id = caso and e.versao_objeto = 1 and e.resultado = 'permitido')
  then raise exception 'AUTORIA_VERSAO_AUDITORIA'; end if;

  -- CM indica outro profissional do caso; compromisso só da equipe.
  r := pg_temp.equipe(cm, sid_cm, base || jsonb_build_object('id', c2, 'versao_id', gen_random_uuid(),
    'profissional_id', colega, 'audiencia', 'equipe', 'inicio', amanha + interval '3 hours',
    'fim', amanha + interval '4 hours'));
  if r->>'versao' is distinct from '1' then raise exception 'CM_INDICA_PROFISSIONAL: %', r; end if;

  -- Colega do caso vê só horário, tipo e situação do compromisso alheio; não altera.
  r := pg_temp.equipe(colega, sid_colega, jsonb_build_object('acao', 'listar', 'inicio', amanha - interval '1 day',
    'fim', amanha + interval '1 day'));
  select i into item from jsonb_array_elements(r->'itens') i where i->>'id' = c1::text;
  if item is null or item->>'completo' is distinct from 'false'
    or item ?| array['local', 'profissional_id', 'modalidade', 'audiencia', 'versao_id']
    or not (item ?& array['inicio', 'fim', 'tipo', 'situacao'])
    or not exists (select 1 from jsonb_array_elements(r->'itens') i where i->>'id' = c2::text and i->>'completo' = 'true')
    or r::text like '%' || outro::text || '%'
  then raise exception 'PROJECAO_COLEGA: %', r; end if;
  if pg_temp.equipe(colega, sid_colega, (base - 'paciente_id') || jsonb_build_object('acao', 'alterar', 'versao_esperada', 1,
      'versao_id', gen_random_uuid(), 'profissional_id', colega))#>>'{erro,codigo}'
    is distinct from 'sem_permissao'
  then raise exception 'COLEGA_ALTEROU'; end if;

  -- CM vê tudo; filtro em caso sem vínculo é recusado para o profissional.
  r := pg_temp.equipe(cm, sid_cm, jsonb_build_object('acao', 'listar', 'inicio', amanha - interval '1 day',
    'fim', amanha + interval '1 day'));
  if (select count(*) from jsonb_array_elements(r->'itens') i where i->>'completo' = 'true') <> 2
    or not exists (select 1 from jsonb_array_elements(r->'casos') x where x->>'paciente_id' = caso::text
      and x->>'gere' = 'true' and x->'equipe' @> to_jsonb(array[prof, colega]))
    or pg_temp.equipe(prof, sid_prof, jsonb_build_object('acao', 'listar', 'inicio', amanha, 'fim', amanha + interval '1 day',
      'paciente_id', outro))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.equipe(prof, sid_prof, jsonb_build_object('acao', 'listar', 'inicio', amanha,
      'fim', amanha + interval '40 days'))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
  then raise exception 'LEITURA_CM_OU_FILTRO: %', r; end if;

  -- Busca global: mesmo alcance (colega sem conteúdo, família só o familiar, sem vínculo nada).
  declare sem_vinculo uuid := gen_random_uuid(); achados jsonb;
  begin
    insert into auth.users (id, email) values (sem_vinculo, 'busca-sem-vinculo@example.test');
    insert into public.usuario (id, perfil) values (sem_vinculo, 'profissional');
    achados := pg_temp.buscar(colega);
    if not (achados @> jsonb_build_array(jsonb_build_object('compromisso_id', c1, 'completo', false),
        jsonb_build_object('compromisso_id', c2, 'completo', true)))
      or achados::text like '%' || outro::text || '%'
    then raise exception 'BUSCA_COLEGA: %', achados; end if;
    achados := pg_temp.buscar(legado);
    if jsonb_array_length(achados) <> 1 or achados#>>'{0,compromisso_id}' is distinct from c1::text
      or achados#>>'{0,completo}' is distinct from 'false'
    then raise exception 'BUSCA_FAMILIA: %', achados; end if;
    if pg_temp.buscar(sem_vinculo) <> '[]'::jsonb or pg_temp.buscar(cm, 0) <> '[]'::jsonb
      or pg_temp.buscar(cm, 102) <> '[]'::jsonb or jsonb_array_length(pg_temp.buscar(cm, 1)) <> 1
      or jsonb_array_length(pg_temp.buscar(admin, 101)) <> 2
    then raise exception 'BUSCA_LIMITES_OU_SEM_VINCULO'; end if;
    update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.agenda_caso.ativo';
    if pg_temp.buscar(admin) <> '[]'::jsonb then raise exception 'BUSCA_INTERRUPTOR'; end if;
    update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.agenda_caso.ativo';
    if has_function_privilege('authenticated', 'operacao.compromissos_busca(integer)', 'execute')
      or has_function_privilege('ffcmapp_portal_familia_owner', 'operacao.compromissos_busca(integer)', 'execute')
      or not has_function_privilege('ffcmapp_busca_owner', 'operacao.compromissos_busca(integer)', 'execute')
      -- Em produção o migrador não é superusuário: o EXECUTE precisa vir do dono da função.
      or (select array_agg(distinct grantor::text) from information_schema.routine_privileges
        where routine_schema = 'operacao' and routine_name = 'compromissos_busca'
          and grantee = 'ffcmapp_busca_owner') is distinct from array['ffcmapp_compromissos_caso_owner']
    then raise exception 'BUSCA_GRANTS'; end if;
  end;

  -- Família: vê só o de audiência familiar, sem a publicação manual; a RPC da família recusa a equipe.
  r := pg_temp.familia(legado, sid_leg, caso, '{"acao":"listar"}');
  if jsonb_array_length(r->'itens') is distinct from 1 or r#>>'{itens,0,id}' is distinct from c1::text
    or r#>>'{itens,0,pode_pedir}' is distinct from 'true' or r::text like '%' || c2::text || '%'
    or r::text like '%' || prof::text || '%'
    or pg_temp.familia(legado, sid_leg, outro, '{"acao":"listar"}')#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.familia(prof, sid_prof, caso, '{"acao":"listar"}')#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'LEITURA_FAMILIA: %', r; end if;
  r := pg_temp.familia(gerenciada, sid_ger, caso, '{"acao":"listar"}');
  if jsonb_array_length(r->'itens') is distinct from 1 then raise exception 'FAMILIA_GERENCIADA: %', r; end if;

  -- Avisos (J8): compromisso familiar novo gera origem; o da equipe não.
  perform public.acessos_claims_fixture(legado, sid_leg, 'password');
  set local role ffcmapp_portal_familia_owner;
  if (select count(*) from operacao.compromissos_avisos_familia(caso) a where a.origem_id = c1 and a.versao = 1) <> 1
    or exists (select 1 from operacao.compromissos_avisos_familia(caso) a where a.origem_id = c2)
  then raise exception 'AVISO_NOVO'; end if;
  reset role;

  -- Pedido com 48 h fica aberto para o CM; com menos de 24 h é recusado no banco.
  insert into cadastro.compromisso_caso (id, paciente_id, criado_por_usuario_id) values (c3, caso, prof);
  insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo, profissional_usuario_id,
    inicio, fim, modalidade, audiencia, situacao, autor_usuario_id)
    values (gen_random_uuid(), c3, caso, 1, 'consulta', prof, clock_timestamp() + interval '20 hours',
      clock_timestamp() + interval '21 hours', 'online', 'equipe_e_familia', 'previsto', prof);
  if pg_temp.familia(legado, sid_leg, caso, jsonb_build_object('acao', 'pedir', 'compromisso_id', c3, 'versao', 1,
      'pedido_id', gen_random_uuid(), 'motivo', envelope))#>>'{erro,codigo}' is distinct from 'conflito'
    or pg_temp.familia(legado, sid_leg, caso, jsonb_build_object('acao', 'pedir', 'compromisso_id', c2, 'versao', 1,
      'pedido_id', gen_random_uuid(), 'motivo', envelope))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.familia(legado, sid_leg, caso, jsonb_build_object('acao', 'pedir', 'compromisso_id', c1, 'versao', 1,
      'pedido_id', gen_random_uuid()))#>>'{erro,codigo}' is distinct from 'entrada_invalida'
  then raise exception 'PRAZO_OU_AUDIENCIA_DO_PEDIDO'; end if;
  if exists (select 1 from jsonb_array_elements(pg_temp.familia(legado, sid_leg, caso, '{"acao":"listar"}')->'itens') i
      where i->>'id' = c3::text and i->>'pode_pedir' = 'true')
  then raise exception 'PODE_PEDIR_COM_MENOS_DE_24H'; end if;
  r := pg_temp.familia(legado, sid_leg, caso, jsonb_build_object('acao', 'pedir', 'compromisso_id', c1, 'versao', 1,
    'pedido_id', pedido, 'motivo', envelope, 'sugestao_inicio', amanha + interval '1 day'));
  if r is distinct from jsonb_build_object('id', pedido, 'compromisso_id', c1)
    or pg_temp.familia(legado, sid_leg, caso, jsonb_build_object('acao', 'pedir', 'compromisso_id', c1, 'versao', 1,
      'pedido_id', pedido, 'motivo', envelope)) is distinct from r
    or pg_temp.familia(gerenciada, sid_ger, caso, jsonb_build_object('acao', 'pedir', 'compromisso_id', c1, 'versao', 1,
      'pedido_id', gen_random_uuid(), 'motivo', envelope))#>>'{erro,codigo}' is distinct from 'conflito'
  then raise exception 'PEDIDO_48H: %', r; end if;

  -- Família de outro caso não pede; profissional não decide; CM decide.
  if pg_temp.familia(legado, sid_leg, outro, jsonb_build_object('acao', 'pedir', 'compromisso_id', c1, 'versao', 1,
      'pedido_id', gen_random_uuid(), 'motivo', envelope))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or jsonb_array_length(pg_temp.equipe(prof, sid_prof, '{"acao":"remarcacoes"}')->'itens') is distinct from 0
    or pg_temp.equipe(prof, sid_prof, jsonb_build_object('acao', 'decidir', 'pedido_id', pedido, 'decisao', 'aceitar',
      'versao_id', gen_random_uuid(), 'inicio', amanha + interval '1 day', 'fim', amanha + interval '25 hours'))
      #>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'ALCADA_DA_REMARCACAO'; end if;
  r := pg_temp.equipe(cm, sid_cm, '{"acao":"remarcacoes"}');
  if jsonb_array_length(r->'itens') is distinct from 1 or r#>>'{itens,0,id}' is distinct from pedido::text
    or r#>'{itens,0,motivo}' is distinct from envelope
  then raise exception 'FILA_DO_CM: %', r; end if;

  -- Aceite gera nova versão; a anterior permanece; a família recebe aviso de alterado.
  v1 := gen_random_uuid();
  r := pg_temp.equipe(cm, sid_cm, jsonb_build_object('acao', 'decidir', 'pedido_id', pedido, 'decisao', 'aceitar',
    'versao_id', v1, 'inicio', amanha + interval '1 day', 'fim', amanha + interval '25 hours'));
  if r - 'paciente_id' is distinct from jsonb_build_object('id', pedido, 'estado', 'aceito', 'versao', 2)
    or r->>'paciente_id' is distinct from caso::text
    or (select count(*) from cadastro.compromisso_caso_versao v where v.compromisso_id = c1) <> 2
    or not exists (select 1 from cadastro.compromisso_caso_versao v where v.compromisso_id = c1 and v.versao = 1
      and v.inicio = amanha)
    or not exists (select 1 from cadastro.compromisso_caso_versao v where v.id = v1 and v.versao = 2
      and v.pedido_remarcacao_id = pedido and v.local_cifrado = envelope and v.autor_usuario_id = cm)
  then raise exception 'ACEITE_VERSIONA: %', r; end if;
  perform public.acessos_claims_fixture(legado, sid_leg, 'password');
  set local role ffcmapp_portal_familia_owner;
  if not exists (select 1 from operacao.compromissos_avisos_familia(caso) a where a.origem_id = c1 and a.versao = 2)
  then raise exception 'AVISO_ALTERADO'; end if;
  reset role;

  -- Versão vencida é conflito; alteração para audiência da equipe retira da família e do aviso.
  if pg_temp.equipe(prof, sid_prof, (base - 'paciente_id') || jsonb_build_object('acao', 'alterar', 'versao_esperada', 1,
      'versao_id', gen_random_uuid())) is distinct from '{"erro":{"codigo":"conflito_versao","versao_atual":2}}'::jsonb
  then raise exception 'CONFLITO_VERSAO'; end if;
  r := pg_temp.equipe(prof, sid_prof, (base - 'paciente_id') || jsonb_build_object('acao', 'alterar', 'versao_esperada', 2,
    'versao_id', gen_random_uuid(), 'audiencia', 'equipe'));
  if r->>'versao' is distinct from '3'
    or jsonb_array_length(pg_temp.familia(legado, sid_leg, caso, '{"acao":"listar"}')->'itens') is distinct from 1
  then raise exception 'RETIRADA_DA_FAMILIA: %', r; end if;
  perform public.acessos_claims_fixture(legado, sid_leg, 'password');
  set local role ffcmapp_portal_familia_owner;
  if exists (select 1 from operacao.compromissos_avisos_familia(caso) a where a.origem_id = c1)
  then raise exception 'AVISO_DA_EQUIPE'; end if;
  reset role;

  -- Recusa com motivo: aviso só para quem pediu.
  r := pg_temp.equipe(prof, sid_prof, (base - 'paciente_id') || jsonb_build_object('acao', 'alterar', 'versao_esperada', 3,
    'versao_id', gen_random_uuid(), 'audiencia', 'equipe_e_familia'));
  pedido := gen_random_uuid();
  perform pg_temp.familia(gerenciada, sid_ger, caso, jsonb_build_object('acao', 'pedir', 'compromisso_id', c1,
    'versao', 4, 'pedido_id', pedido, 'motivo', envelope));
  if pg_temp.equipe(cm, sid_cm, jsonb_build_object('acao', 'decidir', 'pedido_id', pedido, 'decisao', 'recusar'))
      #>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.equipe(cm, sid_cm, jsonb_build_object('acao', 'decidir', 'pedido_id', pedido, 'decisao', 'recusar',
      'motivo', envelope))->>'estado' is distinct from 'recusado'
  then raise exception 'RECUSA'; end if;
  perform public.acessos_claims_fixture(gerenciada, sid_ger, 'password');
  set local role ffcmapp_portal_familia_owner;
  if not exists (select 1 from operacao.compromissos_avisos_familia(caso) a where a.origem_id = pedido) then
    raise exception 'AVISO_RECUSA'; end if;
  reset role;
  perform public.acessos_claims_fixture(legado, sid_leg, 'password');
  set local role ffcmapp_portal_familia_owner;
  if exists (select 1 from operacao.compromissos_avisos_familia(caso) a where a.origem_id = pedido) then
    raise exception 'AVISO_RECUSA_DE_TERCEIRO'; end if;
  reset role;
  if (pg_temp.familia(gerenciada, sid_ger, caso, '{"acao":"listar"}')#>'{itens}') @> jsonb_build_array(
      jsonb_build_object('id', c1, 'pedido', jsonb_build_object('estado', 'recusado'))) is not true
  then raise exception 'RECUSA_VISIVEL_A_FAMILIA'; end if;

  -- Imutabilidade direta e revogação.
  begin
    update cadastro.compromisso_caso_versao set inicio = inicio where compromisso_id = c1;
    raise exception 'VERSAO_MUTAVEL';
  exception when insufficient_privilege then null;
  end;
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope, versao = versao + 1 where paciente_id = caso and usuario_id in (prof, legado);
  if pg_temp.equipe(prof, sid_prof, jsonb_build_object('acao', 'listar', 'inicio', amanha, 'fim', amanha + interval '1 day',
      'paciente_id', caso))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or jsonb_array_length(pg_temp.equipe(prof, sid_prof, jsonb_build_object('acao', 'listar', 'inicio', amanha,
      'fim', amanha + interval '1 day'))->'itens') is distinct from 0
    or pg_temp.equipe(prof, sid_prof, (base - 'paciente_id') || jsonb_build_object('acao', 'alterar', 'versao_esperada', 4,
      'versao_id', gen_random_uuid()))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    -- O familiar legado sem nenhum vínculo vigente perde a própria sessão familiar.
    or coalesce(pg_temp.familia(legado, sid_leg, caso, '{"acao":"listar"}')#>>'{erro,codigo}', '')
      not in ('sem_permissao', 'nao_autenticado')
  then raise exception 'REVOGACAO'; end if;

  -- CM titular sem vínculo não gere; substituto vigente com vínculo gere.
  declare substituto uuid; sid_sub uuid;
  begin
    select usuario_id into strict substituto from acessos_contas_fixture
      where funcao = 'case_manager' and metodo = 'google_workspace';
    insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
      values (gen_random_uuid(), caso, substituto, admin, envelope);
    sid_sub := pg_temp.entrar(substituto, 'google_workspace');
    if pg_temp.equipe(substituto, sid_sub, '{"acao":"remarcacoes"}')#>'{itens}' is distinct from '[]'::jsonb
      or exists (select 1 from jsonb_array_elements(pg_temp.equipe(substituto, sid_sub,
        jsonb_build_object('acao', 'listar', 'inicio', amanha - interval '1 day', 'fim', amanha + interval '2 days'))->'casos') c
        where c->>'gere' = 'true')
    then raise exception 'SUBSTITUTO_SEM_SUBSTITUICAO_GERIU'; end if;
    insert into cadastro.substituicao_case_manager (id, paciente_id, versao, responsavel_usuario_id, substituto_usuario_id,
      inicio, fim, motivo_cifrado, auditoria_id, registrada_por_usuario_id)
      select gen_random_uuid(), caso, 1, cm, substituto, clock_timestamp() - interval '1 hour',
        clock_timestamp() + interval '1 day', envelope, e.id, admin
      from auditoria.evento e where e.acao = 'fixture.compromissos' limit 1;
    if not exists (select 1 from jsonb_array_elements(pg_temp.equipe(substituto, sid_sub,
        jsonb_build_object('acao', 'listar', 'inicio', amanha - interval '1 day', 'fim', amanha + interval '2 days'))->'casos') c
        where c->>'paciente_id' = caso::text and c->>'gere' = 'true')
    then raise exception 'SUBSTITUTO_VIGENTE_NAO_GERE'; end if;
    update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
      motivo_revogacao_cifrado = envelope, versao = versao + 1 where paciente_id = caso and usuario_id = cm;
    if pg_temp.equipe(cm, sid_cm, '{"acao":"remarcacoes"}')#>'{itens}' is distinct from '[]'::jsonb
      or pg_temp.equipe(cm, sid_cm, (base - 'paciente_id') || jsonb_build_object('acao', 'alterar',
        'versao_esperada', 4, 'versao_id', gen_random_uuid()))#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'CM_SEM_VINCULO_GERIU'; end if;
  end;

  -- Decisão auditada com o caso; nenhuma outra função de operacao executável pelo Portal.
  if not exists (select 1 from auditoria.evento e where e.acao = 'api.decidir_remarcacao'
      and e.resultado = 'permitido' and e.paciente_id = caso)
    or exists (select 1 from pg_proc f join pg_namespace n on n.oid = f.pronamespace
      where n.nspname = 'operacao' and f.proname <> 'compromissos_avisos_familia'
        and has_function_privilege('ffcmapp_portal_familia_owner', f.oid, 'execute')
        and f.proname like 'compromisso%')
  then raise exception 'AUDITORIA_DECISAO_OU_GRANT_PORTAL'; end if;

  -- Administradora alcança qualquer caso; a recusa negada fica auditada.
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  r := pg_temp.equipe(admin, sid_admin, jsonb_build_object('acao', 'listar', 'inicio', amanha - interval '1 day',
    'fim', amanha + interval '2 days'));
  -- Caso inexistente: recusa de entrada, auditada (a consulta à trilha vem no comando seguinte).
  item := jsonb_build_object('antes', (select count(*) from auditoria.evento e
    where e.acao = 'api.criar_compromisso_caso' and e.ator_usuario_id = admin and e.resultado = 'negado'));
  base := base || jsonb_build_object('antes', item->'antes');
  item := pg_temp.equipe(admin, sid_admin, (base - 'antes') || jsonb_build_object('id', gen_random_uuid(),
    'versao_id', gen_random_uuid(), 'paciente_id', gen_random_uuid(), 'profissional_id', admin));
  if item#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or (select count(*) from auditoria.evento e where e.acao = 'api.criar_compromisso_caso'
      and e.ator_usuario_id = admin and e.resultado = 'negado') <> (base->>'antes')::integer + 1
  then raise exception 'ADMIN_CASO_INEXISTENTE: %', item; end if;
  if (select count(*) from jsonb_array_elements(r->'itens') i where i->>'completo' = 'true') < 2
    or not exists (select 1 from auditoria.evento e where e.acao = 'api.pedir_remarcacao' and e.resultado = 'negado')
  then raise exception 'ADMINISTRADORA_OU_AUDITORIA: %', r; end if;
end $$;
rollback;
\echo 'FR-104/FR-105: vínculo, projeção do colega, audiência familiar, 24 h, aceite versionado, recusa, avisos, revogação e auditoria passaram.'
