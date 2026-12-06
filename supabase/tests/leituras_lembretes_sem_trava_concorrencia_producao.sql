\set ON_ERROR_STOP on
-- Leituras dos lembretes sem trava (20261214450000) com DUAS conexões reais (dblink), sobre o esquema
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

create table public.llb_plano_original as select valor from identidade.configuracao_sistema where chave='ffcm.plano.ativo';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
 values(gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Prova lembretes','servidor')
 on conflict (chave) do update set valor='true';
create schema llb;
revoke all on schema llb from public;
create function llb.env() returns jsonb language sql as $$
 select '{"formato":1,"key_id":"llb","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
-- Administradora fictícia (Google), gravada de verdade.
insert into auth.users(id,email,email_confirmed_at,aud,role)
 values('7c000000-0000-4000-8000-00000000000a','llb-adm@example.test',clock_timestamp(),'authenticated','authenticated');
insert into auth.sessions(id,user_id) values('7c100000-0000-4000-8000-00000000000a','7c000000-0000-4000-8000-00000000000a');
insert into public.usuario(id,perfil) values('7c000000-0000-4000-8000-00000000000a','administrador');
insert into auth.identities(provider_id,user_id,identity_data,provider)
 values('g-llb','7c000000-0000-4000-8000-00000000000a',jsonb_build_object('sub','g-llb','email','llb-adm@example.test',
  'email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
 values('7c200000-0000-4000-8000-00000000000a',llb.env(),md5('llb'),'administrador','google_workspace','vinculada',
  '7c000000-0000-4000-8000-00000000000a','g-llb',llb.env(),now()-interval '1 minute',now());
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
 values('7c100000-0000-4000-8000-00000000000a','7c000000-0000-4000-8000-00000000000a','7c200000-0000-4000-8000-00000000000a',1,'google_workspace');

-- Lembretes da revisão do plano (revisao_plano) como `authenticated`, na transação corrente.
create function llb.lembretes() returns text language plpgsql as $$
declare r jsonb;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','7c000000-0000-4000-8000-00000000000a','role','authenticated',
  'session_id','7c100000-0000-4000-8000-00000000000a','amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 set local role authenticated;
 r := api.revisao_plano('7c100000-0000-4000-8000-00000000000a',gen_random_uuid(),'lembretes','{}'::jsonb);
 reset role;
 return coalesce(r#>>'{erro,codigo}','ok');
end $$;
create function llb.porta_antiga() returns void language plpgsql as $$
begin
 set local role authenticated;
 perform api.consultar_sessao_nativa(gen_random_uuid());
 reset role;
end $$;
-- Outro leitor tenta a concessão pela outra conexão; devolve 'livre' ou a mensagem de erro.
create function llb.tentar_ler(modo text) returns text language plpgsql as $$
declare st text;
begin
 perform dblink_exec('outra','begin');
 st := dblink_exec('outra',format('do $d$ begin perform 1 from identidade.concessao_equipe where id=''7c200000-0000-4000-8000-00000000000a'' %s nowait; end $d$',modo),false);
 if st = 'ERROR' then st := dblink_error_message('outra'); else st := 'livre'; end if;
 perform dblink_exec('outra','rollback');
 return st;
end $$;
-- Escrita concorrente pela outra conexão, com prazo de trava; devolve 'aplicada' ou 'esperou'.
create function llb.escrever(sql text) returns text language plpgsql as $$
declare st text; erro text;
begin
 perform dblink_exec('outra','set lock_timeout = ''1s''');
 st := dblink_exec('outra',sql,false);
 erro := dblink_error_message('outra');
 perform dblink_exec('outra','reset lock_timeout');
 if st = 'ERROR' then
  if erro !~* 'lock' then raise exception 'LLB_ESCRITA_FALHOU %', erro; end if;
  return 'esperou';
 end if;
 return 'aplicada';
end $$;
create function llb.exigir(ok boolean, marca text, detalhe text) returns void language plpgsql as $$
begin
 if ok is not true then raise exception '%_DIVERGENTE %',marca,detalhe; end if;
 raise notice '%_OK',marca;
end $$;

select dblink_connect('outra',format('host=%L port=%L dbname=%L user=%L',current_setting('unix_socket_directories'),
 current_setting('port'),current_database(),current_user));

-- 1. A leitura em curso não bloqueia outro leitor; a porta antiga bloqueia.
begin;
select llb.exigir(llb.lembretes()='ok','LLB_LEITURA',llb.lembretes());
select llb.exigir(llb.tentar_ler('for share')='livre','LLB_OUTRO_LEITOR_LIVRE',llb.tentar_ler('for share'));
select llb.porta_antiga();
select llb.exigir(llb.tentar_ler('for share') ilike '%lock%','LLB_CONTRAPROVA_PORTA_ANTIGA_BLOQUEIA',llb.tentar_ler('for share'));
rollback;

-- 2a. Encerramento concorrente: vale já ou espera a leitura; o pedido seguinte nega.
begin;
select llb.exigir(llb.lembretes()='ok','LLB_ANTES_DO_ENCERRAMENTO','resumo');
create temporary table llb_resultado(etapa text, valor text) on commit drop;
insert into llb_resultado select 'encerramento', llb.escrever($q$update identidade.sessao set encerrada_em=clock_timestamp()
 where session_id='7c100000-0000-4000-8000-00000000000a'$q$);
select llb.exigir(llb.lembretes()='nao_autenticado','LLB_ENCERRAMENTO_APLICADO_NEGA','resumo')
 where (select valor from llb_resultado where etapa='encerramento')='aplicada';
select llb.exigir(true,'LLB_ENCERRAMENTO_CONCORRENTE_'||upper(valor),'') from llb_resultado where etapa='encerramento';
rollback;
-- Se esperou: a leitura em curso terminou com o snapshot dela; agora a escrita passa e o pedido seguinte nega.
select llb.exigir(llb.escrever($q$update identidade.sessao set encerrada_em=clock_timestamp()
 where session_id='7c100000-0000-4000-8000-00000000000a' and encerrada_em is null$q$)='aplicada','LLB_ENCERRAMENTO_APOS_LEITURA','escrita');
select llb.exigir(llb.lembretes()='nao_autenticado','LLB_PEDIDO_SEGUINTE_AO_ENCERRAMENTO_NEGA','resumo');
select dblink_exec('outra','update identidade.sessao set encerrada_em=null where session_id=''7c100000-0000-4000-8000-00000000000a''');
select llb.exigir(llb.lembretes()='ok','LLB_SESSAO_REABERTA','resumo');

-- 2b. Revogação de concessão concorrente: espera a leitura em curso (FOR SHARE) ou vale já;
-- o pedido seguinte nega.
begin;
select llb.exigir(llb.lembretes()='ok','LLB_ANTES_DA_REVOGACAO','resumo');
select llb.exigir(true,'LLB_REVOGACAO_CONCORRENTE_'||upper(llb.escrever($q$update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
 revogada_por_usuario_id='7c000000-0000-4000-8000-00000000000a',
 motivo_revogacao_cifrado='{"formato":1,"key_id":"llb","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
 where id='7c200000-0000-4000-8000-00000000000a'$q$)),'');
rollback;
select llb.escrever($q$update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
 revogada_por_usuario_id='7c000000-0000-4000-8000-00000000000a',
 motivo_revogacao_cifrado='{"formato":1,"key_id":"llb","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'
 where id='7c200000-0000-4000-8000-00000000000a' and estado='vinculada'$q$) is not null;
select llb.exigir(llb.lembretes()='nao_autenticado','LLB_PEDIDO_SEGUINTE_A_REVOGACAO_NEGA','resumo');

select dblink_disconnect('outra');
update identidade.configuracao_sistema set valor=(select valor from public.llb_plano_original) where chave='ffcm.plano.ativo'
 and exists (select 1 from public.llb_plano_original);
delete from identidade.configuracao_sistema where chave='ffcm.plano.ativo' and not exists (select 1 from public.llb_plano_original);
drop table public.llb_plano_original;
select 'leituras_lembretes_sem_trava_concorrencia_producao: ok' as resultado;
