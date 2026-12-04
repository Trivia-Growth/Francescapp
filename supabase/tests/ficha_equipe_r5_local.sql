\set ON_ERROR_STOP on
\ir portal_familia_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261202221000_publicacoes_acompanhamento_familia.sql
\ir ../migrations/20261204130007_ficha_equipe_r5.sql

begin;
create function pg_temp.pedir_ficha(sid uuid, caso uuid, projecao text, assinar boolean default true)
returns jsonb language plpgsql as $$
declare resposta jsonb; pedido uuid := gen_random_uuid(); transporte jsonb;
begin
  if assinar then
    transporte := public.acessos_assinar_fixture(jsonb_build_object('paciente_id', caso, 'request_id', pedido),
      'api.ficha_equipe_' || projecao);
  end if;
  set local role authenticated;
  resposta := api.ficha_equipe_leitura(sid, pedido, caso, projecao, transporte);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  familiar uuid;
  profissional uuid;
  sem_vinculo uuid;
  sid_fam uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid();
  sid_sem_vinculo uuid := gen_random_uuid();
  relato uuid := gen_random_uuid();
  rascunho uuid := gen_random_uuid();
  outro uuid := gen_random_uuid();
  versao_vigente uuid := gen_random_uuid();
  retrato uuid := gen_random_uuid();
  envelope jsonb := public.acessos_envelope_fixture();
  resultado jsonb;
  projecao text;
begin
  if has_function_privilege('service_role','api.ficha_equipe_leitura(uuid,uuid,uuid,text,jsonb)','execute')
    or has_function_privilege('anon','api.ficha_equipe_leitura(uuid,uuid,uuid,text,jsonb)','execute')
    or has_function_privilege('authenticated','cadastro.previa_relato_equipe(uuid)','execute')
    or has_function_privilege('service_role','cadastro.previa_relato_equipe(uuid)','execute')
  then raise exception 'GRANTS_INTERNOS'; end if;

  select usuario_id into strict familiar from acessos_contas_fixture where funcao='familia' and metodo='interno';
  select usuario_id into strict profissional from acessos_contas_fixture where funcao='profissional' and metodo='interno';
  select usuario_id into strict sem_vinculo from acessos_contas_fixture where funcao='case_manager' and metodo='interno';
  insert into auth.sessions values (sid_fam,familiar,null),(sid_prof,profissional,null),(sid_sem_vinculo,sem_vinculo,null);
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),caso_a,profissional,admin,envelope),(gen_random_uuid(),caso_a,familiar,admin,envelope);

  update identidade.configuracao_sistema set valor='true'
    where chave in ('ffcm.portal_familia.ativo','ffcm.diario.ativo');
  insert into cadastro.portal_familia_publicacao
    (id, paciente_id, revisao_id, tipo, versao, autor_id, visivel, exibir_idade, publicado_em, conteudo)
    values (caso_a, caso_a, retrato, 'identidade', 1, admin, true, false, clock_timestamp(), envelope);
  insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id)
    values (relato,caso_a,'relato_familiar',familiar),(rascunho,caso_a,'relato_familiar',familiar),
      (outro,caso_b,'relato_familiar',familiar);
  insert into cadastro.diario_registro_versao
    (id,diario_registro_id,versao,estado,audiencia,conteudo_cifrado,criado_por_usuario_id)
    values (gen_random_uuid(),relato,1,'publicado','equipe',envelope,familiar),
      (gen_random_uuid(),rascunho,1,'rascunho','equipe',envelope,familiar),
      (gen_random_uuid(),outro,1,'publicado','equipe',envelope,familiar);
  insert into cadastro.diario_registro_versao
    (id,diario_registro_id,versao,versao_esperada,estado,audiencia,conteudo_cifrado,justificativa_cifrada,criado_por_usuario_id)
    values (versao_vigente,relato,2,1,'retificado','equipe',envelope,envelope,familiar);

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  if pg_temp.pedir_ficha(sid_admin,caso_a,'retrato')#>>'{dados,revisao_id}' is distinct from retrato::text
    or pg_temp.pedir_ficha(sid_admin,caso_a,'relatos')#>>'{dados,0,registro_id}' is distinct from versao_vigente::text
  then raise exception 'PROJECOES_ADMIN'; end if;

  perform public.acessos_claims_fixture(profissional,sid_prof,'password');
  set local role authenticated;
  resultado := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resultado#>>'{usuario,id}' is distinct from profissional::text then raise exception 'ADMISSAO_PROF'; end if;
  resultado := pg_temp.pedir_ficha(sid_prof,caso_a,'relatos');
  if jsonb_array_length(resultado->'dados') is distinct from 1
    or resultado#>>'{dados,0,registro_id}' is distinct from versao_vigente::text
    or resultado#>>'{dados,0,autor_id}' is distinct from familiar::text
    or resultado#>>'{dados,0,autor,nome,ciphertext}' is null
  then raise exception 'RELATO_VIGENTE: %',resultado; end if;
  if pg_temp.pedir_ficha(sid_prof,caso_a,'retrato')#>>'{dados,revisao_id}' is distinct from retrato::text
  then raise exception 'RETRATO_VINCULADO'; end if;
  if exists(select 1 from cadastro.diario_consulta where diario_registro_id in (relato,rascunho,outro))
  then raise exception 'PREVIA_MARCOU_LEITURA'; end if;

  foreach projecao in array array['retrato','relatos'] loop
    if pg_temp.pedir_ficha(sid_prof,caso_b,projecao)#>>'{erro,codigo}' is distinct from 'sem_permissao'
      or pg_temp.pedir_ficha(sid_prof,caso_a,projecao,false)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'OUTRO_CASO_OU_SEM_ATESTADO: %', projecao; end if;
  end loop;
  update cadastro.portal_familia_publicacao set visivel = false where id = caso_a;
  if pg_temp.pedir_ficha(sid_prof,caso_a,'retrato')->'dados' is distinct from 'null'::jsonb
  then raise exception 'RETRATO_RETIRADO'; end if;

  perform public.acessos_claims_fixture(familiar,sid_fam,'password');
  set local role authenticated;
  resultado := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resultado#>>'{usuario,id}' is distinct from familiar::text then raise exception 'ADMISSAO_FAM'; end if;
  foreach projecao in array array['retrato','relatos'] loop
    if pg_temp.pedir_ficha(sid_fam,caso_a,projecao)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'FAMILIA_LEU_PROJECAO_INTERNA: %', projecao; end if;
  end loop;

  perform public.acessos_claims_fixture(sem_vinculo,sid_sem_vinculo,'password');
  set local role authenticated;
  resultado := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resultado#>>'{usuario,id}' is distinct from sem_vinculo::text then raise exception 'ADMISSAO_SEM_VINCULO'; end if;
  foreach projecao in array array['retrato','relatos'] loop
    if pg_temp.pedir_ficha(sid_sem_vinculo,caso_a,projecao)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'PROFISSIONAL_SEM_VINCULO: %', projecao; end if;
  end loop;

  update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id=admin,
    motivo_revogacao_cifrado=envelope where paciente_id=caso_a and usuario_id=profissional;
  perform public.acessos_claims_fixture(profissional,sid_prof,'password');
  foreach projecao in array array['retrato','relatos'] loop
    if pg_temp.pedir_ficha(sid_prof,caso_a,projecao)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'PROFISSIONAL_REVOGADO: %', projecao; end if;
  end loop;
end $$;
rollback;
