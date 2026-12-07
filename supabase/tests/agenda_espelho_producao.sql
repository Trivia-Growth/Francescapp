\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

create function pg_temp.espelho_passo() returns jsonb language plpgsql as $$
declare j jsonb;
begin
  set local role ffcmapp_agenda_espelho_executor;
  j := operacao.agenda_espelho_proximo();
  if j is not null then
    perform operacao.agenda_espelho_confirmar(j, case when j->>'acao' = 'criar_agenda'
      then (j->>'usuario') || '@group.calendar.google.example.test' end);
  end if;
  reset role;
  return j;
end $$;

create function pg_temp.espelho_esvaziar() returns jsonb language plpgsql as $$
declare itens jsonb := '[]'; j jsonb;
begin
  for n in 1..40 loop
    j := pg_temp.espelho_passo();
    if j is null then return itens; end if;
    itens := itens || jsonb_build_array(j);
  end loop;
  raise exception 'FILA_NAO_DRENOU';
end $$;

do $$
<<do_prova>>
declare
  admin uuid; sessao uuid; prof uuid; sessao_prof uuid; substituto uuid; concessao uuid;
  caso_a uuid := '7f300000-0000-4000-8000-000000000001';
  caso_b uuid := '7f300000-0000-4000-8000-000000000002';
  visita uuid := gen_random_uuid(); outro uuid := gen_random_uuid(); historico uuid := gen_random_uuid();
  escala uuid := gen_random_uuid(); em_curso uuid := gen_random_uuid();
  envelope jsonb := pg_temp.tf_env();
  inicio timestamptz := clock_timestamp() + interval '1 day';
  j jsonb; h jsonb; geracao bigint; p text; tentativa uuid := gen_random_uuid();
begin
  select id,sid into admin,sessao from tf_ator where rotulo = 'A';
  select id,sid into prof,sessao_prof from tf_ator where rotulo = 'P';
  select id into substituto from tf_ator where rotulo = 'C';
  select id into concessao from identidade.concessao_equipe where usuario_id = prof;
  update identidade.concessao_equipe set metodo = 'interno', subject_google = null where id = concessao;
  insert into identidade.acesso_gerenciado (operacao_id, usuario_id, nome_cifrado, email_cifrado, motivo_cifrado,
    email_hmac, funcao, metodo, estado, concessao_id, criado_por_usuario_id, chave_idempotencia, digest_idempotencia)
  values (concessao, prof, envelope, envelope, envelope, md5('prof-senha'), 'profissional', 'interno',
    'ativo', concessao, admin, 'fixture', 'fixture');

  -- Emula itens que existiam antes da instalação dos gatilhos, sem dados reais.
  set local session_replication_role = replica;
  insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),caso_b,prof,admin,envelope);
  insert into cadastro.compromisso_caso (id,paciente_id,criado_por_usuario_id)
    values (visita,caso_a,admin),(outro,caso_b,admin),(historico,caso_a,admin);
  insert into cadastro.compromisso_caso_versao (id,compromisso_id,paciente_id,versao,tipo,
    profissional_usuario_id,inicio,fim,modalidade,audiencia,situacao,autor_usuario_id)
  values
    (gen_random_uuid(),visita,caso_a,1,'visita',prof,inicio,inicio + interval '1 hour','presencial','equipe','previsto',admin),
    (gen_random_uuid(),outro,caso_b,1,'consulta',prof,inicio,inicio + interval '1 hour','online','equipe','previsto',admin),
    (gen_random_uuid(),historico,caso_a,1,'visita',prof,inicio - interval '3 days',inicio - interval '2 days','telefone','equipe','previsto',admin);
  insert into cadastro.turno_escala_versao (escala_id,versao,paciente_id,profissional_previsto_usuario_id,
    inicio_previsto,fim_previsto,tipo,autor_usuario_id)
  values (escala,1,caso_a,prof,inicio,inicio + interval '8 hours','previsto',admin),
    (em_curso,1,caso_b,prof,clock_timestamp() - interval '1 hour',clock_timestamp() + interval '1 hour','previsto',admin);
  set local session_replication_role = origin;

  foreach p in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(p, 'operacao.agenda_espelho_item', 'SELECT,INSERT,UPDATE,DELETE')
      or has_table_privilege(p, 'identidade.agenda_espelho_conta', 'SELECT')
      or has_function_privilege(p,'operacao.agenda_espelho_proximo()','EXECUTE')
      or has_function_privilege(p,'identidade.agenda_espelho_ler_token()','EXECUTE')
      or has_function_privilege(p,'identidade.agenda_espelho_registrar_state(uuid,uuid,text,text)','EXECUTE') then
      raise exception 'ESPELHO_GRANTS';
    end if;
  end loop;
  set local role authenticated;
  begin
    perform count(*) from operacao.agenda_espelho_profissional;
    raise exception 'ESPELHO_LEITURA_DIRETA';
  exception when insufficient_privilege then null;
  end;
  reset role;

  if has_function_privilege('ffcmapp_agenda_espelho_oauth_executor','operacao.agenda_espelho_proximo()','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_espelho_oauth_executor','operacao.agenda_espelho_marcar_envio(uuid,uuid)','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_espelho_oauth_executor','operacao.agenda_espelho_observar_acl(uuid,uuid)','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_espelho_oauth_executor','operacao.agenda_espelho_concluir_retirada_acl(uuid,uuid)','EXECUTE')
    or has_table_privilege('ffcmapp_agenda_espelho_executor','operacao.agenda_espelho_criacao_abandonada','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('ffcmapp_agenda_espelho_executor','operacao.agenda_espelho_retirada_acl','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('ffcmapp_agenda_espelho_oauth_executor','identidade.agenda_espelho_ler_token()','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_espelho_oauth_executor','identidade.agenda_espelho_guardar_token(text)','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_espelho_executor','identidade.agenda_espelho_guardar_token(text)','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_espelho_executor','identidade.agenda_espelho_registrar_state(uuid,uuid,text,text)','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_espelho_executor','identidade.agenda_espelho_salvar_conta(uuid,uuid,bigint,text,text,text)','EXECUTE')
    or has_table_privilege('ffcmapp_agenda_espelho_executor','operacao.agenda_espelho_mutacao','SELECT,INSERT,UPDATE,DELETE')
    or has_column_privilege('ffcmapp_agenda_espelho_executor','vault.decrypted_secrets','decrypted_secret','SELECT')
    or has_column_privilege('ffcmapp_agenda_espelho_oauth_executor','vault.decrypted_secrets','decrypted_secret','SELECT') then
    raise exception 'ESPELHO_GRANTS_CRUZADOS';
  end if;

  update identidade.configuracao_sistema set valor='true' where chave='ffcm.agenda_google.espelho_ativo';
  set local role ffcmapp_agenda_espelho_oauth_executor;
  begin
    perform identidade.agenda_espelho_registrar_state(prof,sessao_prof,repeat('a',64),'ficticio');
    raise exception 'ESPELHO_PROF_CONECTOU';
  exception when insufficient_privilege then null;
  end;
  perform identidade.agenda_espelho_registrar_state(admin,sessao,repeat('b',64),'ficticio');
  begin
    perform identidade.agenda_espelho_consumir_state(admin,sessao_prof,repeat('b',64));
    raise exception 'ESPELHO_SESSAO_ALHEIA';
  exception when insufficient_privilege then null;
  end;
  j := identidade.agenda_espelho_consumir_state(admin,sessao,repeat('b',64));
  if j->>'selado' is distinct from 'ficticio'
    or identidade.agenda_espelho_consumir_state(admin,sessao,repeat('b',64)) is not null then
    raise exception 'ESPELHO_STATE';
  end if;
  geracao := (j->>'geracao')::bigint;
  perform identidade.agenda_espelho_salvar_conta(admin,sessao,geracao,'subject-ficticio','agenda@example.test','credencial-ficticia');
  if identidade.agenda_espelho_status(admin,sessao)->>'conectada' is distinct from 'true' then raise exception 'ESPELHO_STATUS'; end if;
  begin
    perform identidade.agenda_espelho_salvar_conta(admin,sessao,geracao,'subject-ficticio','agenda@example.test','credencial-indevida');
    raise exception 'ESPELHO_REPLAY_GRAVOU';
  exception when insufficient_privilege then null;
  end;
  perform identidade.agenda_espelho_registrar_state(admin,sessao,repeat('c',64),'ficticio');
  j := identidade.agenda_espelho_consumir_state(admin,sessao,repeat('c',64));
  geracao := (j->>'geracao')::bigint;
  begin
    perform identidade.agenda_espelho_salvar_conta(admin,sessao,geracao,'subject-diferente','agenda@example.test','credencial-indevida');
    raise exception 'ESPELHO_TROCOU_SUBJECT';
  exception when insufficient_privilege then null;
  end;
  perform identidade.agenda_espelho_salvar_conta(admin,sessao,geracao,'subject-ficticio','agenda@example.test','credencial-renovada');
  reset role;
  set local role ffcmapp_agenda_espelho_executor;
  if identidade.agenda_espelho_ler_token()->>'refresh' is distinct from 'credencial-renovada' then
    raise exception 'ESPELHO_VAULT';
  end if;
  reset role;
  raise notice 'AGENDA_ESPELHO_AUTORIZACAO_OK';

  -- Só uma provisão inicial pode ser isolada. A marca antiga é preservada.
  set local role ffcmapp_agenda_espelho_executor;
  perform operacao.agenda_espelho_reservar(prof,tentativa,'{"acao":"criar_agenda"}');
  perform operacao.agenda_espelho_marcar_envio(prof,tentativa);
  j := operacao.agenda_espelho_proximo();
  if j->>'acao' is distinct from 'reconciliar_agenda' or j->>'pode_abandonar' is distinct from 'true' then
    raise exception 'ESPELHO_PROVISAO_INICIAL_NAO_ISOLAVEL';
  end if;
  perform operacao.agenda_espelho_confirmar(j || '{"acao":"abandonar_criacao"}',null);
  reset role;
  if not exists (select 1 from operacao.agenda_espelho_criacao_abandonada a
      where a.usuario_id=prof and a.tentativa=do_prova.tentativa)
    or exists (select 1 from operacao.agenda_espelho_mutacao m where m.usuario_id=prof) then
    raise exception 'ESPELHO_PROVISAO_MARCA_PERDIDA';
  end if;
  tentativa := gen_random_uuid();
  set local role ffcmapp_agenda_espelho_executor;
  perform operacao.agenda_espelho_reservar(prof,tentativa,'{"acao":"criar_agenda"}');
  perform operacao.agenda_espelho_marcar_envio(prof,tentativa);
  j := operacao.agenda_espelho_proximo();
  if j->>'acao' is distinct from 'reconciliar_agenda' or j->>'pode_abandonar' is distinct from 'false' then
    raise exception 'ESPELHO_PROVISAO_SUBSTITUIU_SEGUNDA_GERACAO';
  end if;
  -- A geração atual foi confirmada pelo provedor fictício.
  perform operacao.agenda_espelho_confirmar(j, 'nova-provisao@example.test');
  reset role;
  raise notice 'AGENDA_ESPELHO_PROVISAO_ISOLADA_OK';

  h := pg_temp.espelho_esvaziar();
  if not h @> jsonb_build_array(
    jsonb_build_object('acao','enviar','item',visita,'usuario',prof,'origem','compromisso'),
    jsonb_build_object('acao','enviar','item',escala,'usuario',prof,'origem','turno'),
    jsonb_build_object('acao','enviar','item',em_curso,'usuario',prof,'origem','turno'),
    jsonb_build_object('acao','compartilhar','usuario',prof,'concessao',concessao))
    or h @> jsonb_build_array(jsonb_build_object('item',historico))
    or not h @> jsonb_build_array(jsonb_build_object('acao','compartilhar','usuario',substituto))
    or h @> jsonb_build_array(jsonb_build_object('acao','enviar','usuario',substituto)) then
    raise exception 'ESPELHO_CARGA';
  end if;

  set local role ffcmapp_agenda_espelho_executor;
  perform operacao.agenda_espelho_reservar(prof,tentativa,jsonb_build_object(
    'acao','enviar','origem','compromisso','item',visita,'versao',1));
  reset role;
  insert into cadastro.turno_escala_versao (escala_id,versao,anterior,paciente_id,profissional_previsto_usuario_id,
    profissional_assumiu_usuario_id,inicio_previsto,fim_previsto,tipo,motivo_cifrado,autor_usuario_id)
  values (escala,2,1,caso_a,prof,substituto,inicio,inicio + interval '8 hours','substituicao',envelope,admin);
  insert into cadastro.compromisso_caso_versao (id,compromisso_id,paciente_id,versao,tipo,
    profissional_usuario_id,inicio,fim,modalidade,audiencia,situacao,autor_usuario_id)
  values (gen_random_uuid(),visita,caso_a,2,'visita',prof,inicio,inicio + interval '2 hours','presencial','equipe','previsto',admin);
  h := pg_temp.espelho_esvaziar();
  if not h @> jsonb_build_array(
    jsonb_build_object('acao','preparar','usuario',prof),
    jsonb_build_object('acao','remover','item',escala,'usuario',prof),
    jsonb_build_object('acao','enviar','item',escala,'usuario',substituto,'versao',2),
    jsonb_build_object('acao','enviar','item',visita,'usuario',prof,'versao',2))
  then raise exception 'ESPELHO_VERSOES'; end if;
  insert into cadastro.turno_escala_versao (escala_id,versao,anterior,paciente_id,profissional_previsto_usuario_id,
    profissional_assumiu_usuario_id,inicio_previsto,fim_previsto,tipo,motivo_cifrado,autor_usuario_id)
  values (escala,3,2,caso_a,prof,prof,inicio,inicio + interval '8 hours','cobertura',envelope,admin);
  h := pg_temp.espelho_esvaziar();
  if not h @> jsonb_build_array(jsonb_build_object('acao','remover','item',escala,'usuario',substituto),
    jsonb_build_object('acao','enviar','item',escala,'usuario',prof,'versao',3)) then
    raise exception 'ESPELHO_COBERTURA';
  end if;

  -- A Edge confirmou o início, mas o prazo esgotou antes de chamar o transporte.
  set local role ffcmapp_agenda_espelho_executor;
  perform operacao.agenda_espelho_reservar(prof,tentativa,jsonb_build_object('acao','compartilhar',
    'usuario',prof,'concessao',concessao,'email',envelope));
  perform operacao.agenda_espelho_marcar_envio(prof,tentativa);
  perform operacao.agenda_espelho_falhar(prof,'prazo_antes_envio',true);
  reset role;
  if exists (select 1 from operacao.agenda_espelho_mutacao where usuario_id=prof)
    or not exists (select 1 from operacao.agenda_espelho_profissional
      where usuario_id=prof and ultimo_resultado='prazo_antes_envio' and pendente_em > clock_timestamp()) then
    raise exception 'ESPELHO_PRAZO_NAO_LIBEROU_RECUPERACAO';
  end if;
  -- A recuperação usa a elegibilidade atual, depois da divergência na concessão.
  update identidade.acesso_gerenciado set concessao_id=null where usuario_id=prof;
  h := pg_temp.espelho_esvaziar();
  if h @> jsonb_build_array(jsonb_build_object('acao','compartilhar','usuario',prof))
    or (select concessao_compartilhada from operacao.agenda_espelho_profissional where usuario_id=prof) is not null then
    raise exception 'ESPELHO_CONCESSAO_INTERNA_DIVERGENTE';
  end if;
  update identidade.acesso_gerenciado set concessao_id=concessao where usuario_id=prof;
  update operacao.agenda_espelho_profissional set pendente_em=clock_timestamp() where usuario_id=prof;
  perform pg_temp.espelho_esvaziar();
  raise notice 'AGENDA_ESPELHO_PRAZO_SEM_ENVIO_OK';
  raise notice 'AGENDA_ESPELHO_FILA_OK';

  set local role ffcmapp_agenda_espelho_executor;
  perform operacao.agenda_espelho_reservar(prof,tentativa,jsonb_build_object('acao','compartilhar',
    'usuario',prof,'concessao',concessao,'email',envelope));
  perform operacao.agenda_espelho_marcar_envio(prof,tentativa);
  reset role;
  update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id=admin,
    motivo_revogacao_cifrado=envelope where usuario_id=prof and paciente_id=caso_a;
  set local role ffcmapp_agenda_espelho_executor;
  j := operacao.agenda_espelho_proximo();
  if j->>'acao' is distinct from 'reconciliar_acl' or j->>'usuario' is distinct from prof::text then
    raise exception 'ESPELHO_LIMPOU_ANTES_DE_RECONCILIAR';
  end if;
  perform operacao.agenda_espelho_falhar(prof,'resultado_incerto');
  reset role;
  if not exists (select 1 from operacao.agenda_espelho_mutacao m where m.usuario_id=prof and m.tentativa=do_prova.tentativa)
    or not exists (select 1 from operacao.agenda_espelho_profissional
      where usuario_id=prof and revogacao_desde is not null and ultimo_resultado='resultado_incerto')
    or pg_temp.espelho_passo() is not null then
    raise exception 'ESPELHO_INDETERMINACAO_PERDIDA';
  end if;
  update operacao.agenda_espelho_profissional set pendente_em=clock_timestamp() where usuario_id=prof;
  set local role ffcmapp_agenda_espelho_executor;
  j := operacao.agenda_espelho_proximo();
  perform operacao.agenda_espelho_observar_acl(prof,tentativa);
  perform operacao.agenda_espelho_confirmar(j,null);
  j := operacao.agenda_espelho_proximo();
  if j->>'acao' is distinct from 'remover' or (j->>'item')::uuid not in (visita, escala) then
    raise exception 'ESPELHO_LIMPEZA_SELETIVA';
  end if;
  perform operacao.agenda_espelho_falhar(prof);
  reset role;
  if pg_temp.espelho_passo() is not null
    or (select concessao_compartilhada from operacao.agenda_espelho_profissional where usuario_id=prof) is not null then
    raise exception 'ESPELHO_REABRIU_EM_FALHA';
  end if;
  update operacao.agenda_espelho_profissional set pendente_em=clock_timestamp() where usuario_id=prof;
  h := pg_temp.espelho_esvaziar();
  if h->0->>'acao' is distinct from 'remover' or h->1->>'acao' is distinct from 'remover'
    or h->2->>'acao' is distinct from 'compartilhar'
    or not exists (select 1 from operacao.agenda_espelho_item where item_id=outro and usuario_id=prof) then
    raise exception 'ESPELHO_RESTAUROU_SEM_LIMPAR';
  end if;

  insert into cadastro.compromisso_caso_versao (id,compromisso_id,paciente_id,versao,tipo,
    profissional_usuario_id,inicio,fim,modalidade,audiencia,situacao,autor_usuario_id)
  values (gen_random_uuid(),outro,caso_b,2,'consulta',prof,inicio,inicio + interval '1 hour','online','equipe','cancelado',admin);
  h := pg_temp.espelho_esvaziar();
  if not h @> jsonb_build_array(jsonb_build_object('acao','remover','item',outro,'usuario',prof)) then
    raise exception 'ESPELHO_CANCELAMENTO';
  end if;

  update identidade.acesso_gerenciado set estado='revogado' where usuario_id=prof;
  update public.usuario set ativo=false where id=prof;
  h := pg_temp.espelho_esvaziar();
  if h->0->>'acao' is distinct from 'suspender'
    or h @> jsonb_build_array(jsonb_build_object('acao','compartilhar','usuario',prof))
    or (select concessao_compartilhada from operacao.agenda_espelho_profissional where usuario_id=prof) is not null then
    raise exception 'ESPELHO_REVOGACAO_CONTA';
  end if;
  raise notice 'AGENDA_ESPELHO_REVOGACAO_OK';
end $$;

rollback;

-- Prova por duas conexões no mesmo PostgreSQL descartável. Uma Edge em voo detém a fila
-- e a revogação concorrente precisa esperar a confirmação da operação que já começou.
create extension if not exists dblink with schema extensions;
insert into auth.users (id,email,aud,role)
values ('7f000000-0000-4000-8000-0000000000ea','agenda-concorrencia@example.test','authenticated','authenticated');
insert into public.usuario (id,perfil)
values ('7f000000-0000-4000-8000-0000000000ea','profissional');
insert into operacao.agenda_espelho_profissional (usuario_id,suspender)
values ('7f000000-0000-4000-8000-0000000000ea',true);
select extensions.dblink_connect('agenda_espelho_voo','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');
select extensions.dblink_exec('agenda_espelho_voo','BEGIN');
select extensions.dblink_exec('agenda_espelho_voo','SET LOCAL ROLE ffcmapp_agenda_espelho_executor');
select extensions.dblink_connect('agenda_espelho_diario','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');
do $$
declare
  alvo_concorrente uuid := '7f000000-0000-4000-8000-0000000000ea';
  trabalho jsonb;
begin
  select resultado into trabalho from extensions.dblink('agenda_espelho_voo',
    'select operacao.agenda_espelho_proximo()') as r(resultado jsonb);
  if trabalho->>'acao' is distinct from 'suspender' or trabalho->>'usuario' is distinct from alvo_concorrente::text then
    raise exception 'ESPELHO_TRAVA_FIXTURE';
  end if;
  set local role ffcmapp_agenda_espelho_executor;
  if operacao.agenda_espelho_proximo() is not null then raise exception 'ESPELHO_DUPLA_RESERVA'; end if;
  reset role;
  begin
    set local lock_timeout = '250ms';
    update public.usuario set ativo=false where id=alvo_concorrente;
    raise exception 'ESPELHO_REVOGACAO_PASSOU_POR_ENVIO_EM_VOO';
  exception when lock_not_available then null;
  end;
  -- Simula commit da intenção em conexão independente, enquanto a primeira ainda detém a fila.
  perform extensions.dblink_exec('agenda_espelho_diario','BEGIN');
  perform extensions.dblink_exec('agenda_espelho_diario','SET LOCAL ROLE ffcmapp_agenda_espelho_executor');
  perform resultado from extensions.dblink('agenda_espelho_diario',format(
    'select operacao.agenda_espelho_reservar(%L,gen_random_uuid(),%L)', alvo_concorrente,
    jsonb_build_object('acao','criar_agenda'))) as registro(resultado text);
  perform extensions.dblink_exec('agenda_espelho_diario','COMMIT');
  perform extensions.dblink_exec('agenda_espelho_voo','ROLLBACK');
  if not exists (select 1 from operacao.agenda_espelho_mutacao where usuario_id=alvo_concorrente) then
    raise exception 'ESPELHO_INTENCAO_PERDIDA_APOS_ROLLBACK';
  end if;
  update public.usuario set ativo=false where id=alvo_concorrente;
  set local role ffcmapp_agenda_espelho_executor;
  trabalho := operacao.agenda_espelho_proximo();
  if trabalho->>'acao' is distinct from 'preparar' then raise exception 'ESPELHO_PREPARADA_NAO_RECUPEROU'; end if;
  perform operacao.agenda_espelho_confirmar(trabalho, null);
  trabalho := operacao.agenda_espelho_proximo();
  if trabalho->>'acao' is distinct from 'suspender' then raise exception 'ESPELHO_REVOGACAO_PERDIDA'; end if;
  perform operacao.agenda_espelho_confirmar(trabalho, null);
  trabalho := operacao.agenda_espelho_proximo();
  if trabalho->>'acao' is distinct from 'descansar' then raise exception 'ESPELHO_REABRIU'; end if;
  perform operacao.agenda_espelho_confirmar(trabalho, null);
  reset role;
  raise notice 'AGENDA_ESPELHO_CONCORRENCIA_OK';
end $$;
-- O diário confirma a observação em outra conexão antes de a transação de trabalho cair.
update operacao.agenda_espelho_profissional set pendente_em=clock_timestamp()
where usuario_id='7f000000-0000-4000-8000-0000000000ea';
set role ffcmapp_agenda_espelho_executor;
select operacao.agenda_espelho_reservar('7f000000-0000-4000-8000-0000000000ea',
  '7f000000-0000-4000-8000-0000000000eb', '{"acao":"compartilhar"}');
select operacao.agenda_espelho_marcar_envio('7f000000-0000-4000-8000-0000000000ea',
  '7f000000-0000-4000-8000-0000000000eb');
reset role;
select extensions.dblink_exec('agenda_espelho_voo','BEGIN');
select extensions.dblink_exec('agenda_espelho_voo','SET LOCAL ROLE ffcmapp_agenda_espelho_executor');
do $$
declare
  usuario_ficticio uuid := '7f000000-0000-4000-8000-0000000000ea';
  tentativa_ficticia uuid := '7f000000-0000-4000-8000-0000000000eb';
  resposta jsonb;
begin
  select resultado into resposta from extensions.dblink('agenda_espelho_voo',
    'select operacao.agenda_espelho_proximo()') as r(resultado jsonb);
  if resposta->>'acao' is distinct from 'reconciliar_acl' then raise exception 'ESPELHO_DIARIO_ACL_FIXTURE'; end if;
  perform extensions.dblink_exec('agenda_espelho_diario','BEGIN');
  perform extensions.dblink_exec('agenda_espelho_diario','SET LOCAL ROLE ffcmapp_agenda_espelho_executor');
  perform resultado from extensions.dblink('agenda_espelho_diario',format(
    'select operacao.agenda_espelho_observar_acl(%L,%L)', usuario_ficticio, tentativa_ficticia)) as registro(resultado text);
  perform resultado from extensions.dblink('agenda_espelho_diario',format(
    'select operacao.agenda_espelho_iniciar_retirada_acl(%L,gen_random_uuid())', usuario_ficticio)) as registro(resultado text);
  perform extensions.dblink_exec('agenda_espelho_diario','COMMIT');
  perform extensions.dblink_exec('agenda_espelho_voo','ROLLBACK');
  if not exists (select 1 from operacao.agenda_espelho_mutacao m where m.tentativa=tentativa_ficticia and m.observada)
  then raise exception 'ESPELHO_OBSERVACAO_PERDIDA'; end if;
  set local role ffcmapp_agenda_espelho_executor;
  resposta := operacao.agenda_espelho_proximo();
  if resposta->>'observada' is distinct from 'true' or resposta->>'retirada_incerta' is distinct from 'true'
  then raise exception 'ESPELHO_DIARIO_PERDIDO'; end if;
  begin
    perform operacao.agenda_espelho_confirmar(resposta,null);
    raise exception 'ESPELHO_CONFIRMACAO_SEM_PROVA';
  exception when invalid_parameter_value then null;
  end;
  reset role;
  raise notice 'AGENDA_ESPELHO_OBSERVACAO_DURAVEL_OK';
end $$;
select extensions.dblink_disconnect('agenda_espelho_voo');
select extensions.dblink_disconnect('agenda_espelho_diario');
delete from operacao.agenda_espelho_retirada_acl where usuario_id='7f000000-0000-4000-8000-0000000000ea';
delete from operacao.agenda_espelho_mutacao where usuario_id='7f000000-0000-4000-8000-0000000000ea';
delete from operacao.agenda_espelho_profissional where usuario_id='7f000000-0000-4000-8000-0000000000ea';
delete from public.usuario where id='7f000000-0000-4000-8000-0000000000ea';
delete from auth.users where id='7f000000-0000-4000-8000-0000000000ea';
