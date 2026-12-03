\set ON_ERROR_STOP on
\ir portal_familia_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261202221000_publicacoes_acompanhamento_familia.sql

begin;
create function pg_temp.pedir_acompanhamento(
  sid uuid, caso uuid, entrada jsonb default null, req uuid default gen_random_uuid()
) returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
  entrada := public.acessos_assinar_fixture(
    coalesce(entrada, '{"tipo":"consultar"}'::jsonb) || jsonb_build_object('request_id',req, 'paciente_id',caso),
    case when entrada is null then 'api.consultar_acompanhamento_familia' else 'api.gravar_publicacao_familia' end
  );
  set local role authenticated;
  resposta := api.acompanhamento_familia(sid,req,caso,entrada);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  familiar uuid := gen_random_uuid();
  sid_fam uuid := gen_random_uuid();
  sid_gerenciada uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid();
  sid_cm uuid := gen_random_uuid();
  gerenciada uuid;
  prof uuid;
  cm uuid;
  envelope jsonb := public.acessos_envelope_fixture();
  identidade jsonb;
  compromisso jsonb;
  recado jsonb;
  relato uuid := gen_random_uuid();
  retorno uuid := gen_random_uuid();
  req uuid;
  resposta jsonb;
begin
  if has_table_privilege('authenticated','cadastro.portal_familia_publicacao','select,insert,update')
    or has_table_privilege('service_role','cadastro.portal_familia_publicacao','select')
    or has_function_privilege('anon','api.acompanhamento_familia(uuid,uuid,uuid,jsonb)','execute')
    or has_function_privilege('service_role','api.acompanhamento_familia(uuid,uuid,uuid,jsonb)','execute')
  then raise exception 'ACESSO_DIRETO_A_PUBLICACOES'; end if;

  select usuario_id into strict gerenciada from acessos_contas_fixture where funcao='familia' and metodo='interno';
  select usuario_id into strict prof from acessos_contas_fixture where funcao='profissional' and metodo='interno';
  select usuario_id into strict cm from acessos_contas_fixture where funcao='case_manager' and metodo='interno';
  insert into auth.users(id,email) values(familiar,'acompanhamento-ficticio@example.test');
  insert into public.usuario(id,perfil) values(familiar,'familia');
  insert into auth.sessions values(sid_fam,familiar,null),(sid_gerenciada,gerenciada,null),
    (sid_prof,prof,null),(sid_cm,cm,null);
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    select gen_random_uuid(),caso_a,usuario,admin,envelope
      from unnest(array[familiar,gerenciada,prof,cm]) as usuario;
  perform public.acessos_claims_fixture(familiar,sid_fam,'password');
  set local role authenticated;
  resposta := api.admitir_sessao_familiar_nativa(gen_random_uuid());
  reset role;
  if resposta#>>'{usuario,id}' is distinct from familiar::text then raise exception 'ADMISSAO_DEDICADA'; end if;
  if pg_temp.pedir_acompanhamento(sid_fam,caso_a)#>>'{erro,codigo}' is distinct from 'nao_encontrado'
  then raise exception 'LEGADO_FLAG'; end if;
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.portal_familia.ativo';
  set local role authenticated;
  resposta := api.acompanhamento_familia(sid_fam,gen_random_uuid(),caso_a);
  reset role;
  if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' or resposta ? 'publicacoes'
  then raise exception 'LEITURA_DIRETA_SEM_ATESTADO'; end if;
  resposta := pg_temp.pedir_acompanhamento(sid_fam,caso_a);
  if resposta->'publicacoes' is distinct from '[]'::jsonb or resposta->'nascimento' is distinct from 'null'::jsonb
  then raise exception 'LEGADO_SEM_PUBLICACOES: %',resposta; end if;

  insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id)
    values(relato,caso_a,'relato_familiar',familiar),(retorno,caso_a,'evolucao_profissional',prof);
  insert into cadastro.diario_registro_versao
    (id,diario_registro_id,versao,estado,audiencia,responde_registro_id,conteudo_cifrado,criado_por_usuario_id)
    values(gen_random_uuid(),relato,1,'publicado','equipe',null,envelope,familiar),
      (gen_random_uuid(),retorno,1,'publicado','equipe_e_familia',relato,envelope,prof);
  update cadastro.paciente set data_nascimento_cifrada=envelope where id=caso_a;
  identidade := jsonb_build_object('id',caso_a,'revisao_id',gen_random_uuid(),'tipo','identidade',
    'visivel',true,'exibir_idade',true,'conteudo',envelope,'digest',repeat('a',43));
  compromisso := jsonb_build_object('id',gen_random_uuid(),'revisao_id',gen_random_uuid(),'tipo','compromisso',
    'visivel',false,'exibir_idade',false,'inicio',clock_timestamp()+interval '2 days','conteudo',envelope,'digest',repeat('b',43));
  recado := jsonb_build_object('id',gen_random_uuid(),'revisao_id',gen_random_uuid(),'tipo','recado',
    'visivel',true,'exibir_idade',false,'conteudo',envelope,'digest',repeat('c',43));
  if pg_temp.pedir_acompanhamento(sid_fam,caso_a,recado)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(sid_fam,caso_b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(gen_random_uuid(),caso_a)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'FAMILIAR_ESCAPOU_DO_RECORTE'; end if;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  if pg_temp.pedir_acompanhamento(sid_admin,caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(sid_admin,caso_a,identidade)->>'id' is distinct from caso_a::text
    or pg_temp.pedir_acompanhamento(sid_admin,caso_a,recado)->>'id' is distinct from recado->>'id'
  then raise exception 'ALCADA_ADMIN'; end if;
  if pg_temp.pedir_acompanhamento(sid_admin,caso_b,recado || jsonb_build_object('revisao_id',gen_random_uuid()))->>'id'
    is distinct from recado->>'id' then raise exception 'IDENTIFICADOR_VAZOU_OUTRO_CASO'; end if;


  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  set local role authenticated;
  resposta := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resposta#>>'{usuario,id}' is distinct from prof::text then raise exception 'ADMISSAO_PROF'; end if;
  if pg_temp.pedir_acompanhamento(sid_prof,caso_a,identidade)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(sid_prof,caso_b,recado)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(sid_prof,caso_a,compromisso)->>'id' is distinct from compromisso->>'id'
  then raise exception 'ALCADA_PROFISSIONAL'; end if;
  req := gen_random_uuid();
  set local role authenticated;
  resposta := api.acompanhamento_familia(sid_prof,req,caso_a,recado);
  reset role;
  if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then raise exception 'ESCRITA_SEM_ATESTADO'; end if;
  if not exists (select 1 from auditoria.evento where request_id=req and objeto_id is null and resultado='negado')
  then raise exception 'RECUSA_SEM_AUDITORIA'; end if;

  perform public.acessos_claims_fixture(familiar,sid_fam,'password');
  resposta := pg_temp.pedir_acompanhamento(sid_fam,caso_a);
  if jsonb_array_length(resposta->'publicacoes') is distinct from 2
    or resposta->'nascimento' is distinct from envelope or resposta#>>'{retorno,instante}' is null
  then raise exception 'PROJECAO_DEDICADA: %',resposta; end if;

  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  compromisso := compromisso || jsonb_build_object('visivel',true,'revisao_id',gen_random_uuid());
  req := gen_random_uuid();
  if pg_temp.pedir_acompanhamento(sid_prof,caso_a,compromisso,req)->>'id' is distinct from compromisso->>'id'
  then raise exception 'PUBLICACAO_DO_PROFISSIONAL'; end if;
  if not exists (select 1 from auditoria.evento where request_id=req and objeto_id=caso_a and resultado='permitido')
  then raise exception 'PUBLICACAO_SEM_AUDITORIA'; end if;

  perform public.acessos_claims_fixture(gerenciada,sid_gerenciada,'password');
  set local role authenticated;
  resposta := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resposta#>>'{usuario,id}' is distinct from gerenciada::text then raise exception 'ADMISSAO_GERENCIADA'; end if;
  resposta := pg_temp.pedir_acompanhamento(sid_gerenciada,caso_a);
  if jsonb_array_length(resposta->'publicacoes') is distinct from 3 or resposta->'retorno' is distinct from 'null'::jsonb
  then raise exception 'PROJECAO_GERENCIADA_OU_RETORNO_ALHEIO: %',resposta; end if;

  -- Coordenação efetiva do caso também pode manter etiquetas.
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(gen_random_uuid(),admin,'fixture.portal','paciente',caso_a,'permitido',gen_random_uuid())
    returning id into req;
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    values(gen_random_uuid(),caso_a,1,'ativo',cm,req,admin);
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  set local role authenticated;
  resposta := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resposta#>>'{usuario,id}' is distinct from cm::text then raise exception 'ADMISSAO_COORDENACAO'; end if;
  identidade := identidade || jsonb_build_object('revisao_id',gen_random_uuid(),'exibir_idade',false,'digest',repeat('d',43));
  if pg_temp.pedir_acompanhamento(sid_cm,caso_a,identidade)->>'id' is distinct from caso_a::text
  then raise exception 'ALCADA_COORDENACAO'; end if;

  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  if pg_temp.pedir_acompanhamento(sid_prof,caso_a,jsonb_build_object('tipo','retirar','id',compromisso->>'id'))->>'id'
    is distinct from compromisso->>'id' then raise exception 'RETIRADA_COMPROMISSO'; end if;
  perform public.acessos_claims_fixture(gerenciada,sid_gerenciada,'password');
  resposta := pg_temp.pedir_acompanhamento(sid_gerenciada,caso_a);
  if jsonb_array_length(resposta->'publicacoes') is distinct from 2 or resposta->'nascimento' is distinct from 'null'::jsonb
  then raise exception 'REVOGACAO_DA_PUBLICACAO_OU_IDADE: %',resposta; end if;

  update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=admin,motivo_revogacao_cifrado=envelope
    where usuario_id=gerenciada and paciente_id=caso_a and revogada_em is null;
  if pg_temp.pedir_acompanhamento(sid_gerenciada,caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'VINCULO_REVOGADO'; end if;
  perform public.acessos_claims_fixture(familiar,sid_fam,'password');
  update identidade.sessao set encerrada_em=clock_timestamp() where session_id=sid_fam;
  if pg_temp.pedir_acompanhamento(sid_fam,caso_a)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'SESSAO_REVOGADA'; end if;
end $$;
rollback;
