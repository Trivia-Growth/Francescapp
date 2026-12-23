\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

do $$
declare
  p uuid; sp uuid; c uuid; sc uuid; adm uuid; sa uuid;
  g text; item uuid := gen_random_uuid(); j jsonb; entrada jsonb;
  janela jsonb := '{"inicio":"2026-12-11T00:00:00Z","fim":"2026-12-12T00:00:00Z"}';
  papel text;
  piloto jsonb := jsonb_build_object('origem','https://localhost:55467','inscricaoId',gen_random_uuid());
begin
  select id,sid into p,sp from tf_ator where rotulo = 'P';
  select id,sid into c,sc from tf_ator where rotulo = 'C';
  select id,sid into adm,sa from tf_ator where rotulo = 'A';
  foreach papel in array array['anon','authenticated','service_role','ffcmapp_agenda_espelho_oauth_executor','ffcmapp_agenda_espelho_executor'] loop
    if has_table_privilege(papel,'identidade.agenda_importacao_inscricao','SELECT,INSERT,UPDATE,DELETE')
      or has_function_privilege(papel,'identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)','EXECUTE')
      or has_table_privilege(papel,'identidade.agenda_importacao_compromisso','SELECT,INSERT,UPDATE,DELETE')
      or has_function_privilege(papel,'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)','EXECUTE') then
      raise exception 'AGENDA_IMPORTACAO_GRANTS';
    end if;
  end loop;
  if has_function_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)','EXECUTE')
    or has_table_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_inscricao','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_compromisso','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('ffcmapp_agenda_importacao_executor','identidade.agenda_importacao_token(uuid,text,text)','EXECUTE')
    or has_column_privilege('ffcmapp_agenda_importacao_executor','vault.decrypted_secrets','decrypted_secret','SELECT') then
    raise exception 'AGENDA_IMPORTACAO_EXECUTOR';
  end if;
  insert into identidade.agenda_importacao_inscricao(id,origem,usuario_id,concessao_id,subject)
    select (piloto->>'inscricaoId')::uuid,piloto->>'origem',p,concessao_id,'subject-ficticio'
    from identidade.sessao where session_id=sp;
  begin
    insert into identidade.agenda_importacao_inscricao(origem,usuario_id,concessao_id,subject)
      select piloto->>'origem',c,concessao_id,'outro' from identidade.sessao where session_id=sc;
    raise exception 'AGENDA_IMPORTACAO_DUPLA_INSCRICAO';
  exception when unique_violation then null;
  end;
  insert into identidade.agenda_google_escrita (usuario_id,operacao_id,evento_id,acao,subject_google,estado)
    values (p,gen_random_uuid(),'eventoexportado','criar','subject-ficticio','confirmada');
  set local role ffcmapp_agenda_importacao_executor;
  perform identidade.agenda_importacao_piloto(p,sp,'registrar',piloto || jsonb_build_object('hash',repeat('a',64),'selado','ficticio'));
  begin
    perform identidade.agenda_importacao_piloto(c,sc,'consumir',piloto || jsonb_build_object('hash',repeat('a',64)));
    raise exception 'AGENDA_IMPORTACAO_STATE_ALHEIO';
  exception when insufficient_privilege then null;
  end;
  j := identidade.agenda_importacao_piloto(p,sp,'consumir',piloto || jsonb_build_object('hash',repeat('a',64)));
  g := j->>'geracao';
  if g is null or identidade.agenda_importacao_piloto(p,sp,'consumir',piloto || jsonb_build_object('hash',repeat('a',64))) is not null then
    raise exception 'AGENDA_IMPORTACAO_STATE_REUTILIZADO';
  end if;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'conectar',piloto || jsonb_build_object(
      'geracao',g,'subject','outro','refresh','recusado'));
    raise exception 'AGENDA_IMPORTACAO_SUBJECT_ALHEIO';
  exception when insufficient_privilege then null;
  end;
  perform identidade.agenda_importacao_piloto(p,sp,'conectar',piloto || jsonb_build_object(
    'geracao',g,'subject','subject-ficticio','refresh','credencial-ficticia'));
  if (identidade.agenda_importacao_piloto(p,sp,'credencial',piloto)->>'refresh') is distinct from 'credencial-ficticia' then
    raise exception 'AGENDA_IMPORTACAO_VAULT';
  end if;
  entrada := piloto || jsonb_build_object('id',item,'geracao',g,'evento','eventoficticio','revisao','v1',
    'tituloCifrado',pg_temp.tf_env(),'inicio','2026-12-11T10:00:00Z','fim','2026-12-11T11:00:00Z',
    'expira',extract(epoch from clock_timestamp() + interval '5 minutes') * 1000);
  if identidade.agenda_importacao_piloto(p,sp,'filtrar',piloto ||
    jsonb_build_object('geracao',g,'eventos',jsonb_build_array('eventoficticio','eventoexportado'))) <> '["eventoficticio"]'
  then raise exception 'AGENDA_IMPORTACAO_EXPORTACAO'; end if;
  reset role;
  update auth.sessions set not_after = clock_timestamp() where id = sp;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
    raise exception 'AGENDA_IMPORTACAO_ACEITOU_AUTH_EXPIRADO';
  exception when invalid_authorization_specification then null;
  end;
  reset role;
  update auth.sessions set not_after = null where id = sp;
  delete from auth.sessions where id = sp;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
    raise exception 'AGENDA_IMPORTACAO_ACEITOU_AUTH_AUSENTE';
  exception when invalid_authorization_specification then null;
  end;
  reset role;
  insert into auth.sessions(id,user_id) values (sp,p);
  set local role ffcmapp_agenda_importacao_executor;
  if identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens' <> '[]' then
    raise exception 'AGENDA_IMPORTACAO_GRAVOU_SEM_AUTH';
  end if;
  raise notice 'AGENDA_IMPORTACAO_AUTH_NO_ACEITE_OK';
  perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
  perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada || jsonb_build_object('id',gen_random_uuid()));
  if jsonb_array_length(identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens') <> 1 then
    raise exception 'AGENDA_IMPORTACAO_DEDUPE';
  end if;
  if identidade.agenda_importacao_piloto(c,sc,'listar',janela)->'itens' <> '[]' then
    raise exception 'AGENDA_IMPORTACAO_LISTA_ALHEIA';
  end if;
  begin
    perform identidade.agenda_importacao_piloto(c,sp,'listar',janela);
    raise exception 'AGENDA_IMPORTACAO_SESSAO_ALHEIA';
  exception when invalid_authorization_specification then null;
  end;
  begin
    perform identidade.agenda_importacao_piloto(adm,sa,'listar',janela);
    raise exception 'AGENDA_IMPORTACAO_ADMIN';
  exception when insufficient_privilege then null;
  end;
  begin
    perform identidade.agenda_importacao_piloto(c,sc,'retirar',jsonb_build_object('id',item));
    raise exception 'AGENDA_IMPORTACAO_ESCRITA_ALHEIA';
  exception when insufficient_privilege then null;
  end;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'atualizar',entrada || '{"revisaoLocal":"obsoleta","revisao":"v2"}');
    raise exception 'AGENDA_IMPORTACAO_CONFLITO';
  exception when serialization_failure then null;
  end;
  perform identidade.agenda_importacao_piloto(p,sp,'atualizar',entrada || '{"revisaoLocal":"v1","revisao":"v2"}');
  perform identidade.agenda_importacao_piloto(p,sp,'cancelar',entrada || '{"revisaoLocal":"v2"}');
  if identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens' <> '[]' then
    raise exception 'AGENDA_IMPORTACAO_CANCELAMENTO';
  end if;
  entrada := entrada || jsonb_build_object('id',gen_random_uuid(),'evento','eventopreservado');
  perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
  -- A subtransação restaura a inscrição antes do teste independente de desconexão.
  begin
    reset role;
    update identidade.agenda_importacao_inscricao set revogada_em=clock_timestamp() where id=(piloto->>'inscricaoId')::uuid;
    set local role ffcmapp_agenda_importacao_executor;
    begin
      perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada || jsonb_build_object('evento','revogado','id',gen_random_uuid()));
      raise exception 'AGENDA_IMPORTACAO_ACEITE_REVOGADO';
    exception when insufficient_privilege then null;
    end;
    if jsonb_array_length(identidade.agenda_importacao_piloto(p,sp,'listar',janela)->'itens') <> 1 then
      raise exception 'AGENDA_IMPORTACAO_LISTA_SEM_INSCRICAO';
    end if;
    raise sqlstate 'PT062';
  exception when sqlstate 'PT062' then null;
  end;
  raise notice 'AGENDA_IMPORTACAO_INSCRICAO_UNICA_E_REVOGACAO_OK';
  perform identidade.agenda_importacao_piloto(p,sp,'desconectar','{}');
  j := identidade.agenda_importacao_piloto(p,sp,'listar',janela);
  if (j->>'conectada')::boolean or jsonb_array_length(j->'itens') <> 1 then
    raise exception 'AGENDA_IMPORTACAO_PERDA_AO_DESCONECTAR';
  end if;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'importar',entrada);
    raise exception 'AGENDA_IMPORTACAO_PREVIA_DESCONECTADA';
  exception when insufficient_privilege then null;
  end;
  reset role;
  update identidade.sessao set revogada_em = clock_timestamp(),
    revogada_por_usuario_id = adm, motivo_revogacao_cifrado = pg_temp.tf_env() where session_id = sp;
  set local role ffcmapp_agenda_importacao_executor;
  begin
    perform identidade.agenda_importacao_piloto(p,sp,'listar',janela);
    raise exception 'AGENDA_IMPORTACAO_SESSAO_REVOGADA';
  exception when invalid_authorization_specification then null;
  end;
  reset role;
  raise notice 'AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK';
end $$;
rollback;

-- Duas transações de aceite confirmadas com a mesma referência devem gerar uma única linha.
create extension if not exists dblink with schema extensions;
insert into auth.users (id,email,aud,role)
  values ('7f000000-0000-4000-8000-0000000000eb','importacao-concorrente@example.test','authenticated','authenticated');
insert into auth.sessions(id,user_id)
  values ('7f100000-0000-4000-8000-0000000000eb','7f000000-0000-4000-8000-0000000000eb');
insert into public.usuario(id,perfil)
  values ('7f000000-0000-4000-8000-0000000000eb','profissional');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
  values ('7f200000-0000-4000-8000-0000000000eb',
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}',
    md5('importacao-concorrente'),'profissional','google_workspace','vinculada','7f000000-0000-4000-8000-0000000000eb',
    'importacao-concorrente',
    '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}',
    now()-interval '1 minute', now());
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
  values ('7f100000-0000-4000-8000-0000000000eb','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb',1,'google_workspace');
insert into identidade.agenda_importacao_inscricao(id,origem,usuario_id,concessao_id,subject)
  values ('7f300000-0000-4000-8000-0000000000eb','https://localhost:55467','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb','concorrente');
insert into identidade.agenda_importacao_conta (usuario_id,subject,geracao,inscricao_id)
  values ('7f000000-0000-4000-8000-0000000000eb','concorrente',123,'7f300000-0000-4000-8000-0000000000eb');

select extensions.dblink_connect('importacao_a','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');
select extensions.dblink_connect('importacao_b','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');
select extensions.dblink_exec('importacao_a','BEGIN');
select extensions.dblink_exec('importacao_a','SET LOCAL ROLE ffcmapp_agenda_importacao_executor');
select extensions.dblink_exec('importacao_b','SET ROLE ffcmapp_agenda_importacao_executor');
do $$
declare
  u uuid := '7f000000-0000-4000-8000-0000000000eb';
  s uuid := '7f100000-0000-4000-8000-0000000000eb';
  dados jsonb := jsonb_build_object('origem','https://localhost:55467','inscricaoId','7f300000-0000-4000-8000-0000000000eb','id',gen_random_uuid(),'geracao','123','evento','concorrente','revisao','v1',
    'tituloCifrado',jsonb_build_object('formato',1,'ciphertext','YQ'),
    'inicio','2026-12-11T10:00:00Z','fim','2026-12-11T11:00:00Z',
    'expira', extract(epoch from clock_timestamp() + interval '5 minutes') * 1000);
  consulta text := 'select identidade.agenda_importacao_piloto(%L,%L,%L,%L)';
begin
  perform resultado from extensions.dblink('importacao_a',format(consulta,u,s,'importar',dados)) as r(resultado jsonb);
  if extensions.dblink_send_query('importacao_b',
    format(consulta,u,s,'importar',dados || jsonb_build_object('id',gen_random_uuid()))) <> 1 then
    raise exception 'AGENDA_IMPORTACAO_CONCORRENCIA_NAO_INICIOU';
  end if;
  perform extensions.dblink_exec('importacao_a','COMMIT');
  perform resultado from extensions.dblink_get_result('importacao_b') as r(resultado jsonb);
  if (select count(*) from identidade.agenda_importacao_compromisso where usuario_id = u and evento_id = 'concorrente') <> 1 then
    raise exception 'AGENDA_IMPORTACAO_CONCORRENCIA_DUPLICOU';
  end if;
  raise notice 'AGENDA_IMPORTACAO_CONCORRENCIA_OK';
end $$;
-- Drenar o resultado assíncrono da deduplicação antes de reutilizar B.
select * from extensions.dblink_get_result('importacao_b') as r(resultado jsonb);
select extensions.dblink_exec('importacao_b','RESET ROLE');
select extensions.dblink_exec('importacao_a','SET ROLE ffcmapp_agenda_importacao_executor');
select extensions.dblink_exec('importacao_a','SET statement_timeout = ''20s''');
select extensions.dblink_exec('importacao_b','SET statement_timeout = ''20s''');

-- A importa pela RPC com a sessão Auth da fixture. B administra somente a
-- inscrição desse clone. O observador comprova a dependência entre os PIDs.
create function pg_temp.provar_revogacao_importacao(
  sessao uuid, inscricao uuid, geracao text, revogar_primeiro boolean
) returns void language plpgsql as $$
declare
  titular constant uuid := '7f000000-0000-4000-8000-0000000000eb';
  contexto jsonb := jsonb_build_object('origem','https://localhost:55467','inscricaoId',inscricao);
  evento text := case when revogar_primeiro then 'revoga-antes' else 'grava-antes' end;
  dados jsonb := contexto || jsonb_build_object('id',gen_random_uuid(),'geracao',geracao,
    'evento',evento,'revisao','v1','tituloCifrado',jsonb_build_object('formato',1,'ciphertext','YQ'),
    'inicio','2026-12-11T10:00:00Z','fim','2026-12-11T11:00:00Z',
    'expira',extract(epoch from clock_timestamp() + interval '5 minutes') * 1000);
  rpc constant text := 'select identidade.agenda_importacao_piloto(%L,%L,%L,%L)';
  aceitar text := format(rpc,titular,sessao,'importar',dados);
  revogar text := format('update identidade.agenda_importacao_inscricao set revogada_em=clock_timestamp()
    where id=%L and revogada_em is null',inscricao);
  pid_a integer;
  pid_b integer;
  aguardando integer;
  bloqueador integer;
  evidencia jsonb;
  estado text;
  limite timestamptz;
begin
  select pid into strict pid_a from extensions.dblink('importacao_a','select pg_backend_pid()') as r(pid integer);
  select pid into strict pid_b from extensions.dblink('importacao_b','select pg_backend_pid()') as r(pid integer);
  select resposta into strict evidencia from extensions.dblink('importacao_a',
    format(rpc,titular,sessao,'evidencias',contexto)) as r(resposta jsonb);
  if evidencia #>> '{conta,geracao}' is distinct from geracao
    or evidencia #>> '{inscricao,inscricaoId}' is distinct from inscricao::text
    or evidencia #>> '{sessao,sessaoId}' is distinct from sessao::text then
    raise exception 'AGENDA_IMPORTACAO_SESSAO_INICIAL_INVALIDA';
  end if;

  perform extensions.dblink_exec('importacao_a','BEGIN ISOLATION LEVEL READ COMMITTED');
  perform extensions.dblink_exec('importacao_b','BEGIN ISOLATION LEVEL READ COMMITTED');
  if revogar_primeiro then
    if extensions.dblink_exec('importacao_b',revogar) <> 'UPDATE 1' then
      raise exception 'AGENDA_IMPORTACAO_REVOGACAO_AUSENTE';
    end if;
    aguardando := pid_a;
    bloqueador := pid_b;
    if extensions.dblink_send_query('importacao_a',aceitar) <> 1 then
      raise exception 'AGENDA_IMPORTACAO_ACEITE_NAO_INICIOU';
    end if;
  else
    perform * from extensions.dblink('importacao_a',aceitar) as r(resultado jsonb);
    aguardando := pid_b;
    bloqueador := pid_a;
    if extensions.dblink_send_query('importacao_b',revogar) <> 1 then
      raise exception 'AGENDA_IMPORTACAO_REVOGACAO_NAO_INICIOU';
    end if;
  end if;

  limite := clock_timestamp() + interval '5 seconds';
  while not (bloqueador = any(pg_blocking_pids(aguardando))) loop
    if clock_timestamp() >= limite then
      raise exception 'AGENDA_IMPORTACAO_ESPERA_AUSENTE: %',evento;
    end if;
    perform pg_sleep(0.01);
  end loop;

  if not revogar_primeiro then
    perform extensions.dblink_exec('importacao_a','COMMIT');
    select resposta into strict estado from extensions.dblink_get_result('importacao_b') as r(resposta text);
    perform * from extensions.dblink_get_result('importacao_b') as r(resposta text);
    if estado <> 'UPDATE 1' then raise exception 'AGENDA_IMPORTACAO_REVOGACAO_FALHOU'; end if;
  end if;
  perform extensions.dblink_exec('importacao_b','COMMIT');
  if not exists (select 1 from identidade.agenda_importacao_inscricao i
    where i.id=inscricao and i.revogada_em is not null) then
    raise exception 'AGENDA_IMPORTACAO_REVOGACAO_NAO_EFETIVADA';
  end if;

  -- A recusa precisa vir da RPC, não de timeout, conflito ou ACL insuficiente.
  begin
    if revogar_primeiro then
      perform * from extensions.dblink_get_result('importacao_a') as r(resultado jsonb);
    else
      -- Nova transação e evento inédito para não confundir a recusa com deduplicação.
      perform * from extensions.dblink('importacao_a',format(rpc,titular,sessao,'importar',
        dados || jsonb_build_object('id',gen_random_uuid(),'evento','apos-revogacao'))) as r(resultado jsonb);
    end if;
    raise exception 'AGENDA_IMPORTACAO_GRAVOU_APOS_REVOGACAO: %',evento;
  exception when sqlstate '42501' then
    if sqlerrm <> 'AGENDA_IMPORTACAO_RECUSADA' then raise; end if;
  end;
  if revogar_primeiro then
    perform * from extensions.dblink_get_result('importacao_a') as r(resultado jsonb);
    perform extensions.dblink_exec('importacao_a','ROLLBACK');
  end if;
  if (select count(*) from identidade.agenda_importacao_compromisso
      where usuario_id=titular and evento_id='grava-antes') <> 1
    or exists (select 1 from identidade.agenda_importacao_compromisso
      where usuario_id=titular and evento_id in ('revoga-antes','apos-revogacao')) then
    raise exception 'AGENDA_IMPORTACAO_RESULTADO_INCOERENTE: %',evento;
  end if;
end $$;

select pg_temp.provar_revogacao_importacao('7f100000-0000-4000-8000-0000000000eb',
  '7f300000-0000-4000-8000-0000000000eb','123',false);

-- Segunda sessão legítima do titular. Outra inscrição e outra conta de prova,
-- sem reabrir o ID revogado. Os dois backends enxergam a fixture já confirmada.
insert into auth.sessions(id,user_id)
  values ('7f100000-0000-4000-8000-0000000000ec','7f000000-0000-4000-8000-0000000000eb');
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
  values ('7f100000-0000-4000-8000-0000000000ec','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb',1,'google_workspace');
delete from identidade.agenda_importacao_conta where usuario_id='7f000000-0000-4000-8000-0000000000eb';
insert into identidade.agenda_importacao_inscricao(id,origem,usuario_id,concessao_id,subject)
  values ('7f300000-0000-4000-8000-0000000000ec','https://localhost:55467','7f000000-0000-4000-8000-0000000000eb',
    '7f200000-0000-4000-8000-0000000000eb','concorrente-2');
insert into identidade.agenda_importacao_conta (usuario_id,subject,geracao,inscricao_id)
  values ('7f000000-0000-4000-8000-0000000000eb','concorrente-2',124,'7f300000-0000-4000-8000-0000000000ec');
select pg_temp.provar_revogacao_importacao('7f100000-0000-4000-8000-0000000000ec',
  '7f300000-0000-4000-8000-0000000000ec','124',true);
select extensions.dblink_disconnect('importacao_a');
select extensions.dblink_disconnect('importacao_b');
do $$ begin raise notice 'AGENDA_IMPORTACAO_REVOGACAO_CONCORRENTE_OK'; end $$;
delete from identidade.agenda_importacao_compromisso where usuario_id = '7f000000-0000-4000-8000-0000000000eb';
delete from identidade.agenda_importacao_conta where usuario_id = '7f000000-0000-4000-8000-0000000000eb';
delete from identidade.sessao where usuario_id = '7f000000-0000-4000-8000-0000000000eb';
delete from identidade.concessao_equipe where usuario_id = '7f000000-0000-4000-8000-0000000000eb';
delete from auth.sessions where user_id = '7f000000-0000-4000-8000-0000000000eb';
delete from public.usuario where id = '7f000000-0000-4000-8000-0000000000eb';
delete from auth.users where id = '7f000000-0000-4000-8000-0000000000eb';
