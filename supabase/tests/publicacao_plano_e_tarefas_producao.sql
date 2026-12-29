-- Cluster descartável. Chamadas assinadas com a identidade real da fixture.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

create function pg_temp.g_chamar(rot text, rpc text, acao text, e jsonb, app boolean default true)
returns jsonb language plpgsql as $$
declare t jsonb; r jsonb;
begin
  perform pg_temp.tf_claims(rot);
  t := pg_temp.tf_assinar(e || jsonb_build_object('request_id',gen_random_uuid()),acao);
  if app then set local role authenticated; end if;
  execute format('select api.%I($1)',rpc) into r using t;
  reset role;
  return r;
end $$;

create function pg_temp.g_publicar(rot text, caso uuid, meta uuid, versao integer, fonte uuid,
 visibilidade text default 'publica')
returns jsonb language plpgsql as $$
declare reg uuid := gen_random_uuid();
begin
  return pg_temp.g_chamar(rot, 'plano_cuidado_privado', 'api.gravar_objetivo_cuidado',
    jsonb_build_object('paciente_id',caso,'objetivo_id',meta,'registro_id',reg,'versao_esperada',versao,
      'visibilidade',visibilidade,'chave_idempotencia','g-'||gen_random_uuid(),
      'digest_idempotencia',repeat('c',43),'conteudo',pg_temp.tf_env(),
      'aad',jsonb_build_object('tabela','cadastro.objetivo_cuidado_versao','paciente_id',caso,
        'objetivo_id',meta,'registro_id',reg,'versao',versao+1,'campo','conteudo','formato',1))
    || case when fonte is null then '{}'::jsonb else jsonb_build_object('registro_aprovado_id',fonte) end);
end $$;

do $$
declare
  admin constant uuid := '7f000000-0000-4000-8000-00000000000a';
  sid constant uuid := '7f100000-0000-4000-8000-00000000000a';
  caso constant uuid := '7f300000-0000-4000-8000-000000000001';
  outro constant uuid := '7f300000-0000-4000-8000-000000000002';
  objetivo uuid := gen_random_uuid(); segundo uuid := gen_random_uuid(); externo uuid := gen_random_uuid();
  tarefa uuid := gen_random_uuid(); reserva uuid := gen_random_uuid(); reg uuid := gen_random_uuid();
  item uuid; fonte uuid; e jsonb; r jsonb;
begin
  if exists (select from (values('anon'),('authenticated'),('service_role')) p(papel)
    where has_function_privilege(papel,'operacao.objetivo_da_tarefa(uuid,uuid)','execute')) then
      raise exception 'G_FUNCAO_EXPOSTA'; end if;
  insert into cadastro.objetivo_cuidado(id,paciente_id) values(objetivo,caso),(segundo,caso),(externo,outro);
  insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
    select gen_random_uuid(),id,1,pg_temp.tf_env(),admin,'interna' from unnest(array[objetivo,segundo,externo]) as x(id);
  r:=pg_temp.g_publicar('A',caso,objetivo,1,null);
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao' then raise exception 'G_PUBLICA_SEM_APROVACAO %',r; end if;
  perform pg_temp.tf_claims('A');
  set local role authenticated;
  r:=api.primeiro_compartilhamento_plano(caso,sid,gen_random_uuid(),true);
  reset role;
  if r->>'estado' is distinct from 'preparando' then raise exception 'G_PREPARAR %',r; end if;
  foreach item in array array[objetivo,segundo] loop
    select id into strict fonte from cadastro.objetivo_cuidado_versao where objetivo_id=item;
    if pg_temp.g_publicar('A',caso,item,1,fonte)#>>'{erro,codigo}' is distinct from 'conflito'
      then raise exception 'G_SEM_CARIMBO'; end if;
    r:=pg_temp.g_chamar('A','aprovar_objetivo_plano_privado','api.aprovar_objetivo_plano',
      jsonb_build_object('registro_id',fonte));
    if r->>'ok' is distinct from 'true' then raise exception 'G_APROVAR %',r;end if;
    if pg_temp.g_publicar('S',caso,item,1,fonte)#>>'{erro,codigo}' is distinct from 'sem_permissao'
      then raise exception 'G_SEM_ALCADA'; end if;
    r:=pg_temp.g_publicar('A',caso,item,1,fonte);
    if r->>'ok' is distinct from 'true' then raise exception 'G_PUBLICAR %',r;end if;
    if pg_temp.g_publicar('A',caso,item,1,fonte)#>>'{erro,codigo}' is distinct from 'conflito'
      then raise exception 'G_VERSAO_ANTIGA';end if;
  end loop;
  if (select count(*) from cadastro.objetivo_cuidado_versao v join cadastro.objetivo_cuidado_aprovacao a
      on a.id=v.publicado_da_aprovacao_id where v.visibilidade='publica' and v.objetivo_id in (objetivo,segundo))<>2
    or (select count(*) from auditoria.evento where acao='api.publicar_primeiro_compartilhamento_plano'
      and objeto_id=caso and resultado='permitido')<>1 then raise exception 'G_DUPLICOU_AVISO_OU_SEM_ORIGEM';end if;
  r:=pg_temp.g_publicar('A',caso,segundo,2,null,'interna');
  if r->>'ok' is distinct from 'true' then raise exception 'G_REVISAR %',r;end if;
  select id into strict fonte from cadastro.objetivo_cuidado_versao where objetivo_id=segundo and versao=3;
  perform pg_temp.g_chamar('A','aprovar_objetivo_plano_privado','api.aprovar_objetivo_plano',
      jsonb_build_object('registro_id',fonte));
  if pg_temp.g_publicar('A',caso,objetivo,2,fonte)->>'ok'='true' then raise exception 'G_TROCA_DE_META';end if;
  r:=pg_temp.g_publicar('A',caso,segundo,3,fonte);
  if r->>'ok' is distinct from 'true' then raise exception 'G_REPUBLICAR %',r;end if;
  raise notice 'PUBLICACAO_APROVADA_VARIAS_METAS_OK';

  r:=pg_temp.g_chamar('A','tarefa_barreira_composicao','api.reservar_tarefa_cuidado',
    jsonb_build_object('operacao','api.reservar_tarefa_cuidado','epoca',1,'reserva_id',reserva,
      'paciente_id',caso,'tarefa_id',tarefa,'versao_esperada',0),false);
  if r#>>'{dados,estado}' is distinct from 'aberta' then raise exception 'G_RESERVA %',r; end if;
  e:=jsonb_build_object('paciente_id',caso,'tarefa_id',tarefa,'registro_id',reg,'versao_esperada',0,
    'reserva_id',reserva,'geracao_reserva',1,'chave_idempotencia','g-'||gen_random_uuid(),
    'digest_idempotencia',repeat('c',43),'conteudo',pg_temp.tf_env(),
    'aad',jsonb_build_object('tabela','cadastro.tarefa_cuidado_versao','paciente_id',caso,
    'tarefa_id',tarefa,'registro_id',reg,'versao',1,'campo','conteudo','formato',1));
  r:=pg_temp.g_chamar('A','tarefa_cuidado_privado','api.gravar_tarefa_cuidado',e||jsonb_build_object('objetivo_id',externo));
  if r#>>'{erro,codigo}' is distinct from 'conflito' or exists(select from cadastro.tarefa_cuidado where id=tarefa)
    then raise exception 'G_TAREFA_OUTRO_CASO %',r;end if;
  r:=pg_temp.g_chamar('A','tarefa_cuidado_privado','api.gravar_tarefa_cuidado',e||jsonb_build_object('objetivo_id',objetivo));
  if r->>'ok' is distinct from 'true' or not exists(select from cadastro.tarefa_cuidado_versao
    where tarefa_id=tarefa and objetivo_id=objetivo) then raise exception 'G_TAREFA_MESMO_CASO %',r;end if;
  raise notice 'TAREFA_VINCULO_MESMO_CASO_OK';
  insert into cadastro.tarefa_cuidado_versao(id,tarefa_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id)
    select gen_random_uuid(),tarefa,n,n-1,pg_temp.tf_env(),admin from generate_series(2,22) n;
  e:=jsonb_build_object('paciente_id',caso,'historico_tarefa_id',tarefa);
  r:=pg_temp.g_chamar('P','ler_tarefas_cuidado_privado','api.ler_tarefas_cuidado',e);
  if jsonb_array_length(r->'dados') is distinct from 20 or r#>>'{dados,0,versao}' is distinct from '22'
    or r#>>'{dados,19,versao}' is distinct from '3' then raise exception 'G_HISTORICO %',r->'erro';end if;
  r:=pg_temp.g_chamar('A','ler_tarefas_cuidado_privado','api.ler_tarefas_cuidado',e||jsonb_build_object('paciente_id',outro));
  if r->'dados' is distinct from '[]'::jsonb then raise exception 'G_HISTORICO_OUTRO_CASO';end if;
  if exists (select from unnest(array['M','S','F']) u where coalesce(
    pg_temp.g_chamar(u,'ler_tarefas_cuidado_privado','api.ler_tarefas_cuidado',e)->>'ok','')<>'false')
    then raise exception 'G_HISTORICO_SEM_ACESSO';end if;
  r:=pg_temp.g_chamar('A','ler_tarefas_cuidado_privado','api.ler_tarefas_cuidado',e||'{"autorizacao_somente":true}'::jsonb);
  if r->>'ok' is distinct from 'false' then raise exception 'G_HISTORICO_MISTO';end if;
  raise notice 'HISTORICO_EQUIPE_AUTORIZADA_OK';
end $$;
rollback;
