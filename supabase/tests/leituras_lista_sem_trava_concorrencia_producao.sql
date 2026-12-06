\set ON_ERROR_STOP on
-- Leituras da lista sem trava (20261214350000) com DUAS conexões reais (dblink), sobre o esquema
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
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');

create schema lsc;
revoke all on schema lsc from public;
create function lsc.env() returns jsonb language sql as $$
 select '{"formato":1,"key_id":"lsc","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
-- Administradora fictícia (Google), gravada de verdade.
insert into auth.users(id,email,email_confirmed_at,aud,role)
 values('7e000000-0000-4000-8000-00000000000a','lsc-adm@example.test',clock_timestamp(),'authenticated','authenticated');
insert into auth.sessions(id,user_id) values('7e100000-0000-4000-8000-00000000000a','7e000000-0000-4000-8000-00000000000a');
insert into public.usuario(id,perfil) values('7e000000-0000-4000-8000-00000000000a','administrador');
insert into auth.identities(provider_id,user_id,identity_data,provider)
 values('g-lsc','7e000000-0000-4000-8000-00000000000a',jsonb_build_object('sub','g-lsc','email','lsc-adm@example.test',
  'email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
 values('7e200000-0000-4000-8000-00000000000a',lsc.env(),md5('lsc'),'administrador','google_workspace','vinculada',
  '7e000000-0000-4000-8000-00000000000a','g-lsc',lsc.env(),now()-interval '1 minute',now());
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
 values('7e100000-0000-4000-8000-00000000000a','7e000000-0000-4000-8000-00000000000a','7e200000-0000-4000-8000-00000000000a',1,'google_workspace');

-- Leitura do resumo da carteira (perfil_leitura_carteira) como `authenticated`, na transação corrente.
create function lsc.resumo() returns text language plpgsql as $$
declare r jsonb;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','7e000000-0000-4000-8000-00000000000a','role','authenticated',
  'session_id','7e100000-0000-4000-8000-00000000000a','amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 set local role authenticated;
 r := api.consultar_resumo_carteira('7e100000-0000-4000-8000-00000000000a',gen_random_uuid());
 reset role;
 return coalesce(r#>>'{erro,codigo}','ok');
end $$;
create function lsc.porta_antiga() returns void language plpgsql as $$
begin
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
end $$;
-- Outro leitor tenta a concessão pela outra conexão; devolve 'livre' ou a mensagem de erro.
create function lsc.tentar_ler(modo text) returns text language plpgsql as $$
declare st text;
begin
 perform dblink_exec('outra','begin');
 st := dblink_exec('outra',format('do $d$ begin perform 1 from identidade.concessao_equipe where id=''7e200000-0000-4000-8000-00000000000a'' %s nowait; end $d$',modo),false);
 if st = 'ERROR' then st := dblink_error_message('outra'); else st := 'livre'; end if;
 perform dblink_exec('outra','rollback');
 return st;
end $$;
-- Escrita concorrente pela outra conexão, com prazo de trava; devolve 'aplicada' ou 'esperou'.
create function lsc.escrever(sql text) returns text language plpgsql as $$
declare st text; erro text;
begin
 perform dblink_exec('outra','set lock_timeout = ''1s''');
 st := dblink_exec('outra',sql,false);
 erro := dblink_error_message('outra');
 perform dblink_exec('outra','reset lock_timeout');
 if st = 'ERROR' then
  if erro !~* 'lock' then raise exception 'LSC_ESCRITA_FALHOU %', erro; end if;
  return 'esperou';
 end if;
 return 'aplicada';
end $$;
create function lsc.exigir(ok boolean, marca text, detalhe text) returns void language plpgsql as $$
begin
 if ok is not true then raise exception '%_DIVERGENTE %',marca,detalhe; end if;
 raise notice '%_OK',marca;
end $$;

select dblink_connect('outra',format('host=%L port=%L dbname=%L user=%L',current_setting('unix_socket_directories'),
 current_setting('port'),current_database(),current_user));

-- 1. A leitura em curso não bloqueia outro leitor; a porta antiga bloqueia.
begin;
select lsc.exigir(lsc.resumo()='ok','LSC_LEITURA','resumo');
select lsc.exigir(lsc.tentar_ler('for share')='livre','LSC_OUTRO_LEITOR_LIVRE',lsc.tentar_ler('for share'));
select lsc.porta_antiga();
select lsc.exigir(lsc.tentar_ler('for share') ilike '%lock%','LSC_CONTRAPROVA_PORTA_ANTIGA_BLOQUEIA',lsc.tentar_ler('for share'));
rollback;

-- 2a. Encerramento concorrente: vale já ou espera a leitura; o pedido seguinte nega.
begin;
select lsc.exigir(lsc.resumo()='ok','LSC_ANTES_DO_ENCERRAMENTO','resumo');
create temporary table lsc_resultado(etapa text, valor text) on commit drop;
insert into lsc_resultado select 'encerramento', lsc.escrever($q$update identidade.sessao set encerrada_em=clock_timestamp()
 where session_id='7e100000-0000-4000-8000-00000000000a'$q$);
select lsc.exigir(lsc.resumo()='nao_autenticado','LSC_ENCERRAMENTO_APLICADO_NEGA','resumo')
 where (select valor from lsc_resultado where etapa='encerramento')='aplicada';
select lsc.exigir(true,'LSC_ENCERRAMENTO_CONCORRENTE_'||upper(valor),'') from lsc_resultado where etapa='encerramento';
rollback;
-- Se esperou: a leitura em curso terminou com o snapshot dela; agora a escrita passa e o pedido seguinte nega.
select lsc.exigir(lsc.escrever($q$update identidade.sessao set encerrada_em=clock_timestamp()
 where session_id='7e100000-0000-4000-8000-00000000000a' and encerrada_em is null$q$)='aplicada','LSC_ENCERRAMENTO_APOS_LEITURA','escrita');
select lsc.exigir(lsc.resumo()='nao_autenticado','LSC_PEDIDO_SEGUINTE_AO_ENCERRAMENTO_NEGA','resumo');
select dblink_exec('outra','update identidade.sessao set encerrada_em=null where session_id=''7e100000-0000-4000-8000-00000000000a''');
select lsc.exigir(lsc.resumo()='ok','LSC_SESSAO_REABERTA','resumo');

-- 2b. Revogação de concessão concorrente: espera a leitura em curso (FOR SHARE) ou vale já;
-- o pedido seguinte nega.
begin;
select lsc.exigir(lsc.resumo()='ok','LSC_ANTES_DA_REVOGACAO','resumo');
select lsc.exigir(true,'LSC_REVOGACAO_CONCORRENTE_'||upper(lsc.escrever($q$update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
 revogada_por_usuario_id='7e000000-0000-4000-8000-00000000000a',
 motivo_revogacao_cifrado='{"formato":1,"key_id":"lsc","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
 where id='7e200000-0000-4000-8000-00000000000a'$q$)),'');
rollback;
select lsc.escrever($q$update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
 revogada_por_usuario_id='7e000000-0000-4000-8000-00000000000a',
 motivo_revogacao_cifrado='{"formato":1,"key_id":"lsc","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
 where id='7e200000-0000-4000-8000-00000000000a' and estado='vinculada'$q$) is not null;
select lsc.exigir(lsc.resumo()='nao_autenticado','LSC_PEDIDO_SEGUINTE_A_REVOGACAO_NEGA','resumo');

select dblink_disconnect('outra');
select 'leituras_lista_sem_trava_concorrencia_producao: ok' as resultado;
