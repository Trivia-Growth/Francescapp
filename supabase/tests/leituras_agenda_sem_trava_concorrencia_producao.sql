\set ON_ERROR_STOP on
-- Agenda e compromissos sem trava (20261214550000) com DUAS conexões reais (dblink), sobre o esquema
-- de produção, em banco descartável (dados fictícios gravados de verdade num esquema próprio,
-- para a outra conexão enxergá-los). Prova o limite aceito em D2 (consulta-sessao-por-pedido):
--   1. durante uma leitura em curso, outro LEITOR da mesma pessoa (`FOR SHARE NOWAIT` na
--      concessão, o máximo que a porta sem trava pede via `contexto_acesso_vigente`) não é
--      bloqueado; contraprova: depois da porta antiga (`FOR UPDATE`), é;
--   2. encerramento de sessão e revogação de concessão por outra conexão durante a transação de
--      leitura: a escrita ou vale já (sem conflito) ou espera a leitura em curso terminar (o
--      `FOR SHARE` serializa a revogação com a leitura, como em D2); nos dois casos o pedido
--      seguinte é recusado.
\c - supabase_admin
create extension if not exists dblink with schema extensions;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('8a',32),'hex'),'base64'),'ffcmapp.atestado.lag','fixture lag') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.lag') on conflict do nothing;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');

create table public.lag_agenda_original as select valor from identidade.configuracao_sistema where chave='ffcm.agenda_caso.ativo';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
 values(gen_random_uuid(),'ffcm.agenda_caso.ativo','true','booleano','Prova agenda sem trava','servidor')
 on conflict (chave) do update set valor='true';
create schema lag;
revoke all on schema lag from public;
create function lag.env() returns jsonb language sql as $$
 select '{"formato":1,"key_id":"lag","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
-- Administradora fictícia (Google), gravada de verdade.
insert into auth.users(id,email,email_confirmed_at,aud,role)
 values('8a000000-0000-4000-8000-00000000000a','lag-adm@example.test',clock_timestamp(),'authenticated','authenticated');
insert into auth.sessions(id,user_id) values('8a100000-0000-4000-8000-00000000000a','8a000000-0000-4000-8000-00000000000a');
insert into public.usuario(id,perfil) values('8a000000-0000-4000-8000-00000000000a','administrador');
insert into auth.identities(provider_id,user_id,identity_data,provider)
 values('g-lag','8a000000-0000-4000-8000-00000000000a',jsonb_build_object('sub','g-lag','email','lag-adm@example.test',
  'email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
 values('8a200000-0000-4000-8000-00000000000a',lag.env(),md5('lag'),'administrador','google_workspace','vinculada',
  '8a000000-0000-4000-8000-00000000000a','g-lag',lag.env(),now()-interval '1 minute',now());
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
 values('8a100000-0000-4000-8000-00000000000a','8a000000-0000-4000-8000-00000000000a','8a200000-0000-4000-8000-00000000000a',1,'google_workspace');

-- Leitura da Agenda (`agenda`) ou dos compromissos do caso (`listar`) como `authenticated`, com
-- atestado assinado.
create function lag.ler(op text default 'agenda') returns text language plpgsql as $$
declare r jsonb; req uuid := gen_random_uuid(); e jsonb; entrada text; d jsonb; texto text; mac text;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','8a000000-0000-4000-8000-00000000000a','role','authenticated',
  'session_id','8a100000-0000-4000-8000-00000000000a','amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 e := jsonb_build_object('request_id',req,'inicio',date_trunc('day',statement_timestamp()),
  'fim',date_trunc('day',statement_timestamp())+interval '7 days')
  || case when op='listar' then '{"acao":"listar"}'::jsonb else '{}'::jsonb end;
 entrada := e::text;
 d := jsonb_build_object('key_id','lag','usuario_id','8a000000-0000-4000-8000-00000000000a','session_id','8a100000-0000-4000-8000-00000000000a',
  'request_id',req,'operacao',case when op='listar' then 'api.compromissos_caso' else 'api.agenda_periodo' end,
  'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds',
  'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto := d::text;
 mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('8a',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 e := jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
 set local role authenticated;
 r := case when op='listar' then api.compromissos_caso('8a100000-0000-4000-8000-00000000000a',req,e)
  else api.agenda_periodo('8a100000-0000-4000-8000-00000000000a',req,e) end;
 reset role;
 return coalesce(r#>>'{erro,codigo}',r->>'erro','ok');
end $$;
create function lag.porta_antiga() returns void language plpgsql as $$
begin
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
end $$;
-- Outro leitor tenta a concessão pela outra conexão; devolve 'livre' ou a mensagem de erro.
create function lag.tentar_ler(modo text) returns text language plpgsql as $$
declare st text;
begin
 perform dblink_exec('outra','begin');
 st := dblink_exec('outra',format('do $d$ begin perform 1 from identidade.concessao_equipe where id=''8a200000-0000-4000-8000-00000000000a'' %s nowait; end $d$',modo),false);
 if st = 'ERROR' then st := dblink_error_message('outra'); else st := 'livre'; end if;
 perform dblink_exec('outra','rollback');
 return st;
end $$;
-- Escrita concorrente pela outra conexão, com prazo de trava; devolve 'aplicada' ou 'esperou'.
create function lag.escrever(sql text) returns text language plpgsql as $$
declare st text; erro text;
begin
 perform dblink_exec('outra','set lock_timeout = ''1s''');
 st := dblink_exec('outra',sql,false);
 erro := dblink_error_message('outra');
 perform dblink_exec('outra','reset lock_timeout');
 if st = 'ERROR' then
  if erro !~* 'lock' then raise exception 'LAG_ESCRITA_FALHOU %', erro; end if;
  return 'esperou';
 end if;
 return 'aplicada';
end $$;
create function lag.exigir(ok boolean, marca text, detalhe text) returns void language plpgsql as $$
begin
 if ok is not true then raise exception '%_DIVERGENTE %',marca,detalhe; end if;
 raise notice '%_OK',marca;
end $$;

select dblink_connect('outra',format('host=%L port=%L dbname=%L user=%L',current_setting('unix_socket_directories'),
 current_setting('port'),current_database(),current_user));

-- 1. A leitura em curso (Agenda, depois compromissos) não bloqueia outro leitor; a porta antiga bloqueia.
begin;
select lag.exigir(lag.ler()='ok','LAG_LEITURA','leitura');
select lag.exigir(lag.tentar_ler('for share')='livre','LAG_OUTRO_LEITOR_LIVRE',lag.tentar_ler('for share'));
select lag.porta_antiga();
select lag.exigir(lag.tentar_ler('for share') ilike '%lock%','LAG_CONTRAPROVA_PORTA_ANTIGA_BLOQUEIA',lag.tentar_ler('for share'));
rollback;
begin;
select lag.exigir(lag.ler('listar')='ok','LAG_LEITURA_COMPROMISSOS','leitura');
select lag.exigir(lag.tentar_ler('for share')='livre','LAG_COMPROMISSOS_OUTRO_LEITOR_LIVRE',lag.tentar_ler('for share'));
select lag.porta_antiga();
select lag.exigir(lag.tentar_ler('for share') ilike '%lock%','LAG_COMPROMISSOS_CONTRAPROVA_BLOQUEIA',lag.tentar_ler('for share'));
rollback;

-- 2a. Encerramento concorrente: vale já ou espera a leitura; o pedido seguinte nega.
begin;
select lag.exigir(lag.ler()='ok','LAG_ANTES_DO_ENCERRAMENTO','leitura');
create temporary table lag_resultado(etapa text, valor text) on commit drop;
insert into lag_resultado select 'encerramento', lag.escrever($q$update identidade.sessao set encerrada_em=clock_timestamp()
 where session_id='8a100000-0000-4000-8000-00000000000a'$q$);
select lag.exigir(lag.ler()='nao_autenticado','LAG_ENCERRAMENTO_APLICADO_NEGA','leitura')
 where (select valor from lag_resultado where etapa='encerramento')='aplicada';
select lag.exigir(true,'LAG_ENCERRAMENTO_CONCORRENTE_'||upper(valor),'') from lag_resultado where etapa='encerramento';
rollback;
-- Se esperou: a leitura em curso terminou com o snapshot dela; agora a escrita passa e o pedido seguinte nega.
select lag.exigir(lag.escrever($q$update identidade.sessao set encerrada_em=clock_timestamp()
 where session_id='8a100000-0000-4000-8000-00000000000a' and encerrada_em is null$q$)='aplicada','LAG_ENCERRAMENTO_APOS_LEITURA','escrita');
select lag.exigir(lag.ler()='nao_autenticado','LAG_PEDIDO_SEGUINTE_AO_ENCERRAMENTO_NEGA','leitura');
select dblink_exec('outra','update identidade.sessao set encerrada_em=null where session_id=''8a100000-0000-4000-8000-00000000000a''');
select lag.exigir(lag.ler()='ok','LAG_SESSAO_REABERTA','leitura');

-- 2b. Revogação de concessão concorrente: espera a leitura em curso (FOR SHARE) ou vale já;
-- o pedido seguinte nega.
begin;
select lag.exigir(lag.ler()='ok','LAG_ANTES_DA_REVOGACAO','leitura');
select lag.exigir(true,'LAG_REVOGACAO_CONCORRENTE_'||upper(lag.escrever($q$update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
 revogada_por_usuario_id='8a000000-0000-4000-8000-00000000000a',
 motivo_revogacao_cifrado='{"formato":1,"key_id":"lag","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
 where id='8a200000-0000-4000-8000-00000000000a'$q$)),'');
rollback;
select lag.escrever($q$update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
 revogada_por_usuario_id='8a000000-0000-4000-8000-00000000000a',
 motivo_revogacao_cifrado='{"formato":1,"key_id":"lag","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
 where id='8a200000-0000-4000-8000-00000000000a' and estado='vinculada'$q$) is not null;
select lag.exigir(lag.ler()='nao_autenticado','LAG_PEDIDO_SEGUINTE_A_REVOGACAO_NEGA','leitura');

select dblink_disconnect('outra');
update identidade.configuracao_sistema set valor=(select valor from public.lag_agenda_original) where chave='ffcm.agenda_caso.ativo'
 and exists (select 1 from public.lag_agenda_original);
delete from identidade.configuracao_sistema where chave='ffcm.agenda_caso.ativo' and not exists (select 1 from public.lag_agenda_original);
drop table public.lag_agenda_original;
select 'leituras_agenda_sem_trava_concorrencia_producao: ok' as resultado;
