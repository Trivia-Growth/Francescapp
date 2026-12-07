-- Item 36: avisos no aparelho (Web Push). Contas, sessões e endpoints fictícios; RPC, policies,
-- triggers e grants reais. Prova: inscrição só da própria pessoa, endereço só de serviço de push,
-- quem recebe por perfil e vínculo, fila sem dado sensível, reserva refaz a elegibilidade,
-- inscrição vencida sai e conta desativada perde os aparelhos.
\set ON_ERROR_STOP on
\ir acompanhamento_familia_local.sql
\ir ../migrations/20261202220000_registro_turno_compartilhado.sql
\ir ../migrations/20261126300000_avisos_no_app.sql
\ir ../migrations/20261128100000_configuracao_sistema_faixa.sql
\ir ../migrations/20261202210000_etapas_e_andamento.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261208100000_central_atencao.sql
\ir ../migrations/20261208200000_avisos_familia.sql
\ir ../migrations/20261209100000_compromissos_caso.sql
\ir ../migrations/20261213200000_relatorio_mensal_familia.sql
\ir ../migrations/20261214100000_relatorio_mensal_objetivo_vigente_no_mes.sql
-- Tabela de `tarefas-por-conta` (#300, 20261215200000) com as colunas idênticas às da migration:
-- a migration real depende da cadeia da Ficha, que esta fixture não carrega. A existência do
-- trigger na ordem do lote é provada no esquema de produção (avisos_aparelho_tarefa_producao.sql).
create table if not exists cadastro.tarefa_atribuicao (
  id uuid not null unique,
  tarefa_id uuid not null references cadastro.tarefa_cuidado(id),
  paciente_id uuid not null references cadastro.paciente(id),
  versao integer not null check (versao > 0),
  responsavel_usuario_id uuid not null references public.usuario(id),
  ator_usuario_id uuid not null references public.usuario(id),
  atribuida_em timestamptz not null default statement_timestamp(),
  auditoria_id uuid not null references auditoria.evento(id),
  primary key (tarefa_id, versao)
);
\ir ../migrations/20261215300000_avisos_aparelho.sql

begin;
create function pg_temp.aparelho(ator uuid, sid uuid, acao text, inscricao jsonb default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform public.acessos_claims_fixture(ator, sid, case when exists (select 1 from acessos_contas_fixture c
    where c.usuario_id = ator and c.metodo = 'google_workspace') then 'oauth' else 'password' end);
  set local role authenticated;
  r := api.avisos_aparelho(sid, gen_random_uuid(), acao, inscricao);
  reset role;
  return r;
end $$;

-- Admite uma sessão nova (a da fixture pode estar encerrada no app) e deixa os claims ativos.
create function pg_temp.entrar(ator uuid, metodo text) returns uuid language plpgsql as $$
declare sid uuid := gen_random_uuid(); resposta jsonb;
begin
  insert into auth.sessions values (sid, ator, null);
  perform public.acessos_claims_fixture(ator, sid, metodo);
  set local role authenticated;
  resposta := case when metodo = 'password' then api.admitir_sessao_interna_nativa(gen_random_uuid())
    else api.admitir_sessao_nativa(gen_random_uuid()) end;
  reset role;
  if resposta#>>'{usuario,id}' is distinct from ator::text then raise exception 'FIXTURE_SEM_SESSAO: %', resposta; end if;
  return sid;
end $$;

create function pg_temp.inscricao(endpoint text) returns jsonb language sql as $$
  select jsonb_build_object('endpoint', endpoint, 'p256dh', 'B' || repeat('A', 86), 'segredo', repeat('Q', 22))
$$;

create function pg_temp.reservar() returns jsonb language plpgsql as $$
declare r jsonb;
begin
  set local role ffcmapp_avisos_aparelho_executor;
  r := operacao.avisos_aparelho_reservar(200);
  reset role;
  return r;
end $$;

-- Tipos pendentes por pessoa, para conferir quem recebe.
create function pg_temp.fila(usuario uuid) returns text[] language sql as $$
  select coalesce(array_agg(f.tipo order by f.tipo), '{}') from operacao.aviso_aparelho_fila f
  where f.usuario_id = usuario and f.enviado_em is null
$$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  envelope jsonb := public.acessos_envelope_fixture();
  cm uuid; sid_cm uuid; prof uuid; sid_prof uuid; familia uuid; sid_familia uuid;
  outra_familia uuid; sid_outra uuid;
  e_familia constant text := 'https://fcm.googleapis.com/fcm/send/familia-1:abc';
  e_cm constant text := 'https://updates.push.services.mozilla.com/wpush/v2/cm-1';
  e_prof constant text := 'https://web.push.apple.com/QProf1';
  e_admin constant text := 'https://wns2-par02p.notify.windows.com/w/?token=admin1';
  e_outra constant text := 'https://fcm.googleapis.com/fcm/send/outra-1';
  relato uuid := gen_random_uuid(); resposta uuid := gen_random_uuid(); interna uuid := gen_random_uuid();
  relato_atencao uuid := gen_random_uuid();
  relatorio uuid := gen_random_uuid(); compromisso uuid := gen_random_uuid(); so_equipe uuid := gen_random_uuid();
  relato_b uuid := gen_random_uuid(); tarefa_b uuid := gen_random_uuid(); sid_novo uuid; tarefa uuid := gen_random_uuid(); versao_tarefa integer := 3; vencidas uuid[];
  auditoria uuid; r jsonb; item jsonb; tabela text;
begin
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  select usuario_id into strict outra_familia from acessos_contas_fixture
    where funcao = 'familia' and metodo = 'google_workspace';
  sid_cm := pg_temp.entrar(cm, 'password');
  sid_prof := pg_temp.entrar(prof, 'password');
  sid_familia := pg_temp.entrar(familia, 'password');
  sid_outra := pg_temp.entrar(outra_familia, 'oauth');

  -- ACL: nada direto para os papéis da aplicação; executor só reserva e limpa; owner sem membros.
  foreach tabela in array array['identidade.inscricao_aparelho', 'operacao.aviso_aparelho_fila',
      'operacao.aviso_aparelho_atencao'] loop
    if has_table_privilege('authenticated', tabela, 'select,insert,update,delete')
      or has_table_privilege('anon', tabela, 'select,insert,update,delete')
      or has_table_privilege('service_role', tabela, 'select,insert,update,delete')
      or has_table_privilege('ffcmapp_avisos_aparelho_executor', tabela, 'select,insert,update,delete')
    then raise exception 'AVISOS_APARELHO_TABELA_EXPOSTA: %', tabela; end if;
  end loop;
  if not has_function_privilege('authenticated', 'api.avisos_aparelho(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('anon', 'api.avisos_aparelho(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.avisos_aparelho(uuid,uuid,text,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.avisos_aparelho_reservar(integer)', 'execute')
    or has_function_privilege('authenticated', 'operacao.avisos_aparelho_vencidas(uuid[])', 'execute')
    or has_function_privilege('authenticated', 'operacao.avisos_aparelho_varrer()', 'execute')
    or has_function_privilege('authenticated', 'operacao.avisos_aparelho_enfileirar(uuid,text,text,uuid,text)', 'execute')
    or has_function_privilege('authenticated', 'operacao.motivos_atencao_casos(uuid[])', 'execute')
    or has_function_privilege('authenticated', 'identidade.inscricao_aparelho_liberar(text,uuid)', 'execute')
    or has_function_privilege('ffcmapp_avisos_aparelho_executor', 'operacao.avisos_aparelho_enfileirar(uuid,text,text,uuid,text)', 'execute')
    or has_function_privilege('ffcmapp_avisos_aparelho_executor', 'api.avisos_aparelho(uuid,uuid,text,jsonb)', 'execute')
    or not has_function_privilege('ffcmapp_avisos_aparelho_executor', 'operacao.avisos_aparelho_reservar(integer)', 'execute')
    or exists (select 1 from pg_auth_members m join pg_roles r on r.oid = m.roleid
      where r.rolname in ('ffcmapp_avisos_aparelho_owner', 'ffcmapp_avisos_aparelho_executor',
        'ffcmapp_avisos_aparelho_api_owner'))
    or has_column_privilege('ffcmapp_avisos_aparelho_api_owner', 'public.usuario', 'ativo', 'update')
    or has_table_privilege('ffcmapp_avisos_aparelho_api_owner', 'operacao.aviso_aparelho_fila', 'select,insert,update,delete')
    or has_function_privilege('ffcmapp_avisos_aparelho_api_owner', 'operacao.avisos_aparelho_reservar(integer)', 'execute')
    or has_schema_privilege('ffcmapp_avisos_aparelho_api_owner', 'api', 'CREATE')
    or has_column_privilege('ffcmapp_avisos_aparelho_owner', 'public.usuario', 'ativo', 'update')
    or has_schema_privilege('ffcmapp_avisos_aparelho_owner', 'operacao', 'CREATE')
    or has_schema_privilege('ffcmapp_central_atencao_owner', 'operacao', 'CREATE')
  then raise exception 'AVISOS_APARELHO_GRANTS_AMPLOS'; end if;
  -- O owner não lê nenhuma coluna de conteúdo.
  if has_column_privilege('ffcmapp_avisos_aparelho_owner', 'cadastro.diario_registro_versao', 'conteudo_cifrado', 'select')
    or has_column_privilege('ffcmapp_avisos_aparelho_owner', 'cadastro.relatorio_mensal_familia_versao', 'conteudo_cifrado', 'select')
    or has_column_privilege('ffcmapp_avisos_aparelho_owner', 'cadastro.compromisso_caso_versao', 'local_cifrado', 'select')
    or has_column_privilege('ffcmapp_avisos_aparelho_owner', 'cadastro.paciente', 'nome_cifrado', 'select')
  then raise exception 'AVISOS_APARELHO_LE_CONTEUDO'; end if;

  -- Vínculos vigentes com o caso A (a cadeia anterior pode ter revogado os da fixture).
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), caso, u, admin, envelope from unnest(array[cm, prof, familia, outra_familia]) u
    where not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = caso and a.usuario_id = u
      and a.revogada_em is null);
  -- CM titular do caso A.
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'fixture.avisos_aparelho', 'paciente', caso, 'permitido', gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso (id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    select gen_random_uuid(), caso, coalesce(max(h.versao), 0) + 1, 'ativo', cm, auditoria, admin
    from cadastro.acompanhamento_caso h where h.paciente_id = caso;

  -- Interruptor desligado (padrão): consulta diz inativo, inscrever é recusado, nada é gravado.
  if (select valor from identidade.configuracao_sistema where chave = 'ffcm.avisos_aparelho.ativo') <> 'false'::jsonb
    then raise exception 'NASCE_LIGADO'; end if;
  r := pg_temp.aparelho(familia, sid_familia, 'consultar');
  if r is distinct from '{"ativo":false,"inscrito":false}'::jsonb then raise exception 'DESLIGADO_CONSULTA: %', r; end if;
  if pg_temp.aparelho(familia, sid_familia, 'inscrever', pg_temp.inscricao(e_familia))#>>'{erro,codigo}'
      is distinct from 'nao_encontrado'
    or exists (select 1 from identidade.inscricao_aparelho) then raise exception 'DESLIGADO_INSCREVEU'; end if;
  update identidade.configuracao_sistema set valor = 'true'
    where chave in ('ffcm.avisos_aparelho.ativo', 'ffcm.portal_familia.ativo', 'ffcm.diario.ativo',
      'ffcm.relatorio_mensal.ativo', 'ffcm.agenda_caso.ativo');

  -- Entradas recusadas: endereço fora dos serviços de push, http, chave malformada, campo extra.
  if pg_temp.aparelho(familia, sid_familia, 'inscrever', pg_temp.inscricao('https://atacante.example/coletar'))#>>'{erro,codigo}'
      is distinct from 'entrada_invalida'
    or pg_temp.aparelho(familia, sid_familia, 'inscrever', pg_temp.inscricao('http://fcm.googleapis.com/fcm/send/x'))#>>'{erro,codigo}'
      is distinct from 'entrada_invalida'
    or pg_temp.aparelho(familia, sid_familia, 'inscrever', pg_temp.inscricao('https://fcm.googleapis.com.atacante.example/x'))#>>'{erro,codigo}'
      is distinct from 'entrada_invalida'
    or pg_temp.aparelho(familia, sid_familia, 'inscrever', pg_temp.inscricao(e_familia) || '{"p256dh":"curta"}')#>>'{erro,codigo}'
      is distinct from 'entrada_invalida'
    or pg_temp.aparelho(familia, sid_familia, 'inscrever', pg_temp.inscricao(e_familia) || '{"usuario_id":"x"}')#>>'{erro,codigo}'
      is distinct from 'entrada_invalida'
    or pg_temp.aparelho(familia, sid_familia, 'apagar_tudo')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or exists (select 1 from identidade.inscricao_aparelho)
  then raise exception 'ENTRADA_INVALIDA_ACEITA'; end if;
  -- Sessão de outra pessoa não serve.
  if pg_temp.aparelho(familia, sid_cm, 'inscrever', pg_temp.inscricao(e_familia))#>>'{erro,codigo}'
    is distinct from 'nao_autenticado' then raise exception 'SESSAO_ALHEIA_ACEITA'; end if;

  -- Cada um inscreve o próprio aparelho.
  if pg_temp.aparelho(familia, sid_familia, 'inscrever', pg_temp.inscricao(e_familia)) is distinct from '{"ativo":true,"inscrito":true}'
    or pg_temp.aparelho(outra_familia, sid_outra, 'inscrever', pg_temp.inscricao(e_outra))->>'inscrito' <> 'true'
    or pg_temp.aparelho(cm, sid_cm, 'inscrever', pg_temp.inscricao(e_cm))->>'inscrito' <> 'true'
    or pg_temp.aparelho(prof, sid_prof, 'inscrever', pg_temp.inscricao(e_prof))->>'inscrito' <> 'true'
    or pg_temp.aparelho(admin, sid_admin, 'inscrever', pg_temp.inscricao(e_admin))->>'inscrito' <> 'true'
  then raise exception 'INSCRICAO_PROPRIA_FALHOU'; end if;
  -- RLS do dono da RPC: com a identidade da Família, só as linhas dela existem; apagar a de outra
  -- pessoa não alcança nada, e gravar em nome de outra pessoa é recusado.
  perform public.acessos_claims_fixture(familia, sid_familia, 'password');
  set local role ffcmapp_avisos_aparelho_api_owner;
  if exists (select 1 from identidade.inscricao_aparelho where usuario_id <> familia)
    or not exists (select 1 from identidade.inscricao_aparelho where usuario_id = familia)
  then reset role; raise exception 'RLS_INSCRICAO_ALHEIA_VISIVEL'; end if;
  delete from identidade.inscricao_aparelho where endpoint = e_cm;
  begin
    insert into identidade.inscricao_aparelho (usuario_id, sessao_id, endpoint, p256dh, segredo)
      values (cm, sid_cm, 'https://fcm.googleapis.com/fcm/send/forjado', 'B' || repeat('A', 86), repeat('Q', 22));
    reset role;
    raise exception 'RLS_INSCREVEU_EM_NOME_DE_OUTRO';
  exception when insufficient_privilege then null;
  end;
  reset role;
  if not exists (select 1 from identidade.inscricao_aparelho where endpoint = e_cm) then
    raise exception 'RLS_APAGOU_ALHEIA'; end if;
  -- Mesma conta, sessão nova no mesmo aparelho: consultar passa a inscrição para a sessão atual.
  sid_novo := pg_temp.entrar(outra_familia, 'oauth');
  r := pg_temp.aparelho(outra_familia, sid_novo, 'consultar', jsonb_build_object('endpoint', e_outra));
  if r->>'inscrito' is distinct from 'true'
    or (select sessao_id from identidade.inscricao_aparelho where endpoint = e_outra) <> sid_novo
  then raise exception 'CONSULTA_NAO_RENOVOU_SESSAO'; end if;
  -- RLS da API: o aparelho de outra pessoa não aparece nem sai.
  if pg_temp.aparelho(cm, sid_cm, 'consultar', jsonb_build_object('endpoint', e_familia))->>'inscrito' <> 'false'
    or pg_temp.aparelho(cm, sid_cm, 'remover', jsonb_build_object('endpoint', e_familia))->>'inscrito' <> 'false'
    or not exists (select 1 from identidade.inscricao_aparelho where endpoint = e_familia and usuario_id = familia)
  then raise exception 'APARELHO_ALHEIO_ALCANCADO'; end if;

  -- Diário: relato da família publicado avisa o CM; rascunho não avisa ninguém.
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id) values
    (relato, caso, 'relato_familiar', familia), (resposta, caso, 'evolucao_profissional', cm),
    (interna, caso, 'evolucao_profissional', cm);
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, versao_esperada, estado, audiencia, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), relato, 1, null, 'publicado', 'equipe', envelope, familia);
  if pg_temp.fila(cm) <> array['familia_relatou'] or pg_temp.fila(prof) <> '{}' or pg_temp.fila(familia) <> '{}'
  then raise exception 'RELATO_DESTINO: cm % prof % fam %', pg_temp.fila(cm), pg_temp.fila(prof), pg_temp.fila(familia); end if;
  if pg_temp.fila(admin) <> '{}' then raise exception 'ADMIN_SEM_SER_CM_RECEBEU'; end if;
  -- Administradora que é CM do caso B recebe os avisos de CM daquele caso.
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'fixture.avisos_aparelho', 'paciente', caso_b, 'permitido', gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso (id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    select gen_random_uuid(), caso_b, coalesce(max(h.versao), 0) + 1, 'ativo', admin, auditoria, admin
    from cadastro.acompanhamento_caso h where h.paciente_id = caso_b;
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id) values
    (relato_b, caso_b, 'relato_familiar', familia);
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), relato_b, 1, 'publicado', 'equipe', envelope, familia);
  if pg_temp.fila(admin) <> array['familia_relatou'] or (select paciente_id from operacao.aviso_aparelho_fila
      where usuario_id = admin) <> caso_b then raise exception 'ADMIN_CM_NAO_RECEBEU'; end if;
  -- Resposta da equipe com audiência familiar avisa só quem relatou; resposta interna não avisa.
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, responde_registro_id, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), interna, 1, 'publicado', 'equipe', relato, envelope, cm),
      (gen_random_uuid(), resposta, 1, 'publicado', 'equipe_e_familia', relato, envelope, cm);
  if pg_temp.fila(familia) <> array['equipe_respondeu'] or pg_temp.fila(outra_familia) <> '{}' then
    raise exception 'RESPOSTA_DESTINO: % %', pg_temp.fila(familia), pg_temp.fila(outra_familia); end if;
  -- Retificar o mesmo registro não avisa de novo.
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, versao_esperada, estado, audiencia, responde_registro_id, conteudo_cifrado,
     justificativa_cifrada, criado_por_usuario_id)
    values (gen_random_uuid(), resposta, 2, 1, 'retificado', 'equipe_e_familia', relato, envelope, envelope, cm);
  if (select count(*) from operacao.aviso_aparelho_fila where usuario_id = familia) <> 1 then
    raise exception 'RETIFICACAO_REAVISOU'; end if;

  -- Relatório do mês publicado: as duas contas Família do caso, nunca a equipe.
  insert into cadastro.relatorio_mensal_familia (id, paciente_id, competencia)
    values (relatorio, caso, date_trunc('month', current_date)::date);
  insert into cadastro.relatorio_mensal_familia_versao
    (id, relatorio_id, versao, estado, origem, conteudo_cifrado, versao_prompt, itens, autor_usuario_id, auditoria_id)
    values (gen_random_uuid(), relatorio, 1, 'rascunho', 'compilacao', envelope, 'v1', 0, cm, auditoria);
  insert into cadastro.relatorio_mensal_familia_versao
    (id, relatorio_id, versao, estado, origem, conteudo_cifrado, autor_usuario_id, auditoria_id)
    values (gen_random_uuid(), relatorio, 2, 'revisado', 'case_manager', envelope, cm, auditoria);
  if exists (select 1 from operacao.aviso_aparelho_fila where tipo = 'relatorio_mes') then
    raise exception 'RASCUNHO_AVISOU'; end if;
  insert into cadastro.relatorio_mensal_familia_versao
    (id, relatorio_id, versao, estado, origem, conteudo_versao, autor_usuario_id, auditoria_id)
    values (gen_random_uuid(), relatorio, 3, 'publicado', 'case_manager', 2, cm, auditoria);
  if pg_temp.fila(familia) <> array['equipe_respondeu', 'relatorio_mes']
    or pg_temp.fila(outra_familia) <> array['relatorio_mes'] or 'relatorio_mes' = any (pg_temp.fila(cm))
  then raise exception 'RELATORIO_DESTINO'; end if;

  -- Compromisso: confirmado quando passa a valer para a família, remarcado quando muda o horário;
  -- outra mudança e compromisso só da equipe não avisam.
  insert into cadastro.compromisso_caso (id, paciente_id, criado_por_usuario_id) values
    (compromisso, caso, cm), (so_equipe, caso, cm);
  insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo, profissional_usuario_id,
    inicio, fim, modalidade, audiencia, situacao, autor_usuario_id) values
    (gen_random_uuid(), compromisso, caso, 1, 'consulta', prof, now() + interval '3 days', now() + interval '3 days 1 hour',
      'online', 'equipe_e_familia', 'previsto', cm),
    (gen_random_uuid(), so_equipe, caso, 1, 'reuniao', prof, now() + interval '3 days', now() + interval '3 days 1 hour',
      'online', 'equipe', 'previsto', cm);
  insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo, profissional_usuario_id,
    inicio, fim, modalidade, audiencia, situacao, autor_usuario_id) values
    (gen_random_uuid(), compromisso, caso, 2, 'consulta', prof, now() + interval '4 days', now() + interval '4 days 1 hour',
      'online', 'equipe_e_familia', 'previsto', cm);
  insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo, profissional_usuario_id,
    inicio, fim, modalidade, audiencia, situacao, autor_usuario_id)
    select gen_random_uuid(), compromisso, caso, 3, 'consulta', prof, v.inicio, v.fim, 'presencial',
      'equipe_e_familia', 'previsto', cm from cadastro.compromisso_caso_versao v
    where v.compromisso_id = compromisso and v.versao = 2;
  if (select array_agg(f.tipo || '@' || split_part(f.chave, ':', 2) order by f.chave) from operacao.aviso_aparelho_fila f
      where f.usuario_id = familia and f.tipo like 'compromisso%')
    is distinct from array['compromisso_confirmado@1', 'compromisso_remarcado@2']
  then raise exception 'COMPROMISSO_DESTINO'; end if;

  -- Tarefa atribuída por conta a outra pessoa avisa quem recebe; atribuir a si não avisa.
  insert into cadastro.tarefa_cuidado (id, paciente_id) values (tarefa, caso);
  insert into cadastro.tarefa_atribuicao
    (id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id) values
    (gen_random_uuid(), tarefa, caso, 1, prof, cm, auditoria),
    (gen_random_uuid(), tarefa, caso, 2, cm, cm, auditoria);
  if pg_temp.fila(prof) <> array['tarefa_atribuida'] or 'tarefa_atribuida' = any (pg_temp.fila(cm)) then
    raise exception 'ATRIBUICAO_DESTINO'; end if;
  -- Tarefa do caso A atribuída à Administradora: ela não é CM de A, não entra na fila.
  insert into cadastro.tarefa_atribuicao
    (id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id)
    values (gen_random_uuid(), tarefa, caso, 3, admin, cm, auditoria);
  if pg_temp.fila(admin) <> array['familia_relatou'] then raise exception 'ADMIN_RECEBEU_TAREFA'; end if;
  -- Tarefa do caso B, de que ela é CM: entra.
  insert into cadastro.tarefa_cuidado (id, paciente_id) values (tarefa_b, caso_b);
  insert into cadastro.tarefa_atribuicao
    (id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id)
    values (gen_random_uuid(), tarefa_b, caso_b, 1, admin, cm, auditoria);
  if pg_temp.fila(admin) <> array['familia_relatou', 'tarefa_atribuida'] then
    raise exception 'ADMIN_CM_SEM_TAREFA: %', pg_temp.fila(admin); end if;

  -- Turno não encerrado: duração e tolerância gravadas no turno na abertura. Aberto há 10 h com
  -- 12 h + 30 min previstas ainda não avisa.
  insert into cadastro.turno (id, paciente_id, profissional_usuario_id, aberto_em, situacao, parametros)
    values (gen_random_uuid(), caso, prof, now() - interval '10 hours', 'aberto',
      '{"duracao_padrao_minutos": 720, "tolerancia_atraso_minutos": 30, "tratamento_nao_encerrado": "sinalizar_pendencia"}');
  update identidade.configuracao_sistema set valor = '7' where chave = 'ffcm.atencao.dias_sem_registro';
  perform operacao.avisos_aparelho_varrer();
  if 'turno_aberto' = any (pg_temp.fila(prof)) then raise exception 'TURNO_DENTRO_DO_PREVISTO_AVISOU'; end if;
  -- Primeira varredura só registra o estado de atenção; ninguém é avisado.
  if not exists (select 1 from operacao.aviso_aparelho_atencao where paciente_id = caso and not em_atencao)
    or exists (select 1 from operacao.aviso_aparelho_fila where tipo = 'caso_atencao')
  then raise exception 'ATENCAO_BASE: %', (select jsonb_agg(a) from operacao.aviso_aparelho_atencao a); end if;
  -- Com 8 h + 30 min previstas, o mesmo turno passou do prazo.
  update cadastro.turno set parametros = jsonb_set(parametros, '{duracao_padrao_minutos}', '480')
    where profissional_usuario_id = prof and situacao = 'aberto';

  -- Relato com retorno pedido e sem resposta: o caso passa a pedir atenção.
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id) values
    (relato_atencao, caso, 'relato_familiar', familia);
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, retorno_solicitado, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), relato_atencao, 1, 'publicado', 'equipe', true, envelope, familia);
  perform operacao.avisos_aparelho_varrer();
  if 'turno_aberto' <> all (pg_temp.fila(prof)) then raise exception 'TURNO_NAO_AVISOU'; end if;
  if (select count(*) from operacao.aviso_aparelho_fila where tipo = 'caso_atencao') <> 1
    or not exists (select 1 from operacao.aviso_aparelho_fila where tipo = 'caso_atencao' and usuario_id = cm)
  then raise exception 'ATENCAO_DESTINO'; end if;
  -- Varrer de novo não repete: o estado já é "em atenção".
  perform operacao.avisos_aparelho_varrer();
  if (select count(*) from operacao.aviso_aparelho_fila where tipo in ('caso_atencao', 'turno_aberto')) <> 2 then
    raise exception 'VARREDURA_REPETIU'; end if;

  -- Regra da Central continua com alcance: CM sem vínculo com B não vê B; o núcleo vê os dois.
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  if exists (select 1 from jsonb_array_elements(operacao.motivos_atencao(array[caso, caso_b])) m
      where m->>'paciente_id' = caso_b::text)
    or not exists (select 1 from jsonb_array_elements(operacao.motivos_atencao(array[caso, caso_b])) m
      where m->>'paciente_id' = caso::text)
  then raise exception 'ALCANCE_DA_CENTRAL_MUDOU'; end if;

  -- Resumo diário: só a Administradora, um por dia.
  perform operacao.avisos_aparelho_resumo_diario();
  perform operacao.avisos_aparelho_resumo_diario();
  if pg_temp.fila(admin) <> array['familia_relatou', 'resumo_atencao', 'tarefa_atribuida'] or 'resumo_atencao' = any (pg_temp.fila(cm)) then
    raise exception 'RESUMO_DESTINO'; end if;
  -- Desligar e religar recomeça do estado atual: sem novo aviso à CM nem resumo do acumulado.
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.avisos_aparelho.ativo';
  perform operacao.avisos_aparelho_varrer();
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.avisos_aparelho.ativo';
  perform operacao.avisos_aparelho_varrer();
  if (select count(*) from operacao.aviso_aparelho_fila where tipo = 'caso_atencao') <> 1
    or exists (select 1 from operacao.aviso_aparelho_atencao where mudou_em <> '-infinity')
  then raise exception 'RELIGAR_DISPAROU'; end if;

  -- Fila sem dado sensível: só tipo, rota do app e chave técnica.
  if exists (select 1 from operacao.aviso_aparelho_fila where rota !~ '^#(home|paciente/[0-9a-f-]{36}/[a-z-]+(/[0-9a-f-]{36})?)$') then
    raise exception 'ROTA_FORA_DO_FORMATO'; end if;

  -- Vínculo revogado antes do envio: o aviso da outra Família não é entregue.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope where usuario_id = outra_familia and paciente_id = caso and revogada_em is null;
  r := pg_temp.reservar();
  if exists (select 1 from jsonb_array_elements(r) i where i->>'endpoint' = e_outra) then
    raise exception 'VINCULO_REVOGADO_RECEBEU'; end if;
  for item in select * from jsonb_array_elements(r) loop
    if (select array_agg(k order by k) from jsonb_object_keys(item) k)
      <> array['endpoint', 'inscricao_id', 'p256dh', 'rota', 'segredo', 'tipo'] then
      raise exception 'RESERVA_CAMPOS: %', item; end if;
  end loop;
  if (select array_agg(i->>'tipo' order by i->>'tipo') from jsonb_array_elements(r) i where i->>'endpoint' = e_familia)
      is distinct from array['compromisso_confirmado', 'compromisso_remarcado', 'equipe_respondeu', 'relatorio_mes']
    or (select array_agg(i->>'tipo' order by i->>'tipo') from jsonb_array_elements(r) i where i->>'endpoint' = e_cm)
      is distinct from array['caso_atencao', 'familia_relatou', 'familia_relatou']
    or (select array_agg(i->>'tipo' order by i->>'tipo') from jsonb_array_elements(r) i where i->>'endpoint' = e_prof)
      is distinct from array['tarefa_atribuida', 'turno_aberto']
    or (select array_agg(i->>'tipo' order by i->>'tipo') from jsonb_array_elements(r) i where i->>'endpoint' = e_admin)
      is distinct from array['familia_relatou', 'resumo_atencao', 'tarefa_atribuida']
  then raise exception 'RESERVA_DESTINO: %', r; end if;
  -- Reservado sai da fila: a segunda reserva vem vazia.
  if pg_temp.reservar() <> '[]'::jsonb then raise exception 'RESERVA_REPETIU'; end if;
  -- Sessão vencida de quem se inscreveu: o aviso não é entregue naquele aparelho.
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id) values
    (gen_random_uuid(), caso, 'relato_familiar', familia) returning id into relato;
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), relato, 1, 'publicado', 'equipe', envelope, familia);
  update auth.sessions set not_after = clock_timestamp() - interval '1 minute' where id = sid_cm;
  r := pg_temp.reservar();
  update auth.sessions set not_after = null where id = sid_cm;
  if r <> '[]'::jsonb or pg_temp.fila(cm) <> '{}' then raise exception 'SESSAO_VENCIDA_RECEBEU: %', r; end if;
  -- Sessão encerrada no app (Sair, revogação), com o Auth ainda vivo: também não recebe.
  if not exists (select 1 from identidade.sessao where session_id = sid_cm) then
    raise exception 'FIXTURE_SEM_SESSAO_APP'; end if;
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id) values
    (gen_random_uuid(), caso, 'relato_familiar', familia) returning id into relato;
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), relato, 1, 'publicado', 'equipe', envelope, familia);
  update identidade.sessao set encerrada_em = clock_timestamp() where session_id = sid_cm;
  r := pg_temp.reservar();
  update identidade.sessao set encerrada_em = null where session_id = sid_cm;
  if r <> '[]'::jsonb then raise exception 'SESSAO_ENCERRADA_RECEBEU: %', r; end if;
  -- O executor não lê a fila nem as inscrições por fora das funções.
  begin
    set local role ffcmapp_avisos_aparelho_executor;
    perform 1 from identidade.inscricao_aparelho;
    raise exception 'EXECUTOR_LEU_INSCRICAO';
  exception when insufficient_privilege then reset role;
  end;

  -- Serviço respondeu 410: a inscrição sai; a de outra pessoa fica.
  vencidas := array(select id from identidade.inscricao_aparelho where endpoint = e_cm);
  set local role ffcmapp_avisos_aparelho_executor;
  perform operacao.avisos_aparelho_vencidas(vencidas);
  reset role;
  if exists (select 1 from identidade.inscricao_aparelho where endpoint = e_cm)
    or not exists (select 1 from identidade.inscricao_aparelho where endpoint = e_familia)
  then raise exception 'VENCIDA_NAO_SAIU'; end if;

  -- Sem aparelho inscrito, nada entra na fila.
  versao_tarefa := versao_tarefa + 1;
  insert into cadastro.tarefa_atribuicao
    (id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id)
    values (gen_random_uuid(), tarefa, caso, versao_tarefa, cm, prof, auditoria);
  if pg_temp.fila(cm) <> '{}' then raise exception 'SEM_APARELHO_ENFILEIROU'; end if;

  -- Aparelho entregue a outra conta: a anterior deixa de receber nele.
  r := pg_temp.aparelho(cm, sid_cm, 'inscrever', pg_temp.inscricao(e_familia));
  if r->>'inscrito' is distinct from 'true'
    or (select usuario_id from identidade.inscricao_aparelho where endpoint = e_familia) is distinct from cm
  then raise exception 'TRANSFERENCIA_FALHOU: % % cm %', r,
    (select jsonb_agg(i) from identidade.inscricao_aparelho i where endpoint = e_familia), cm; end if;

  -- Desligar o próprio aparelho.
  r := pg_temp.aparelho(cm, sid_cm, 'remover', jsonb_build_object('endpoint', e_familia));
  if r is distinct from '{"ativo":true,"inscrito":false}'
    or exists (select 1 from identidade.inscricao_aparelho where endpoint = e_familia)
  then raise exception 'REMOVER_FALHOU'; end if;

  -- Sessão vencida: a varredura tira a inscrição feita por ela.
  update auth.sessions set not_after = clock_timestamp() - interval '1 minute' where id = sid_admin;
  perform operacao.avisos_aparelho_varrer();
  update auth.sessions set not_after = null where id = sid_admin;
  if exists (select 1 from identidade.inscricao_aparelho where usuario_id = admin)
    or not exists (select 1 from identidade.inscricao_aparelho where usuario_id = prof)
  then raise exception 'SESSAO_ENCERRADA_MANTEVE_INSCRICAO'; end if;

  -- Conta desativada perde os aparelhos e o que estiver na fila.
  versao_tarefa := versao_tarefa + 1;
  insert into cadastro.tarefa_atribuicao
    (id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id)
    values (gen_random_uuid(), tarefa, caso, versao_tarefa, prof, cm, auditoria);
  update public.usuario set ativo = false where id = prof;
  if exists (select 1 from identidade.inscricao_aparelho where usuario_id = prof)
    or exists (select 1 from operacao.aviso_aparelho_fila where usuario_id = prof)
  then raise exception 'CONTA_DESATIVADA_MANTEVE'; end if;

  -- Interruptor desligado de novo: nada entra.
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.avisos_aparelho.ativo';
  insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id) values (gen_random_uuid(), caso, 'relato_familiar', familia);
  insert into cadastro.diario_registro_versao
    (id, diario_registro_id, versao, estado, audiencia, conteudo_cifrado, criado_por_usuario_id)
    select gen_random_uuid(), d.id, 1, 'publicado', 'equipe', envelope, familia from cadastro.diario_registro d
    where d.tipo = 'relato_familiar' and not exists (select 1 from cadastro.diario_registro_versao v where v.diario_registro_id = d.id);
  if exists (select 1 from operacao.aviso_aparelho_fila where enviado_em is null) then
    raise exception 'DESLIGADO_ENFILEIROU'; end if;

  -- Auditoria registra inscrever e remover sem endpoint nem chave.
  if not exists (select 1 from auditoria.evento where acao = 'api.avisos_aparelho' and resultado = 'permitido')
    or not exists (select 1 from auditoria.evento where acao = 'api.avisos_aparelho' and resultado = 'negado')
  then raise exception 'AUDITORIA_AUSENTE'; end if;
end $$;
rollback;
\echo 'avisos_aparelho_local: ok'
