\set ON_ERROR_STOP on
-- Disputa entre CONVERTER a conta (20261206400000) e CONCEDER vínculo de caso a ela, com duas
-- conexões reais (dblink), nas duas ordens. Esquema de produção + migrations novas; dados
-- fictícios gravados de verdade (a outra conexão precisa enxergá-los) num banco descartável.
--
-- A concessão real (`operacao.conceder_acesso_paciente_privado`) trava o destinatário com
-- `for update` filtrando `perfil in ('profissional','administrador')` antes de inserir o vínculo.
-- `fpc.conceder` reproduz esse passo de trava e a inserção; a conversão é a RPC real.
--   Ordem 1: concessão em curso → conversão espera → vê o vínculo → `vinculo_ativo`.
--   Ordem 2: conversão em curso → concessão espera → relê a conta já `financeiro` → recusada.
\c - supabase_admin
create extension if not exists dblink with schema extensions;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('43',32),'hex'),'base64'),'ffcmapp.atestado.fpc','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.fpc') on conflict do nothing;

create schema fpc;
revoke all on schema fpc from public;
create function fpc.exigir(ok boolean,marca text,detalhe text) returns void language plpgsql as $$
begin
 if ok is not true then raise exception '%_DIVERGENTE %',marca,detalhe; end if;
 raise notice '%_OK',marca;
end $$;
create function fpc.env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"fpc","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function fpc.ator(id uuid,sid uuid,perfil text,marca boolean) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em,habilitado_financeiro)
  values(c,fpc.env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,fpc.env(),clock_timestamp(),marca);
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
 return c;
end $$;
-- Conversão pela RPC real, como `authenticated`, com transporte assinado.
create function fpc.converter(ator uuid,sid uuid,concessao uuid,chave text) returns text language plpgsql as $$
declare e jsonb; d jsonb; texto text; mac text; entrada text; r jsonb; req uuid:=gen_random_uuid();
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,
  'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 e:=jsonb_build_object('request_id',req,'concessao_id',concessao,'versao_esperada',0,'chave_idempotencia',chave,
  'digest_idempotencia',repeat('k',43),'auditoria_id',gen_random_uuid());
 entrada:=e::text;
 d:=jsonb_build_object('key_id','fpc','usuario_id',ator,'session_id',sid,'request_id',req,'operacao','api.converter_conta_financeiro',
  'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '25 seconds',
  'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;
 mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('43',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 set local role authenticated;
 r:=api.financeiro_conversao_privado(jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),
  'entrada_canonica',entrada,'dados_canonicos',texto));
 reset role;
 return coalesce(r#>>'{erro,codigo}',r#>>'{dados,perfil}');
end $$;
-- Passo de trava e inserção da concessão de vínculo (mesma condição da função real).
create function fpc.conceder(destinatario uuid,paciente uuid) returns text language plpgsql as $$
begin
 perform 1 from public.usuario u where u.id=destinatario and u.ativo
  and u.perfil in ('profissional','administrador') for update;
 if not found then return 'negado'; end if;
 insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  values(gen_random_uuid(),paciente,destinatario,'5c000000-0000-4000-8000-00000000000a',fpc.env());
 return 'inserido';
exception when insufficient_privilege then return 'gatilho';
end $$;

select fpc.ator('5c000000-0000-4000-8000-00000000000a','5d000000-0000-4000-8000-00000000000a','administrador',false);
select set_config('fpc.c1',fpc.ator('5c000000-0000-4000-8000-000000000001','5d000000-0000-4000-8000-000000000001','profissional',true)::text,false);
select set_config('fpc.c2',fpc.ator('5c000000-0000-4000-8000-000000000002','5d000000-0000-4000-8000-000000000002','profissional',true)::text,false);
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('5e000000-0000-4000-8000-000000000001','lote-fpc','5c000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('5e000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values('5f000000-0000-4000-8000-000000000001',fpc.env(),'5c000000-0000-4000-8000-00000000000a');
select dblink_connect('fpc','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');

-- Ordem 1: a concessão trava a conta e insere; a conversão, na outra conexão, espera.
begin;
select fpc.conceder('5c000000-0000-4000-8000-000000000001','5f000000-0000-4000-8000-000000000001') = 'inserido' as concedeu \gset
select dblink_send_query('fpc',format('select fpc.converter(%L,%L,%L,%L)','5c000000-0000-4000-8000-00000000000a',
 '5d000000-0000-4000-8000-00000000000a',current_setting('fpc.c1'),'fpc-ordem-1'));
select pg_sleep(1.5);
select dblink_is_busy('fpc') = 1 as esperou_1 \gset
commit;
select r as ordem_1 from dblink_get_result('fpc') as t(r text) \gset
select * from dblink_get_result('fpc') as t(r text);
select fpc.exigir(:'concedeu'::boolean and :'esperou_1'::boolean and :'ordem_1' = 'vinculo_ativo'
 and (select perfil from public.usuario where id='5c000000-0000-4000-8000-000000000001')='profissional',
 'CONCORRENCIA_ORDEM_1',format('concedeu=%s esperou=%s resultado=%s',:'concedeu',:'esperou_1',:'ordem_1'));

-- Ordem 2: a conversão trava a conta; a concessão, na outra conexão, espera e é recusada.
begin;
select fpc.converter('5c000000-0000-4000-8000-00000000000a','5d000000-0000-4000-8000-00000000000a',
 current_setting('fpc.c2')::uuid,'fpc-ordem-2') = 'financeiro' as converteu \gset
select dblink_send_query('fpc',$q$select fpc.conceder('5c000000-0000-4000-8000-000000000002','5f000000-0000-4000-8000-000000000001')$q$);
select pg_sleep(1.5);
select dblink_is_busy('fpc') = 1 as esperou_2 \gset
commit;
select r as ordem_2 from dblink_get_result('fpc') as t(r text) \gset
select * from dblink_get_result('fpc') as t(r text);
select fpc.exigir(:'converteu'::boolean and :'esperou_2'::boolean and :'ordem_2' in ('negado','gatilho')
 and not exists(select 1 from cadastro.acesso_paciente where usuario_id='5c000000-0000-4000-8000-000000000002' and revogada_em is null),
 'CONCORRENCIA_ORDEM_2',format('converteu=%s esperou=%s resultado=%s',:'converteu',:'esperou_2',:'ordem_2'));
-- Mesmo sem a trava (escrita direta depois do commit), o gatilho recusa o vínculo.
do $$ begin
 begin
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
   values(gen_random_uuid(),'5f000000-0000-4000-8000-000000000001','5c000000-0000-4000-8000-000000000002','5c000000-0000-4000-8000-00000000000a',fpc.env());
  raise exception 'GATILHO_NAO_RECUSOU';
 exception when insufficient_privilege then null; end;
 raise notice 'CONCORRENCIA_GATILHO_OK';
end $$;
select dblink_disconnect('fpc');
