\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261205300000_agenda_operacao.sql

begin;
create function pg_temp.consultar_agenda(sid uuid, caso uuid default null,
  inicio text default '2026-12-01T00:00:00Z', fim text default '2026-12-08T00:00:00Z',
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
  profissional uuid;
  substituto uuid;
  familiar uuid;
  sid_prof uuid := gen_random_uuid();
  sid_fam uuid := gen_random_uuid();
  envelope jsonb := public.acessos_envelope_fixture();
  resultado jsonb;
begin
  if has_function_privilege('anon','api.agenda_periodo(uuid,uuid,jsonb)','execute')
    or has_function_privilege('service_role','api.agenda_periodo(uuid,uuid,jsonb)','execute')
    or has_function_privilege('authenticated','operacao.agenda_periodo(uuid,uuid,jsonb)','execute')
    or has_column_privilege('authenticated','cadastro.turno','situacao','select')
    or has_column_privilege('ffcmapp_agenda_operacao_owner','cadastro.turno','parametros','select')
    or has_column_privilege('ffcmapp_agenda_operacao_owner','cadastro.turno_escala_versao','motivo_cifrado','select')
    or has_column_privilege('ffcmapp_agenda_operacao_owner','cadastro.diario_registro_versao','conteudo_cifrado','select')
  then raise exception 'AGENDA_GRANTS_AMPLIOS'; end if;

  select usuario_id into strict profissional from acessos_contas_fixture where funcao='profissional' and metodo='interno';
  select usuario_id into strict substituto from acessos_contas_fixture where funcao='case_manager' and metodo='interno';
  select usuario_id into strict familiar from acessos_contas_fixture where funcao='familia' and metodo='interno';
  insert into auth.sessions values (sid_prof,profissional,null), (sid_fam,familiar,null);
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),p31,profissional,admin,envelope),
           (gen_random_uuid(),p31,familiar,admin,envelope);
  insert into cadastro.turno_escala_versao
    (escala_id,versao,anterior,paciente_id,profissional_previsto_usuario_id,profissional_assumiu_usuario_id,
      inicio_previsto,fim_previsto,tipo,motivo_cifrado,autor_usuario_id)
    values
    (escala,1,null,p31,profissional,null,'2026-12-01 07:00Z','2026-12-01 09:00Z','previsto',null,admin),
    (escala,2,1,p31,profissional,substituto,'2026-12-01 08:00Z','2026-12-01 10:00Z','substituicao',envelope,admin);
  insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros)
    values (gen_random_uuid(),p31,profissional,'2026-12-02 08:00Z',null,'aberto','{}'),
           (gen_random_uuid(),p32,substituto,'2026-12-03 08:00Z','2026-12-03 09:00Z','encerrado','{}');

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resultado := pg_temp.consultar_agenda(sid_admin);
  if jsonb_array_length(resultado->'itens') is distinct from 3
    or resultado#>>'{itens,0,profissional_id}' is distinct from substituto::text
    or resultado#>>'{itens,0,tipo}' is distinct from 'previsto'
    or resultado#>>'{itens,1,tipo}' is distinct from 'aberto'
    or resultado#>>'{itens,2,tipo}' is distinct from 'encerrado'
  then raise exception 'AGENDA_ADMIN: %',resultado; end if;
  if jsonb_array_length(pg_temp.consultar_agenda(sid_admin,profissional=>substituto)->'itens') is distinct from 2
    or jsonb_array_length(pg_temp.consultar_agenda(sid_admin,p32)->'itens') is distinct from 1
    or jsonb_array_length(pg_temp.consultar_agenda(sid_admin,null,'2026-12-10','2026-12-11')->'itens') is distinct from 0
    or pg_temp.consultar_agenda(sid_admin,null,'2026-12-01','2026-12-12')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    or pg_temp.consultar_agenda(sid_admin,assinar=>false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_FILTROS_VAZIO_ATESTADO'; end if;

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
    or pg_temp.consultar_agenda(sid_prof,p32)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_VINCULO: %',resultado; end if;

  update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id=admin,
    motivo_revogacao_cifrado=envelope where paciente_id=p31 and usuario_id=profissional;
  if jsonb_array_length(pg_temp.consultar_agenda(sid_prof)->'itens') is distinct from 0
    or pg_temp.consultar_agenda(sid_prof,p31)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'AGENDA_REVOGACAO'; end if;
end $$;
rollback;
