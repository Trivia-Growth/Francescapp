\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126200000_financeiro_concessao.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261205300000_agenda_operacao.sql
\ir ../migrations/20261208700000_registro_modelos.sql
\ir ../migrations/20261208700001_agenda_passagem_pendente.sql

begin;
create function pg_temp.consultar_agenda(sid uuid, caso uuid default null,
  inicio text default '2020-12-01T00:00:00Z', fim text default '2020-12-08T00:00:00Z',
  assinar boolean default true, profissional uuid default null)
returns jsonb language plpgsql as $$
declare
  resposta jsonb;
  pedido uuid := gen_random_uuid();
  transporte jsonb;
begin
  if assinar then
    transporte := public.acessos_assinar_fixture(jsonb_strip_nulls(jsonb_build_object(
      'inicio', inicio, 'fim', fim, 'paciente_id', caso, 'profissional_id', profissional, 'request_id', pedido
    )), 'api.agenda_periodo');
  end if;
  set local role authenticated;
  resposta := api.agenda_periodo(sid, pedido, transporte);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  p31 constant uuid := '44000000-0000-4000-8000-000000000001';
  p32 constant uuid := '44000000-0000-4000-8000-000000000002';
  escala uuid := gen_random_uuid();
  turno_aberto uuid := gen_random_uuid();
  turno_anterior uuid := gen_random_uuid();
  diario uuid := gen_random_uuid();
  versao_diario uuid := gen_random_uuid();
  profissional uuid;
  substituto uuid;
  familiar uuid;
  financeiro uuid;
  sid_fin uuid;
  sid_cm uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid();
  sid_fam uuid := gen_random_uuid();
  envelope jsonb := public.acessos_envelope_fixture();
  resultado jsonb;
  futuro timestamptz := clock_timestamp() + interval '1 day';
begin
  if has_function_privilege('anon','api.agenda_periodo(uuid,uuid,jsonb)','execute')
    or has_function_privilege('service_role','api.agenda_periodo(uuid,uuid,jsonb)','execute')
    or has_function_privilege('authenticated','operacao.agenda_periodo(uuid,uuid,jsonb)','execute')
    or has_column_privilege('authenticated','cadastro.turno','situacao','select')
    or has_column_privilege('authenticated','cadastro.diario_turno_destinatario','turno_destinatario_id','select')
    or has_column_privilege('ffcmapp_agenda_operacao_owner','cadastro.diario_turno_destinatario','turno_origem_id','select')
    or has_column_privilege('ffcmapp_agenda_operacao_owner','cadastro.turno','parametros','select')
    or has_column_privilege('ffcmapp_agenda_operacao_owner','cadastro.turno_escala_versao','motivo_cifrado','select')
    or has_column_privilege('ffcmapp_agenda_operacao_owner','cadastro.diario_registro_versao','conteudo_cifrado','select')
  then raise exception 'AGENDA_GRANTS_AMPLIOS'; end if;

  select usuario_id into strict profissional from acessos_contas_fixture where funcao='profissional' and metodo='interno';
  select usuario_id into strict substituto from acessos_contas_fixture where funcao='case_manager' and metodo='interno';
  select usuario_id into strict familiar from acessos_contas_fixture where funcao='familia' and metodo='interno';
  select usuario_id, sid into strict financeiro, sid_fin
    from acessos_contas_fixture where funcao='profissional' and metodo='google_workspace';
  update identidade.sessao set encerrada_em=null where session_id=sid_fin;
  update identidade.concessao_equipe set habilitado_financeiro=true,
    habilitacao_financeira_versao=1, habilitacao_financeira_por_usuario_id=admin,
    habilitacao_financeira_em=clock_timestamp() where usuario_id=financeiro;
  if not found then raise exception 'AGENDA_FIXTURE_FINANCEIRO'; end if;
  insert into auth.sessions values
    (sid_prof,profissional,null), (sid_cm,substituto,null), (sid_fam,familiar,null);
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),p31,profissional,admin,envelope),
           (gen_random_uuid(),p31,familiar,admin,envelope),
           (gen_random_uuid(),p31,substituto,admin,envelope),
           (gen_random_uuid(),p31,financeiro,admin,envelope);
  insert into cadastro.turno_escala_versao
    (escala_id,versao,anterior,paciente_id,profissional_previsto_usuario_id,profissional_assumiu_usuario_id,
      inicio_previsto,fim_previsto,tipo,motivo_cifrado,autor_usuario_id)
    values
    (escala,1,null,p31,profissional,null,'2020-12-01 07:00Z','2020-12-01 09:00Z','previsto',null,admin),
    (escala,2,1,p31,profissional,substituto,'2020-12-01 08:00Z','2020-12-01 10:00Z','substituicao',envelope,admin);
  insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros)
    values (turno_aberto,p31,profissional,'2020-12-02 22:00-03',null,'aberto','{}'),
           (turno_anterior,p31,substituto,'2020-11-30 17:00Z','2020-11-30 22:00Z','encerrado','{}'),
           (gen_random_uuid(),p32,financeiro,'2020-12-03 08:00Z','2020-12-03 09:00Z','encerrado','{}');

  insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id)
    values (diario,p31,'evolucao_profissional',substituto);
  insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,estado,audiencia,
    conteudo_cifrado,criado_por_usuario_id,aconteceu_em,area)
    values (versao_diario,diario,1,'publicado','equipe',envelope,substituto,'2020-11-30','Área fictícia');
  insert into cadastro.diario_turno_passagem(turno_id,versao_passagem,paciente_id,diario_registro_id,
    registro_id,autor_usuario_id,chave_idempotencia,digest_idempotencia)
    values (turno_anterior,1,p31,diario,versao_diario,substituto,gen_random_uuid(),repeat('a',43));
  insert into cadastro.diario_turno_destinatario(turno_destinatario_id,turno_origem_id,
    versao_passagem_origem,paciente_id,usuario_id)
    values (turno_aberto,turno_anterior,1,p31,profissional);
  if not exists (select 1 from identidade.configuracao_sistema
    where chave = 'ffcm.registro.modelos' and tipo = 'lista' and exposicao = 'servidor')
    then raise exception 'J10_MODELOS_AUSENTES'; end if;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resultado := pg_temp.consultar_agenda(sid_admin);
  if jsonb_array_length(resultado->'itens') is distinct from 3
    or resultado#>>'{itens,1,passagem_pendente}' is not null
    or resultado#>>'{itens,0,profissional_id}' is distinct from substituto::text
    or resultado#>>'{itens,0,tipo}' is distinct from 'previsto'
    or resultado#>>'{itens,1,tipo}' is distinct from 'aberto'
    or (resultado#>>'{itens,1,observado_em}')::timestamptz is distinct from statement_timestamp()
    or resultado#>>'{itens,2,observado_em}' is not null
    or resultado#>>'{itens,2,tipo}' is distinct from 'encerrado'
  then raise exception 'AGENDA_ADMIN: %',resultado; end if;
  if jsonb_array_length(pg_temp.consultar_agenda(sid_admin,profissional=>substituto)->'itens') is distinct from 1
    or jsonb_array_length(pg_temp.consultar_agenda(sid_admin,p32)->'itens') is distinct from 1
    or jsonb_array_length(pg_temp.consultar_agenda(sid_admin,null,'2020-11-20','2020-11-21')->'itens') is distinct from 0
    or pg_temp.consultar_agenda(sid_admin,null,'2020-12-01','2020-12-12')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.consultar_agenda(sid_admin,assinar=>false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_FILTROS_VAZIO_ATESTADO'; end if;

  resultado := pg_temp.consultar_agenda(sid_admin,null,'2020-12-03T03:00:00Z','2020-12-04T03:00:00Z',profissional=>profissional);
  if jsonb_array_length(resultado->'itens') is distinct from 1
    or resultado#>>'{itens,0,tipo}' is distinct from 'aberto'
  then raise exception 'AGENDA_TURNO_ABERTO_DIA_ANTERIOR: %',resultado; end if;

  resultado := pg_temp.consultar_agenda(sid_admin,null,futuro::text,(futuro + interval '1 day')::text);
  if jsonb_array_length(resultado->'itens') is distinct from 0
  then raise exception 'AGENDA_TURNO_ABERTO_PROJETADO_NO_FUTURO'; end if;

  perform public.acessos_claims_fixture(substituto,sid_cm,'password');
  set local role authenticated;
  resultado := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resultado#>>'{usuario,funcao}' is distinct from 'case_manager'
    or jsonb_array_length(pg_temp.consultar_agenda(sid_cm)->'itens') is distinct from 2
    or pg_temp.consultar_agenda(sid_cm)#>>'{itens,1,passagem_pendente}' is not null
    or pg_temp.consultar_agenda(sid_cm,p32)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_CASE_MANAGER'; end if;
  delete from auth.sessions where id=sid_cm;
  if pg_temp.consultar_agenda(sid_cm)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'AGENDA_SESSAO_REMOVIDA_NO_AUTH'; end if;

  perform public.acessos_claims_fixture(financeiro,sid_fin,'oauth');
  if jsonb_array_length(pg_temp.consultar_agenda(sid_fin)->'itens') is distinct from 2
    or pg_temp.consultar_agenda(sid_fin,p32)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_HABILITACAO_FINANCEIRA'; end if;
  update identidade.sessao set encerrada_em=clock_timestamp() where session_id=sid_fin;
  if pg_temp.consultar_agenda(sid_fin)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'AGENDA_SESSAO_ENCERRADA'; end if;

  perform public.acessos_claims_fixture(familiar,sid_fam,'password');
  set local role authenticated;
  resultado := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resultado#>>'{usuario,id}' is distinct from familiar::text
    or pg_temp.consultar_agenda(sid_fam)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_FAMILIA'; end if;

  perform public.acessos_claims_fixture(profissional,sid_prof,'password');
  set local role authenticated;
  resultado := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resultado#>>'{usuario,id}' is distinct from profissional::text then raise exception 'AGENDA_ADMISSAO_PROF'; end if;
  resultado := pg_temp.consultar_agenda(sid_prof);
  if jsonb_array_length(resultado->'itens') is distinct from 2
    or resultado::text like '%' || p32::text || '%'
    or jsonb_array_length(pg_temp.consultar_agenda(sid_prof,profissional=>substituto)->'itens') is distinct from 1
    or pg_temp.consultar_agenda(sid_prof,profissional=>substituto)#>>'{itens,0,paciente_id}' is distinct from p31::text
    or jsonb_array_length(pg_temp.consultar_agenda(sid_prof,profissional=>financeiro)->'itens') is distinct from 0
    or pg_temp.consultar_agenda(sid_prof,p32)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_VINCULO: %',resultado; end if;
  if resultado#>>'{itens,1,passagem_pendente}' is distinct from 'true'
    or exists(select 1 from cadastro.diario_consulta where diario_registro_id=diario and usuario_id=profissional)
  then raise exception 'J10_PASSAGEM_PROPRIA_SEM_MARCAR_CONSULTA'; end if;
  insert into cadastro.diario_ciencia_turno
    (turno_destinatario_id,usuario_id,chave_idempotencia,digest_idempotencia)
    values (turno_aberto,profissional,gen_random_uuid(),repeat('a',43));
  if pg_temp.consultar_agenda(sid_prof)#>>'{itens,1,passagem_pendente}' is not null
  then raise exception 'J10_PASSAGEM_COM_CIENCIA_INDEVIDAMENTE_PENDENTE'; end if;

  update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id=admin,
    motivo_revogacao_cifrado=envelope where paciente_id=p31 and usuario_id=profissional;
  if jsonb_array_length(pg_temp.consultar_agenda(sid_prof)->'itens') is distinct from 0
    or pg_temp.consultar_agenda(sid_prof,p31)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_REVOGACAO'; end if;
end $$;
rollback;
