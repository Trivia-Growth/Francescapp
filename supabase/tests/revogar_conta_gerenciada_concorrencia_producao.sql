\set ON_ERROR_STOP on
-- Duas Administradoras internas, as ÚNICAS com entrada válida, tentam revogar uma à outra ao mesmo
-- tempo (duas conexões reais, dblink). Esquema de produção + migrations novas; dados fictícios
-- gravados de verdade num banco descartável (a outra conexão precisa enxergá-los).
-- Esperado: a primeira revoga; a segunda espera NA TRAVA consultiva (sem lock de linha nenhum,
-- portanto sem deadlock), é autorizada depois dela e recusada. O sistema
-- nunca fica sem Administradora.
\c - supabase_admin
create extension if not exists dblink with schema extensions;
alter table auth.users add column if not exists banned_until timestamptz;
create table if not exists auth.refresh_tokens(id bigserial primary key, user_id varchar(255), session_id uuid references auth.sessions(id) on delete cascade, revoked boolean default false);
alter table auth.refresh_tokens add column if not exists session_id uuid;
grant all on auth.refresh_tokens to postgres;
grant update(banned_until) on auth.users to postgres;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
select vault.create_secret(encode(decode(repeat('46',32),'hex'),'base64'),'ffcmapp.atestado.rvc','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.rvc') on conflict do nothing;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,descricao,exposicao)
 select gen_random_uuid(),'ffcm.acessos.ativo','true'::jsonb,'booleano','Fixture','Fixture','administracao'
 where not exists(select 1 from identidade.configuracao_sistema where chave='ffcm.acessos.ativo');
update identidade.configuracao_sistema set valor='true'::jsonb where chave='ffcm.acessos.ativo';

create schema rvc;
revoke all on schema rvc from public;
create function rvc.exigir(ok boolean,marca text,detalhe text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%_DIVERGENTE %',marca,detalhe; end if; raise notice '%_OK',marca; end $$;
create function rvc.env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"rvc","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function rvc.hmac(email text) returns text language sql as $$
 select rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:hmac:v1:email-concessao:'||email,'UTF8'),
  decode((select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.hmac.email.v1'),'base64'),'sha256'),'base64'),'+/','-_'),'=') $$;
-- Administradora interna já ativa (estado final do caminho de Acessos), com sessão admitida.
create function rvc.admin_interna(id uuid,sid uuid,op uuid) returns void language plpgsql as $$
#variable_conflict use_variable
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role,raw_app_meta_data) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated',jsonb_build_object('ffcm_provisionamento_id',op));
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'administrador');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,motivo_cifrado,vinculada_em)
  values(op,rvc.env(),rvc.hmac(id::text||'@example.test'),'administrador','interno','vinculada',id,rvc.env(),clock_timestamp());
 insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  values(op,id,rvc.env(),rvc.env(),rvc.env(),rvc.hmac(id::text||'@example.test'),'administrador','interno','ativo',op,id,'rvc-'||op,repeat('c',43));
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,op,1,'interno');
end $$;
create function rvc.revogar(ator uuid,sid uuid,op uuid) returns text language plpgsql as $$
declare e jsonb; d jsonb; texto text; mac text; entrada text; r jsonb; req uuid:=gen_random_uuid();
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,
  'amr',jsonb_build_array(jsonb_build_object('method','password')))::text,true);
 e:=jsonb_build_object('request_id',req,'operacao_id',op,'evento_id',gen_random_uuid(),'motivo_cifrado',rvc.env(),'motivo_evento_cifrado',rvc.env());
 entrada:=e::text;
 d:=jsonb_build_object('key_id','rvc','usuario_id',ator,'session_id',sid,'request_id',req,'operacao','api.revogar_acesso_gerenciado',
  'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '25 seconds',
  'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;
 mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('46',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 set local role authenticated;
 r:=api.revogacao_acesso_gerenciado_privado(jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),
  'entrada_canonica',entrada,'dados_canonicos',texto));
 reset role;
 return coalesce(r#>>'{erro,codigo}',r#>>'{dados,estado}');
end $$;

-- Só elas duas são Administradoras com entrada válida.
update public.usuario set ativo=false where perfil='administrador';
select rvc.admin_interna('81000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000001');
select rvc.admin_interna('81000000-0000-4000-8000-000000000002','82000000-0000-4000-8000-000000000002','83000000-0000-4000-8000-000000000002');
select dblink_connect('rvc','host=localhost dbname=postgres user=supabase_admin password=ensaio-descartavel');

-- A1 revoga A2 e segura a transação; A2, na outra conexão, tenta revogar A1 e espera.
begin;
select rvc.revogar('81000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000002') as primeira \gset
select dblink_send_query('rvc',$q$select rvc.revogar('81000000-0000-4000-8000-000000000002','82000000-0000-4000-8000-000000000002','83000000-0000-4000-8000-000000000001')$q$);
select pg_sleep(1.5);
select dblink_is_busy('rvc') = 1 as esperou \gset
-- A espera é NA TRAVA consultiva (antes de qualquer lock de linha), não num lock de linha.
select exists(select 1 from pg_locks where locktype='advisory' and not granted) as na_trava \gset
commit;
select r as segunda from dblink_get_result('rvc') as t(r text) \gset
select * from dblink_get_result('rvc') as t(r text);
select rvc.exigir(:'primeira' = 'revogado' and :'esperou'::boolean and :'na_trava'::boolean and :'segunda' in ('sem_permissao','ultima_administradora')
 and (select estado from identidade.acesso_gerenciado where operacao_id='83000000-0000-4000-8000-000000000001')='ativo'
 and (select ativo from public.usuario where id='81000000-0000-4000-8000-000000000001'),
 'RV_CONCORRENCIA',format('primeira=%s esperou=%s na_trava=%s segunda=%s',:'primeira',:'esperou',:'na_trava',:'segunda'));
select dblink_disconnect('rvc');
