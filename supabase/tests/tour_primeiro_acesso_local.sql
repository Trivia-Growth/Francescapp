\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261211100000_tour_primeiro_acesso.sql

-- A cadeia desta fixture não instala o perfil Financeiro (J7); só a restrição de perfil é
-- reproduzida aqui para provar o tour dele.
alter table public.usuario drop constraint usuario_perfil_check;
alter table public.usuario add constraint usuario_perfil_check
  check (perfil in ('administrador', 'profissional', 'familia', 'financeiro'));

-- J13 (FR-111): o tour é lembrado por pessoa; o servidor escolhe o tour; sessão, perfil ativo e
-- primeira marca valem. Dados fictícios.
begin;
create function pg_temp.tour(ator uuid, sid uuid, acao text default null, sessao_jwt uuid default null)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform public.acessos_claims_fixture(ator, coalesce(sessao_jwt, sid), 'password');
  set local role authenticated;
  r := api.tour_primeiro_acesso(sid, gen_random_uuid(), acao);
  reset role;
  return r;
end $$;

create function pg_temp.versao_caso(caso uuid, versao integer, situacao text, responsavel uuid)
returns void language plpgsql as $$
declare aud uuid := gen_random_uuid(); admin constant uuid := '11000000-0000-4000-8000-000000000001';
begin
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (aud, admin, 'fixture.tour', 'paciente', caso, 'permitido', gen_random_uuid());
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), caso, versao, situacao, responsavel, aud, admin);
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  prof uuid; sid_prof uuid;
  cm uuid; sid_cm uuid;
  outro_cm constant uuid := gen_random_uuid();
  familiar constant uuid := gen_random_uuid();
  sid_fam constant uuid := gen_random_uuid();
  fin constant uuid := gen_random_uuid();
  sid_fin constant uuid := gen_random_uuid();
  r jsonb;
  assinatura constant text := 'api.tour_primeiro_acesso(uuid,uuid,text)';
begin
  select usuario_id, sid into strict prof, sid_prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id, sid into strict cm, sid_cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';

  -- Fronteira: só o papel autenticado chama a RPC; a tabela não é lida nem escrita direto.
  if has_function_privilege('anon', assinatura, 'execute')
    or has_function_privilege('service_role', assinatura, 'execute')
    or not has_function_privilege('authenticated', assinatura, 'execute')
    or has_table_privilege('authenticated', 'identidade.preferencia_usuario', 'select,insert,update,delete')
    or has_table_privilege('anon', 'identidade.preferencia_usuario', 'select,insert,update,delete')
    or has_table_privilege('service_role', 'identidade.preferencia_usuario', 'select,insert,update,delete')
    or has_table_privilege('ffcmapp_tour_owner', 'identidade.preferencia_usuario', 'update')
    or has_table_privilege('ffcmapp_tour_owner', 'identidade.preferencia_usuario', 'delete')
    or has_column_privilege('ffcmapp_tour_owner', 'public.usuario', 'ativo', 'update')
  then raise exception 'TOUR_GRANTS_AMPLOS'; end if;

  -- Interruptor desligado (padrão): lê como inativo e recusa a gravação.
  if (select valor from identidade.configuracao_sistema where chave = 'ffcm.tour.ativo') <> 'false'::jsonb
    then raise exception 'TOUR_NASCE_LIGADO'; end if;
  r := pg_temp.tour(admin, sid_admin);
  if r is distinct from '{"ativo":false,"tour":"administrador","estado":null}'::jsonb then raise exception 'DESLIGADO_LE: %', r; end if;
  if pg_temp.tour(admin, sid_admin, 'concluir')#>>'{erro,codigo}' is distinct from 'nao_encontrado'
    or exists (select 1 from identidade.preferencia_usuario) then raise exception 'DESLIGADO_GRAVOU'; end if;
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.tour.ativo';

  -- Administradora: nunca viu, conclui, e a segunda marca não sobrescreve a primeira.
  r := pg_temp.tour(admin, sid_admin);
  if r is distinct from '{"ativo":true,"tour":"administrador","estado":null}'::jsonb then raise exception 'ADMIN_INICIAL: %', r; end if;
  r := pg_temp.tour(admin, sid_admin, 'concluir');
  if r->>'estado' is distinct from 'concluido' then raise exception 'ADMIN_CONCLUIR: %', r; end if;
  r := pg_temp.tour(admin, sid_admin, 'pular');
  if r->>'estado' is distinct from 'concluido' then raise exception 'PRIMEIRA_MARCA_SOBRESCRITA: %', r; end if;
  if pg_temp.tour(admin, sid_admin)->>'estado' is distinct from 'concluido' then raise exception 'ADMIN_NAO_LEMBRADO'; end if;
  if (select count(*) from auditoria.evento where ator_usuario_id = admin and acao = 'api.tour_primeiro_acesso'
    and resultado = 'permitido') <> 1 then raise exception 'AUDITORIA_UMA_VEZ'; end if;

  -- Profissional comum: tour próprio, independente do da Administradora.
  r := pg_temp.tour(prof, sid_prof);
  if r is distinct from '{"ativo":true,"tour":"profissional","estado":null}'::jsonb then raise exception 'PROF_INICIAL: %', r; end if;
  -- Case Manager sem caso sob responsabilidade ainda é o tour do profissional.
  if pg_temp.tour(cm, sid_cm)->>'tour' is distinct from 'profissional' then raise exception 'CM_SEM_CASO'; end if;
  perform pg_temp.versao_caso(caso, 1, 'ativo', cm);
  r := pg_temp.tour(cm, sid_cm);
  if r is distinct from '{"ativo":true,"tour":"case_manager","estado":null}'::jsonb then raise exception 'CM_COM_CASO: %', r; end if;
  r := pg_temp.tour(cm, sid_cm, 'pular');
  if r->>'estado' is distinct from 'pulado' then raise exception 'CM_PULAR: %', r; end if;
  -- A marca do CM não vaza para o profissional comum nem o contrário.
  if pg_temp.tour(prof, sid_prof)->>'estado' is not null then raise exception 'MARCA_VAZOU_PARA_OUTRA_PESSOA'; end if;
  -- Responsabilidade transferida: deixa de ser o tour do CM (a leitura segue a última versão).
  perform pg_temp.versao_caso(caso, 2, 'ativo', prof);
  r := pg_temp.tour(cm, sid_cm);
  if r is distinct from '{"ativo":true,"tour":"profissional","estado":null}'::jsonb then raise exception 'CM_TRANSFERIDO: %', r; end if;
  -- Caso encerrado não torna ninguém Case Manager.
  perform pg_temp.versao_caso(caso, 3, 'encerrado', prof);
  if pg_temp.tour(prof, sid_prof)->>'tour' is distinct from 'profissional' then raise exception 'ENCERRADO_VIROU_CM'; end if;

  -- Família e Financeiro.
  insert into auth.users(id, email) values (familiar, 'tour-familia@example.test'), (fin, 'tour-fin@example.test');
  insert into public.usuario(id, perfil) values (familiar, 'familia'), (fin, 'financeiro');
  insert into auth.sessions values (sid_fam, familiar, null), (sid_fin, fin, null);
  if pg_temp.tour(familiar, sid_fam)->>'tour' is distinct from 'familia'
    or pg_temp.tour(fin, sid_fin)->>'tour' is distinct from 'financeiro' then raise exception 'TOUR_POR_PERFIL'; end if;
  r := pg_temp.tour(familiar, sid_fam, 'concluir');
  if r->>'estado' is distinct from 'concluido' then raise exception 'FAMILIA_CONCLUIR: %', r; end if;
  -- "Outro aparelho": nova sessão da mesma pessoa continua vendo a marca.
  insert into auth.sessions values (gen_random_uuid(), familiar, null);
  if pg_temp.tour(familiar, (select id from auth.sessions where user_id = familiar order by id desc limit 1))->>'estado'
    is distinct from 'concluido' then raise exception 'OUTRO_APARELHO'; end if;
  if pg_temp.tour(fin, sid_fin)->>'estado' is not null then raise exception 'FIN_VAZADO'; end if;

  -- Negativas: entrada, sessão de outra pessoa, sessão sem JWT, sessão revogada, conta inativa.
  if pg_temp.tour(admin, sid_admin, 'apagar')#>>'{erro,codigo}' is distinct from 'entrada_invalida'
    then raise exception 'ACAO_INVALIDA_ACEITA'; end if;
  if pg_temp.tour(fin, sid_fin, 'concluir', sid_fam)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    or pg_temp.tour(fin, sid_fam)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    then raise exception 'SESSAO_ALHEIA_ACEITA'; end if;
  perform set_config('request.jwt.claims', '', true);
  set local role authenticated;
  r := api.tour_primeiro_acesso(sid_fin, gen_random_uuid(), 'concluir');
  reset role;
  if r#>>'{erro,codigo}' is distinct from 'nao_autenticado' then raise exception 'SEM_JWT_ACEITO: %', r; end if;
  if pg_temp.tour(fin, sid_fin)->>'estado' is not null then raise exception 'NEGATIVA_GRAVOU'; end if;
  update public.usuario set ativo = false where id = fin;
  if pg_temp.tour(fin, sid_fin, 'concluir')#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'CONTA_INATIVA_ACEITA'; end if;
  update public.usuario set ativo = true where id = fin;
  delete from auth.sessions where id = sid_fin;
  if pg_temp.tour(fin, sid_fin, 'concluir')#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    then raise exception 'SESSAO_REVOGADA_ACEITA'; end if;
  if exists (select 1 from identidade.preferencia_usuario where usuario_id = fin)
    then raise exception 'NEGATIVAS_GRAVARAM'; end if;
  if not exists (select 1 from auditoria.evento where acao = 'api.tour_primeiro_acesso' and resultado = 'negado')
    then raise exception 'NEGATIVA_SEM_AUDITORIA'; end if;

  -- Acesso direto pelo papel autenticado é recusado.
  set local role authenticated;
  begin
    perform 1 from identidade.preferencia_usuario;
    raise exception 'LEITURA_DIRETA_ACEITA';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;
rollback;
