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

-- Comando lógico da Edge: o digest cobre o comando, nunca o revisao_id gerado por envio.
create function pg_temp.comando(base jsonb, versao integer, comando uuid default gen_random_uuid())
returns jsonb language sql as $$
  select base || jsonb_build_object('comando_id', comando, 'versao_esperada', versao, 'digest',
    rtrim(translate(encode(extensions.digest(convert_to(
      ((base - 'revisao_id') || jsonb_build_object('comando_id', comando, 'versao_esperada', versao))::text,
      'UTF8'), 'sha256'), 'base64'), '+/', '-_'), '='))
$$;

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
  retorno_novo uuid := gen_random_uuid();
  retorno_interno uuid := gen_random_uuid();
  versao_retorno uuid := gen_random_uuid();
  envelope_retorno jsonb;
  tornar_visivel jsonb;
  criar_recado jsonb;
  editar_recado jsonb;
  revisao_vigente uuid;
  req uuid;
  resposta jsonb;
begin
  if has_table_privilege('authenticated','cadastro.portal_familia_publicacao','select,insert,update')
    or has_table_privilege('service_role','cadastro.portal_familia_publicacao','select')
    or has_function_privilege('anon','api.acompanhamento_familia(uuid,uuid,uuid,jsonb)','execute')
    or has_function_privilege('service_role','api.acompanhamento_familia(uuid,uuid,uuid,jsonb)','execute')
    or has_function_privilege('authenticated','cadastro.envelope_retorno_portal(uuid,uuid,integer)','execute')
    or has_function_privilege('service_role','cadastro.envelope_retorno_portal(uuid,uuid,integer)','execute')
    or has_table_privilege('authenticated','operacao.requisicao','select,insert')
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
  identidade := pg_temp.comando(jsonb_build_object('id',caso_a,'revisao_id',gen_random_uuid(),'tipo','identidade',
    'visivel',true,'exibir_idade',true,'conteudo',envelope),0);
  compromisso := pg_temp.comando(jsonb_build_object('id',gen_random_uuid(),'revisao_id',gen_random_uuid(),'tipo','compromisso',
    'visivel',false,'exibir_idade',false,'inicio',clock_timestamp()+interval '2 days','conteudo',envelope),0);
  recado := pg_temp.comando(jsonb_build_object('id',gen_random_uuid(),'revisao_id',gen_random_uuid(),'tipo','recado',
    'visivel',true,'exibir_idade',false,'conteudo',envelope),0);
  if pg_temp.pedir_acompanhamento(sid_fam,caso_a,recado)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(sid_fam,caso_b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(gen_random_uuid(),caso_a)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'FAMILIAR_ESCAPOU_DO_RECORTE'; end if;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  if pg_temp.pedir_acompanhamento(sid_admin,caso_a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.pedir_acompanhamento(sid_admin,caso_a,identidade)->>'id' is distinct from caso_a::text
    or pg_temp.pedir_acompanhamento(sid_admin,caso_a,recado)->>'id' is distinct from recado->>'id'
  then raise exception 'ALCADA_ADMIN'; end if;
  if pg_temp.pedir_acompanhamento(sid_admin,caso_b,
      pg_temp.comando(recado || jsonb_build_object('revisao_id',gen_random_uuid()),0))->>'id'
    is distinct from recado->>'id' then raise exception 'IDENTIFICADOR_VAZOU_OUTRO_CASO'; end if;
  -- FR-039: cada mutação registra ação, publicação e versão, sem texto.
  if (select count(*) from auditoria.evento e where e.acao='api.criar_publicacao_familia'
      and e.tipo_objeto='publicacao_familia' and e.objeto_id=(recado->>'id')::uuid
      and e.versao_objeto=1 and e.resultado='permitido' and e.motivo_cifrado is null) <> 2
    or not exists (select 1 from auditoria.evento e where e.acao='api.criar_publicacao_familia'
      and e.objeto_id=caso_a and e.paciente_id=caso_a and e.versao_objeto=1)
  then raise exception 'AUDITORIA_DA_CRIACAO'; end if;

  -- Retry tardio após edição posterior: recibo do comando original, conteúdo vigente intacto.
  criar_recado := pg_temp.comando(jsonb_build_object('id',gen_random_uuid(),'revisao_id',gen_random_uuid(),
    'tipo','recado','visivel',true,'exibir_idade',false,'conteudo',envelope),0);
  if pg_temp.pedir_acompanhamento(sid_admin,caso_a,criar_recado)->>'versao' is distinct from '1'
  then raise exception 'RECADO_CRIADO'; end if;
  editar_recado := pg_temp.comando(criar_recado || jsonb_build_object('revisao_id',gen_random_uuid(),'visivel',false),1);
  if pg_temp.pedir_acompanhamento(sid_admin,caso_a,editar_recado)->>'versao' is distinct from '2'
  then raise exception 'RECADO_EDITADO'; end if;
  select p.revisao_id into revisao_vigente from cadastro.portal_familia_publicacao p
    where p.paciente_id=caso_a and p.id=(criar_recado->>'id')::uuid;
  req := gen_random_uuid();
  resposta := pg_temp.pedir_acompanhamento(sid_admin,caso_a,
    criar_recado || jsonb_build_object('revisao_id',gen_random_uuid()),req);
  if resposta is distinct from jsonb_build_object('id',criar_recado->>'id','versao',1)
    or not exists (select 1 from cadastro.portal_familia_publicacao p where p.paciente_id=caso_a
      and p.id=(criar_recado->>'id')::uuid and p.versao=2 and not p.visivel and p.revisao_id=revisao_vigente)
    or exists (select 1 from auditoria.evento e where e.request_id=req and e.tipo_objeto in ('publicacao_familia','paciente'))
  then raise exception 'RETRY_APOS_EDICAO_RESTAUROU: %',resposta; end if;
  -- Mesmo comando com outro conteúdo e comando novo com versão vencida são recusados.
  resposta := pg_temp.pedir_acompanhamento(sid_admin,caso_a,
    criar_recado || jsonb_build_object('digest',repeat('z',43)));
  if resposta#>>'{erro,codigo}' is distinct from 'conflito_idempotencia'
  then raise exception 'IDEMPOTENCIA_DIVERGENTE: %',resposta; end if;
  req := gen_random_uuid();
  resposta := pg_temp.pedir_acompanhamento(sid_admin,caso_a,pg_temp.comando(editar_recado - 'comando_id',1),req);
  if resposta#>>'{erro,codigo}' is distinct from 'conflito_versao'
    or not exists (select 1 from auditoria.evento e where e.request_id=req and e.resultado='negado')
  then raise exception 'VERSAO_VENCIDA: %',resposta; end if;
  if pg_temp.pedir_acompanhamento(sid_admin,caso_a,
      pg_temp.comando(jsonb_build_object('id',gen_random_uuid(),'tipo','retirar'),1))#>>'{erro,codigo}'
    is distinct from 'nao_encontrado' then raise exception 'RETIRADA_INEXISTENTE'; end if;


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
    or resposta->'nascimento' is distinct from envelope
    or resposta#>>'{retorno,diario_registro_id}' is distinct from retorno::text
    or resposta#>'{retorno,versao}' is distinct from '1'::jsonb
    or resposta#>'{retorno,conteudo}' is distinct from envelope
  then raise exception 'PROJECAO_DEDICADA: %',resposta; end if;

  -- SC-VIS-032-D: o retorno mais novo ao próprio relato vence, inclusive sobre os recados.
  -- Um registro posterior só para a equipe não aparece e não esconde o retorno publicado.
  envelope_retorno := envelope || jsonb_build_object('nonce','bbbbbbbbbbbbbbbb');
  insert into cadastro.diario_registro(id,paciente_id,tipo,autor_usuario_id)
    values(retorno_novo,caso_a,'evolucao_profissional',prof),(retorno_interno,caso_a,'evolucao_profissional',prof);
  insert into cadastro.diario_registro_versao
    (id,diario_registro_id,versao,estado,audiencia,responde_registro_id,conteudo_cifrado,criado_por_usuario_id)
    values(gen_random_uuid(),retorno_novo,1,'publicado','equipe_e_familia',relato,envelope,prof);
  insert into cadastro.diario_registro_versao
    (id,diario_registro_id,versao,versao_esperada,estado,audiencia,responde_registro_id,conteudo_cifrado,justificativa_cifrada,criado_por_usuario_id)
    values(versao_retorno,retorno_novo,2,1,'retificado','equipe_e_familia',relato,envelope_retorno,envelope,prof);
  insert into cadastro.diario_registro_versao
    (id,diario_registro_id,versao,estado,audiencia,responde_registro_id,conteudo_cifrado,criado_por_usuario_id)
    values(gen_random_uuid(),retorno_interno,1,'publicado','equipe',relato,envelope,prof);
  resposta := pg_temp.pedir_acompanhamento(sid_fam,caso_a);
  if resposta->'retorno' is distinct from jsonb_build_object('instante',
      (select v.criado_em from cadastro.diario_registro_versao v where v.id=versao_retorno),
      'diario_registro_id',retorno_novo,'registro_id',versao_retorno,'versao',2,'conteudo',envelope_retorno)
    or (resposta#>>'{retorno,instante}')::timestamptz <= (select max(p.publicado_em)
      from cadastro.portal_familia_publicacao p where p.paciente_id=caso_a and p.tipo='recado' and p.visivel)
  then raise exception 'RETORNO_VENCEDOR: %',resposta->'retorno'; end if;

  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  tornar_visivel := pg_temp.comando(compromisso || jsonb_build_object('visivel',true,'revisao_id',gen_random_uuid()),1);
  req := gen_random_uuid();
  if pg_temp.pedir_acompanhamento(sid_prof,caso_a,tornar_visivel,req) is distinct from
    jsonb_build_object('id',compromisso->>'id','versao',2)
  then raise exception 'PUBLICACAO_DO_PROFISSIONAL'; end if;
  if not exists (select 1 from auditoria.evento where request_id=req and acao='api.editar_publicacao_familia'
      and tipo_objeto='publicacao_familia' and objeto_id=(compromisso->>'id')::uuid and paciente_id=caso_a
      and versao_objeto=2 and resultado='permitido')
  then raise exception 'PUBLICACAO_SEM_AUDITORIA'; end if;

  perform public.acessos_claims_fixture(gerenciada,sid_gerenciada,'password');
  set local role authenticated;
  resposta := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if resposta#>>'{usuario,id}' is distinct from gerenciada::text then raise exception 'ADMISSAO_GERENCIADA'; end if;
  resposta := pg_temp.pedir_acompanhamento(sid_gerenciada,caso_a);
  if jsonb_array_length(resposta->'publicacoes') is distinct from 3 or resposta->'retorno' is distinct from 'null'::jsonb
  then raise exception 'PROJECAO_GERENCIADA_OU_RETORNO_ALHEIO: %',resposta; end if;

  -- Decisão do dono: a coordenação efetiva vinculada não publica, edita nem retira a identidade.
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
  identidade := pg_temp.comando(identidade || jsonb_build_object('revisao_id',gen_random_uuid(),'exibir_idade',false),1);
  req := gen_random_uuid();
  resposta := pg_temp.pedir_acompanhamento(sid_cm,caso_a,identidade,req);
  if resposta is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb
    or pg_temp.pedir_acompanhamento(sid_cm,caso_a,
      pg_temp.comando(jsonb_build_object('tipo','retirar','id',caso_a),1)) is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb
    -- Versão errada não revela a vigente a quem não tem alçada sobre a identidade.
    or pg_temp.pedir_acompanhamento(sid_cm,caso_a,
      pg_temp.comando(jsonb_build_object('tipo','retirar','id',caso_a),7)) is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb
    or not exists (select 1 from auditoria.evento e where e.request_id=req and e.resultado='negado')
    or (select p.versao from cadastro.portal_familia_publicacao p where p.paciente_id=caso_a and p.id=caso_a) <> 1
  then raise exception 'COORDENACAO_PUBLICOU_IDENTIDADE: %',resposta; end if;
  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  if pg_temp.pedir_acompanhamento(sid_admin,caso_a,identidade)->>'versao' is distinct from '2'
  then raise exception 'ADMIN_EDITA_IDENTIDADE'; end if;

  -- Manutenção pelo Administrador: o 409 devolve a versão vigente a quem tem alçada,
  -- e a retirada do recado do profissional segue com ela. Sem alçada, nenhuma versão volta.
  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  criar_recado := pg_temp.comando(jsonb_build_object('id',gen_random_uuid(),'revisao_id',gen_random_uuid(),
    'tipo','recado','visivel',true,'exibir_idade',false,'conteudo',envelope),0);
  if pg_temp.pedir_acompanhamento(sid_prof,caso_a,criar_recado)->>'versao' is distinct from '1'
  then raise exception 'RECADO_DO_PROFISSIONAL'; end if;
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  if pg_temp.pedir_acompanhamento(sid_cm,caso_a,pg_temp.comando(
      jsonb_build_object('tipo','retirar','id',criar_recado->>'id'),0)) is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb
  then raise exception 'OUTRO_PROFISSIONAL_RECEBEU_VERSAO'; end if;
  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resposta := pg_temp.pedir_acompanhamento(sid_admin,caso_a,pg_temp.comando(
    jsonb_build_object('tipo','retirar','id',criar_recado->>'id'),0));
  if resposta is distinct from '{"erro":{"codigo":"conflito_versao","versao_atual":1}}'::jsonb
  then raise exception 'CONFLITO_SEM_VERSAO: %',resposta; end if;
  resposta := pg_temp.pedir_acompanhamento(sid_admin,caso_a,pg_temp.comando(
      jsonb_build_object('tipo','retirar','id',criar_recado->>'id'),(resposta#>>'{erro,versao_atual}')::integer));
  if resposta is distinct from jsonb_build_object('id',criar_recado->>'id','versao',2)
    or exists (select 1 from cadastro.portal_familia_publicacao p where p.paciente_id=caso_a
      and p.id=(criar_recado->>'id')::uuid and p.visivel)
  then raise exception 'ADMIN_RETIRA_RECADO_DO_PROFISSIONAL: %',resposta; end if;
  perform public.acessos_claims_fixture(familiar,sid_fam,'password');
  if pg_temp.pedir_acompanhamento(sid_fam,caso_a,pg_temp.comando(
      jsonb_build_object('tipo','retirar','id',criar_recado->>'id'),0)) is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb
  then raise exception 'FAMILIA_RECEBEU_VERSAO'; end if;
  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  if pg_temp.pedir_acompanhamento(sid_prof,caso_b,pg_temp.comando(
      jsonb_build_object('tipo','retirar','id',recado->>'id'),0)) is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb
  then raise exception 'SEM_VINCULO_RECEBEU_VERSAO'; end if;

  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  req := gen_random_uuid();
  if pg_temp.pedir_acompanhamento(sid_prof,caso_a,
      pg_temp.comando(jsonb_build_object('tipo','retirar','id',compromisso->>'id'),2),req)->>'versao'
    is distinct from '3' then raise exception 'RETIRADA_COMPROMISSO'; end if;
  if not exists (select 1 from auditoria.evento where request_id=req and acao='api.retirar_publicacao_familia'
      and objeto_id=(compromisso->>'id')::uuid and versao_objeto=3)
  then raise exception 'RETIRADA_SEM_AUDITORIA'; end if;
  -- Retry tardio da publicação depois da retirada: devolve o recibo e não reabre o compromisso.
  req := gen_random_uuid();
  resposta := pg_temp.pedir_acompanhamento(sid_prof,caso_a,
    tornar_visivel || jsonb_build_object('revisao_id',gen_random_uuid()),req);
  if resposta is distinct from jsonb_build_object('id',compromisso->>'id','versao',2)
    or not exists (select 1 from cadastro.portal_familia_publicacao p where p.paciente_id=caso_a
      and p.id=(compromisso->>'id')::uuid and not p.visivel and p.versao=3)
    or exists (select 1 from auditoria.evento e where e.request_id=req and e.tipo_objeto in ('publicacao_familia','paciente'))
  then raise exception 'RETRY_APOS_RETIRADA_REPUBLICOU: %',resposta; end if;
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

-- P2: alçada e vínculo são decididos sob a mesma trava do caso usada pela troca de
-- responsável, pela substituição e pela revogação de acesso (FOR UPDATE em cadastro.paciente).
-- Duas conexões reais, sem sleeps fixos: a ordem é observada por pg_blocking_pids.
-- O profissional fictício é a conta case_manager da fixture, com vínculo ao caso.
create extension if not exists dblink;
select usuario_id as cm from acessos_contas_fixture where funcao='case_manager' and metodo='interno' \gset
select set_config('fixture.cm', :'cm', false);
create function public.acompanhamento_pedir_fixture(ator uuid, sid uuid, caso uuid, entrada jsonb)
returns text language plpgsql as $$
declare req uuid := gen_random_uuid(); t jsonb; r jsonb;
begin
  perform public.acessos_claims_fixture(ator, sid, 'password');
  t := public.acessos_assinar_fixture(entrada || jsonb_build_object('request_id',req,'paciente_id',caso),
    'api.gravar_publicacao_familia');
  set local role authenticated;
  r := api.acompanhamento_familia(sid, req, caso, t);
  reset role;
  return r::text;
end $$;
revoke all on function public.acompanhamento_pedir_fixture(uuid,uuid,uuid,jsonb) from public, anon, authenticated, service_role;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  cm uuid := current_setting('fixture.cm')::uuid;
  sid uuid := '55000000-0000-4000-8000-000000000001';
  aud uuid := gen_random_uuid();
  r jsonb;
begin
  insert into auth.sessions values(sid, cm, null);
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    select gen_random_uuid(),caso,cm,admin,public.acessos_envelope_fixture()
    where not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id=caso and a.usuario_id=cm
      and a.revogada_em is null);
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(aud,admin,'fixture.portal','paciente',caso,'permitido',gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    values(gen_random_uuid(),caso,1,'ativo',cm,aud,admin);
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.portal_familia.ativo';
  perform public.acessos_claims_fixture(cm,sid,'password');
  set local role authenticated;
  r := api.admitir_sessao_interna_nativa(gen_random_uuid());
  reset role;
  if r#>>'{usuario,id}' is distinct from cm::text then raise exception 'ADMISSAO_CONCORRENCIA'; end if;
end $$;

select dblink_connect('escrita',format('host=%L port=%L dbname=%L user=%L',current_setting('unix_socket_directories'),current_setting('port'),current_database(),current_user));
select dblink_connect('troca',format('host=%L port=%L dbname=%L user=%L',current_setting('unix_socket_directories'),current_setting('port'),current_database(),current_user));

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  prof uuid := current_setting('fixture.cm')::uuid;
  sid constant uuid := '55000000-0000-4000-8000-000000000001';
  envelope jsonb := public.acessos_envelope_fixture();
  recado jsonb;
  pid_escrita integer;
  pid_troca integer;
  bloqueada boolean;
  r jsonb;
  tentativas integer;
  trava_sql text := 'select 1 from cadastro.paciente where id=%L for update';
  revogar_sql text := $q$update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
      revogado_por_usuario_id=%1$L,motivo_revogacao_cifrado=motivo_concessao_cifrado
      where paciente_id=%2$L and usuario_id=%3$L and revogada_em is null$q$;
  conceder_sql text := $q$insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values(gen_random_uuid(),%2$L,%3$L,%1$L,%4$L)$q$;
begin
  recado := jsonb_build_object('id',gen_random_uuid(),'revisao_id',gen_random_uuid(),'tipo','recado','visivel',true,
    'exibir_idade',false,'conteudo',envelope,'comando_id',gen_random_uuid(),'versao_esperada',0,'digest',repeat('k',43));
  -- O preparo roda na conexão de escrita: a sessão coordenadora não pode segurar a trava.
  select x::jsonb into r from dblink('escrita',format('select public.acompanhamento_pedir_fixture(%L,%L,%L,%L::jsonb)',
    prof,sid,caso,recado)) as t(x text);
  if r->>'versao' is distinct from '1' then raise exception 'CONCORRENCIA_PREPARO: %',r; end if;
  select p into pid_escrita from dblink('escrita','select pg_backend_pid()') as t(p integer);
  select p into pid_troca from dblink('troca','select pg_backend_pid()') as t(p integer);

  -- A revogação trava o caso primeiro. A edição espera e, ao seguir, já não tem vínculo.
  perform dblink_exec('troca','begin');
  perform * from dblink('troca',format(trava_sql,caso)) as t(x integer);
  perform dblink_exec('troca',format(revogar_sql,admin,caso,prof));
  recado := recado || jsonb_build_object('revisao_id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'versao_esperada',1,'visivel',false,'digest',repeat('l',43));
  perform dblink_send_query('escrita',format('select public.acompanhamento_pedir_fixture(%L,%L,%L,%L::jsonb)',
    prof,sid,caso,recado));
  tentativas := 0;
  loop
    select exists(select 1 from pg_stat_activity a where a.pid=pid_escrita and a.wait_event_type='Lock'
      and pid_troca = any(pg_blocking_pids(a.pid))) into bloqueada;
    exit when bloqueada;
    tentativas := tentativas + 1;
    if tentativas > 200 then raise exception 'ESCRITA_NAO_ESPEROU_A_REVOGACAO'; end if;
    perform pg_sleep(0.02);
  end loop;
  perform dblink_exec('troca','commit');
  select x::jsonb into r from dblink_get_result('escrita') as t(x text);
  perform * from dblink_get_result('escrita') as t(x text);
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or (select p.versao from cadastro.portal_familia_publicacao p where p.paciente_id=caso and p.id=(recado->>'id')::uuid) <> 1
  then raise exception 'VINCULO_FORA_DA_TRAVA: %',r; end if;

  -- Ordem inversa: com o vínculo restaurado, a gravação segura a trava e a revogação espera.
  perform dblink_exec('troca',format(conceder_sql,admin,caso,prof,envelope));
  perform dblink_exec('escrita','begin');
  recado := recado || jsonb_build_object('comando_id',gen_random_uuid(),'digest',repeat('m',43));
  select x::jsonb into r from dblink('escrita',format('select public.acompanhamento_pedir_fixture(%L,%L,%L,%L::jsonb)',
    prof,sid,caso,recado)) as t(x text);
  if r->>'versao' is distinct from '2' then raise exception 'VINCULO_VIGENTE: %',r; end if;
  perform dblink_exec('troca','begin');
  perform dblink_send_query('troca',format(trava_sql,caso));
  tentativas := 0;
  loop
    select exists(select 1 from pg_stat_activity a where a.pid=pid_troca and a.wait_event_type='Lock'
      and pid_escrita = any(pg_blocking_pids(a.pid))) into bloqueada;
    exit when bloqueada;
    tentativas := tentativas + 1;
    if tentativas > 200 then raise exception 'REVOGACAO_NAO_ESPEROU_A_ESCRITA'; end if;
    perform pg_sleep(0.02);
  end loop;
  perform dblink_exec('escrita','commit');
  perform * from dblink_get_result('troca') as t(x integer);
  perform * from dblink_get_result('troca') as t(x integer);
  perform dblink_exec('troca',format(revogar_sql,admin,caso,prof));
  perform dblink_exec('troca','commit');
  if (select p.versao from cadastro.portal_familia_publicacao p where p.paciente_id=caso and p.id=(recado->>'id')::uuid) <> 2
    or (select count(*) from auditoria.evento e where e.objeto_id=(recado->>'id')::uuid and e.tipo_objeto='publicacao_familia'
      and e.acao='api.editar_publicacao_familia' and e.ator_usuario_id=prof) <> 1
  then raise exception 'ORDEM_INVERSA'; end if;
end $$;
select dblink_disconnect('escrita');
select dblink_disconnect('troca');
\echo 'Publicações familiares: identidade só do Administrador, versão vigente no 409 com alçada, recibo, retirada, auditoria, retorno vencedor e trava compartilhada passaram.'
