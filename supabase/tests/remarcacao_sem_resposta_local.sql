-- Pedido de remarcação que expira sem resposta da equipe (decisão de 07/12/2026). Contas,
-- sessões, aparelhos e envelopes fictícios; varredura, trigger, RPCs, policies e grants reais.
-- Prova: só o pedido aberto cujo compromisso começou expira; só quem pediu, com perfil Família e
-- vínculo vigente, recebe o aviso no aparelho e no sino; a fila não leva conteúdo; a fila de
-- quem gere o caso mostra os expirados de 7 dias e mais ninguém os vê.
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
\ir ../migrations/20261215300000_avisos_aparelho.sql
\ir ../migrations/20261215450000_remarcacao_sem_resposta.sql

begin;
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

create function pg_temp.inscrever(ator uuid, sid uuid, metodo text, endpoint text) returns void
language plpgsql as $$
declare r jsonb;
begin
  perform public.acessos_claims_fixture(ator, sid, metodo);
  set local role authenticated;
  r := api.avisos_aparelho(sid, gen_random_uuid(), 'inscrever', jsonb_build_object('endpoint', endpoint,
    'p256dh', 'B' || repeat('A', 86), 'segredo', repeat('Q', 22)));
  reset role;
  if r->>'inscrito' is distinct from 'true' then raise exception 'INSCRICAO: %', r; end if;
end $$;

create function pg_temp.sino(ator uuid, sid uuid, metodo text, caso uuid, tipo text default null,
  origem uuid default null, versao integer default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform public.acessos_claims_fixture(ator, sid, metodo);
  set local role authenticated;
  r := api.avisos_familia(sid, gen_random_uuid(), caso, tipo, origem, versao);
  reset role;
  return r;
end $$;

-- Fila de quem gere o caso, chamada pelo dono como a RPC da agenda a chama.
create function pg_temp.fila_cm(ator uuid, perfil text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  set local role ffcmapp_compromissos_caso_owner;
  r := operacao.remarcacoes_listar(ator, perfil, '{"acao":"remarcacoes"}');
  reset role;
  return r;
end $$;

create function pg_temp.decidir(ator uuid, pedido uuid) returns jsonb language plpgsql as $$
declare r jsonb; entrada jsonb := jsonb_build_object('acao', 'decidir', 'pedido_id', pedido,
  'decisao', 'recusar', 'motivo', public.acessos_envelope_fixture());
begin
  set local role ffcmapp_compromissos_caso_owner;
  r := operacao.remarcacao_decidir(ator, 'profissional', entrada);
  reset role;
  return r;
end $$;

create function pg_temp.fila(usuario uuid) returns text[] language sql as $$
  select coalesce(array_agg(f.tipo || '@' || f.chave || '@' || f.rota order by f.chave), '{}')
  from operacao.aviso_aparelho_fila f where f.usuario_id = usuario and f.enviado_em is null
$$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  envelope jsonb := public.acessos_envelope_fixture();
  cm uuid; outro_cm uuid; prof uuid; familia uuid; outra_familia uuid;
  sid_cm uuid; sid_outro_cm uuid; sid_prof uuid; sid_familia uuid; sid_outra uuid;
  c_passado uuid := gen_random_uuid(); c_futuro uuid := gen_random_uuid(); c_mudado uuid := gen_random_uuid();
  c_revogado uuid := gen_random_uuid(); c_antigo uuid := gen_random_uuid(); c_desligado uuid := gen_random_uuid();
  c_extra uuid := gen_random_uuid(); p_extra uuid := gen_random_uuid();
  p_passado uuid := gen_random_uuid(); p_futuro uuid := gen_random_uuid(); p_mudado uuid := gen_random_uuid();
  p_revogado uuid := gen_random_uuid(); p_antigo uuid := gen_random_uuid(); p_desligado uuid := gen_random_uuid();
  auditoria uuid; r jsonb; expirados text[]; tabela text;
begin
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict outro_cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  select usuario_id into strict outra_familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'google_workspace';

  -- ACL: varredura e origem do sino fora do alcance dos papéis da aplicação.
  if has_function_privilege('authenticated', 'operacao.remarcacoes_expirar()', 'execute')
    or has_function_privilege('anon', 'operacao.remarcacoes_expirar()', 'execute')
    or has_function_privilege('service_role', 'operacao.remarcacoes_expirar()', 'execute')
    or has_function_privilege('ffcmapp_avisos_aparelho_executor', 'operacao.remarcacoes_expirar()', 'execute')
    or has_function_privilege('authenticated', 'operacao.remarcacoes_sem_resposta_familia(uuid)', 'execute')
    or has_function_privilege('authenticated', 'operacao.avisos_aparelho_remarcacao()', 'execute')
    or has_table_privilege('authenticated', 'cadastro.pedido_remarcacao', 'select,insert,update,delete')
    or has_schema_privilege('ffcmapp_compromissos_caso_owner', 'operacao', 'CREATE')
    or has_schema_privilege('ffcmapp_avisos_aparelho_owner', 'operacao', 'CREATE')
    or has_schema_privilege('ffcmapp_portal_familia_owner', 'api', 'CREATE')
    or exists (select 1 from pg_auth_members m join pg_roles r on r.oid = m.roleid
      where r.rolname in ('ffcmapp_compromissos_caso_owner', 'ffcmapp_avisos_aparelho_owner',
        'ffcmapp_portal_familia_owner') and m.member = current_user::regrole)
  then raise exception 'REMARCACAO_SEM_RESPOSTA_GRANTS'; end if;

  update identidade.configuracao_sistema set valor = 'true'
    where chave in ('ffcm.avisos_aparelho.ativo', 'ffcm.portal_familia.ativo', 'ffcm.agenda_caso.ativo');
  -- Vínculos vigentes: CM, profissional e as duas famílias no caso A; outro CM só no caso B.
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), x.caso, x.u, admin, envelope
    from (values (caso, cm), (caso, prof), (caso, familia), (caso, outra_familia), (caso_b, outro_cm)) x(caso, u)
    where not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = x.caso and a.usuario_id = x.u
      and a.revogada_em is null);
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope
    where paciente_id = caso and usuario_id = outro_cm and revogada_em is null;
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'fixture.remarcacao', 'paciente', caso, 'permitido', gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso (id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    select gen_random_uuid(), caso, coalesce(max(h.versao), 0) + 1, 'ativo', cm, auditoria, admin
    from cadastro.acompanhamento_caso h where h.paciente_id = caso;
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'fixture.remarcacao', 'paciente', caso_b, 'permitido', gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso (id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    select gen_random_uuid(), caso_b, coalesce(max(h.versao), 0) + 1, 'ativo', outro_cm, auditoria, admin
    from cadastro.acompanhamento_caso h where h.paciente_id = caso_b;

  sid_cm := pg_temp.entrar(cm, 'password');
  sid_outro_cm := pg_temp.entrar(outro_cm, 'oauth');
  sid_prof := pg_temp.entrar(prof, 'password');
  sid_familia := pg_temp.entrar(familia, 'password');
  sid_outra := pg_temp.entrar(outra_familia, 'oauth');
  perform pg_temp.inscrever(familia, sid_familia, 'password', 'https://fcm.googleapis.com/fcm/send/familia-1:abc');
  perform pg_temp.inscrever(outra_familia, sid_outra, 'oauth', 'https://fcm.googleapis.com/fcm/send/outra-1');
  perform pg_temp.inscrever(cm, sid_cm, 'password', 'https://updates.push.services.mozilla.com/wpush/v2/cm-1');
  perform pg_temp.inscrever(prof, sid_prof, 'password', 'https://web.push.apple.com/QProf1');
  perform pg_temp.inscrever(admin, sid_admin, 'oauth', 'https://wns2-par02p.notify.windows.com/w/?token=admin1');

  -- Compromissos visíveis à família: começou há uma hora, daqui a três dias, já começado e
  -- alterado pela equipe (pedido `expirado`), e um antigo que expirou há 8 dias.
  insert into cadastro.compromisso_caso (id, paciente_id, criado_por_usuario_id)
    select c, caso, cm from unnest(array[c_passado, c_futuro, c_mudado, c_revogado, c_antigo, c_desligado]) c;
  insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo, profissional_usuario_id,
    inicio, fim, modalidade, audiencia, situacao, autor_usuario_id)
    select gen_random_uuid(), x.c, caso, 1, 'consulta', prof, now() + x.d, now() + x.d + interval '1 hour',
      'online', 'equipe_e_familia', 'previsto', cm
    from (values (c_passado, interval '-1 hour'), (c_futuro, interval '3 days'), (c_mudado, interval '-2 hours'),
      (c_revogado, interval '-30 minutes'), (c_antigo, interval '-9 days'), (c_desligado, interval '-10 minutes')) x(c, d);
  insert into cadastro.pedido_remarcacao (id, compromisso_id, paciente_id, versao_compromisso, solicitante_usuario_id,
    motivo_cifrado, estado, decidido_em) values
    (p_passado, c_passado, caso, 1, familia, envelope, 'aberto', null),
    (p_futuro, c_futuro, caso, 1, familia, envelope, 'aberto', null),
    (p_mudado, c_mudado, caso, 1, familia, envelope, 'expirado', now() - interval '3 hours'),
    (p_revogado, c_revogado, caso, 1, outra_familia, envelope, 'aberto', null),
    (p_antigo, c_antigo, caso, 1, familia, envelope, 'sem_resposta', now() - interval '8 days');
  delete from operacao.aviso_aparelho_fila;

  -- A pessoa que pediu p_revogado perde o vínculo antes da varredura: o pedido expira, sem aviso.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope
    where paciente_id = caso and usuario_id = outra_familia and revogada_em is null;

  if operacao.remarcacoes_expirar() <> 2 then raise exception 'VARREDURA_CONTAGEM'; end if;
  select array_agg(id::text || ':' || estado order by id) into expirados from cadastro.pedido_remarcacao
    where id in (p_passado, p_futuro, p_mudado, p_revogado, p_antigo);
  if expirados is distinct from (select array_agg(x order by x) from unnest(array[
      p_passado || ':sem_resposta', p_futuro || ':aberto', p_mudado || ':expirado',
      p_revogado || ':sem_resposta', p_antigo || ':sem_resposta']) x)
    or exists (select 1 from cadastro.pedido_remarcacao where id = p_passado
      and (decidido_por_usuario_id is not null or decidido_em is null or motivo_decisao_cifrado is not null
        or versao_resultante is not null))
  then raise exception 'VARREDURA_ESTADOS: %', expirados; end if;

  -- Só quem pediu, com vínculo vigente, recebe; rota da agenda da família, chave do pedido.
  if pg_temp.fila(familia) is distinct from array['remarcacao_expirada@' || p_passado || '@#paciente/' || caso
      || '/agenda-familiar/' || c_passado]
    or pg_temp.fila(outra_familia) <> '{}' or pg_temp.fila(cm) <> '{}' or pg_temp.fila(prof) <> '{}'
    or pg_temp.fila(admin) <> '{}' or pg_temp.fila(outro_cm) <> '{}'
  then raise exception 'AVISO_DESTINO: % / %', pg_temp.fila(familia), pg_temp.fila(outra_familia); end if;
  -- Varredura repetida não expira nem avisa de novo.
  if operacao.remarcacoes_expirar() <> 0 or (select count(*) from operacao.aviso_aparelho_fila) <> 1 then
    raise exception 'VARREDURA_REPETIDA'; end if;
  -- O envio refaz a elegibilidade e entrega só tipo e rota.
  set local role ffcmapp_avisos_aparelho_executor;
  r := operacao.avisos_aparelho_reservar(200);
  reset role;
  if jsonb_array_length(r) <> 1 or r#>>'{0,tipo}' <> 'remarcacao_expirada'
    or (r->0) - array['inscricao_id', 'endpoint', 'p256dh', 'segredo', 'tipo', 'rota'] <> '{}'::jsonb
  then raise exception 'RESERVA: %', r; end if;

  -- Desligado: expira, mas não enfileira.
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.avisos_aparelho.ativo';
  insert into cadastro.pedido_remarcacao (id, compromisso_id, paciente_id, versao_compromisso, solicitante_usuario_id,
    motivo_cifrado) values (p_desligado, c_desligado, caso, 1, familia, envelope);
  if operacao.remarcacoes_expirar() <> 1
    or exists (select 1 from operacao.aviso_aparelho_fila where chave = p_desligado::text) then
    raise exception 'DESLIGADO_ENFILEIROU'; end if;
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.avisos_aparelho.ativo';

  -- Sino: a solicitante vê os seus (30 dias) e marca lido; a outra família do caso e a família
  -- sem vínculo não; a equipe não usa o sino da família.
  r := pg_temp.sino(familia, sid_familia, 'password', caso);
  if not (r->'itens' @> jsonb_build_array(jsonb_build_object('tipo', 'remarcacao_expirada',
      'origem_id', p_passado, 'versao', 1, 'lido', false)))
    or not (r->'itens' @> jsonb_build_array(jsonb_build_object('tipo', 'remarcacao_expirada', 'origem_id', p_antigo)))
    or r->'itens' @> jsonb_build_array(jsonb_build_object('origem_id', p_mudado))
    or r->'itens' @> jsonb_build_array(jsonb_build_object('origem_id', p_revogado))
  then raise exception 'SINO_SOLICITANTE: %', r; end if;
  r := pg_temp.sino(familia, sid_familia, 'password', caso, 'remarcacao_expirada', p_passado, 1);
  if not (r->'itens' @> jsonb_build_array(jsonb_build_object('tipo', 'remarcacao_expirada',
      'origem_id', p_passado, 'lido', true))) then raise exception 'SINO_MARCAR: %', r; end if;
  if pg_temp.sino(familia, sid_familia, 'password', caso, 'remarcacao_expirada', p_revogado, 1)#>>'{erro,codigo}'
      is distinct from 'sem_permissao' then raise exception 'SINO_MARCOU_PEDIDO_ALHEIO'; end if;
  -- Outra família volta a ter vínculo: continua sem ver o pedido da solicitante.
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso, outra_familia, admin, envelope);
  r := pg_temp.sino(outra_familia, sid_outra, 'oauth', caso);
  if r->'itens' @> jsonb_build_array(jsonb_build_object('origem_id', p_passado)) then
    raise exception 'SINO_OUTRA_FAMILIA: %', r; end if;
  if pg_temp.sino(familia, sid_familia, 'password', caso_b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.sino(cm, sid_cm, 'password', caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'SINO_FORA_DO_CASO'; end if;
  -- Vínculo revogado: o sino some para a própria solicitante.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope
    where paciente_id = caso and usuario_id = familia and revogada_em is null;
  if pg_temp.sino(familia, sid_familia, 'password', caso)#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'SINO_REVOGADO'; end if;
  insert into cadastro.acesso_paciente (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso, familia, admin, envelope);

  -- Outra família do caso COM vínculo vigente: pedido da solicitante expira e só ela recebe.
  insert into cadastro.compromisso_caso (id, paciente_id, criado_por_usuario_id) values (c_extra, caso, cm);
  insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo, profissional_usuario_id,
    inicio, fim, modalidade, audiencia, situacao, autor_usuario_id)
    values (gen_random_uuid(), c_extra, caso, 1, 'sessao', prof, now() - interval '5 minutes', now() + interval '1 hour',
      'online', 'equipe_e_familia', 'previsto', cm);
  insert into cadastro.pedido_remarcacao (id, compromisso_id, paciente_id, versao_compromisso, solicitante_usuario_id,
    motivo_cifrado) values (p_extra, c_extra, caso, 1, familia, envelope);
  delete from operacao.aviso_aparelho_fila;
  if not exists (select 1 from cadastro.acesso_paciente where paciente_id = caso and usuario_id = outra_familia
      and revogada_em is null)
    or operacao.remarcacoes_expirar() <> 1
    or pg_temp.fila(outra_familia) <> '{}'
    or pg_temp.fila(familia) is distinct from array['remarcacao_expirada@' || p_extra || '@#paciente/' || caso
      || '/agenda-familiar/' || c_extra]
  then raise exception 'SO_QUEM_PEDIU: %', pg_temp.fila(outra_familia); end if;

  -- O CM não decide pedido já expirado (a decisão relê o pedido sob a mesma trava).
  if pg_temp.decidir(cm, p_passado) is distinct from '{"erro":{"codigo":"conflito"}}'::jsonb then
    raise exception 'DECIDIU_SEM_RESPOSTA: %', pg_temp.decidir(cm, p_passado); end if;

  -- Agenda desligada: o sino da família não traz a origem.
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.agenda_caso.ativo';
  r := pg_temp.sino(familia, sid_familia, 'password', caso);
  if r->'itens' @> '[{"tipo":"remarcacao_expirada"}]'::jsonb then raise exception 'SINO_AGENDA_DESLIGADA: %', r; end if;
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.agenda_caso.ativo';

  -- Fila de quem gere o caso: CM titular e Administradora veem os expirados de 7 dias (não o
  -- de 8 dias), e o aberto continua em `itens`; profissional sem gestão e CM de outro caso não.
  r := pg_temp.fila_cm(cm, 'profissional');
  if (select array_agg(x->>'id' order by x->>'id') from jsonb_array_elements(r->'expirados') x)
      is distinct from (select array_agg(x::text order by x::text) from unnest(array[p_passado, p_revogado, p_desligado, p_extra]) x)
    or (select array_agg(x->>'id') from jsonb_array_elements(r->'itens') x) is distinct from array[p_futuro::text]
    or exists (select 1 from jsonb_array_elements(r->'expirados') x
      where x - array['id', 'compromisso_id', 'paciente_id', 'inicio', 'tipo', 'criado_em', 'expirado_em'] <> '{}'::jsonb)
    or jsonb_array_length(r->'pacientes') <> 1
  then raise exception 'FILA_CM: %', r; end if;
  if jsonb_array_length(pg_temp.fila_cm(admin, 'administrador')->'expirados') <> 4
    or pg_temp.fila_cm(prof, 'profissional')->'expirados' <> '[]'::jsonb
    or pg_temp.fila_cm(outro_cm, 'profissional')->'expirados' <> '[]'::jsonb
    or pg_temp.fila_cm(familia, 'familia')->'expirados' <> '[]'::jsonb
  then raise exception 'FILA_CM_ALCANCE'; end if;

  -- O estado é final: a equipe não decide depois, e ninguém reabre.
  begin
    update cadastro.pedido_remarcacao set estado = 'aberto', decidido_em = null where id = p_passado;
    raise exception 'REABRIU';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into cadastro.pedido_remarcacao (id, compromisso_id, paciente_id, versao_compromisso, solicitante_usuario_id,
      motivo_cifrado, estado, decidido_em, decidido_por_usuario_id)
      values (gen_random_uuid(), c_futuro, caso, 1, familia, envelope, 'sem_resposta', now(), cm);
    raise exception 'SEM_RESPOSTA_COM_DECISOR';
  exception when check_violation then null;
  end;
end $$;
rollback;
