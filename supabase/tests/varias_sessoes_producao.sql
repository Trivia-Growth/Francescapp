\set ON_ERROR_STOP on
-- 20261217500000_varias_sessoes sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de todas as
-- migrations novas (scripts/testar-varias-sessoes-producao-local.sh). Transação desfeita no fim.
-- Dados fictícios; Vault com chave fictícia; Auth com stand-ins. Os auxiliares `rv_*` são os
-- mesmos da prova de revogação de conta (supabase/tests/revogar_conta_gerenciada_producao.sql).
--
-- Fase 1: duas sessões da mesma conta convivem (admissão e consulta por pedido das duas).
-- Fase 2: a saída de uma encerra só aquela; uma sessão não encerra a outra.
-- Fase 3: teto de 5 sessões vigentes: a sexta admissão encerra a mais antiga, audita e a nova
--   fica; a encerrada não volta; repetir a admissão não encerra mais nada; outra conta intacta.
--   3b: o teto vale também na admissão técnica.
-- Fase 4: trocar o perfil da conta derruba todas as sessões dela no pedido seguinte.
-- Fase 5: revogar a conta gerenciada derruba todas as sessões dela (encerradas e recusadas).
-- Fase 6: encerrar o vínculo com o caso tira o caso de todas as sessões da conta.
-- Fase 7: acesso direto: authenticated não encerra, não insere sessão nem executa o gatilho;
--   inserção sem JWT não encerra nada; ACL e dono do gatilho.
--   vigente a própria se revoga e a sessão dela cai.
-- Fase F: acesso direto: `authenticated` não lê o histórico nem executa a ponte Auth ou o estado.
\c - supabase_admin
begin;
alter table auth.users add column if not exists banned_until timestamptz;
create table if not exists auth.refresh_tokens(id bigserial primary key, user_id varchar(255), session_id uuid references auth.sessions(id) on delete cascade, revoked boolean default false);
alter table auth.refresh_tokens add column if not exists session_id uuid;
grant all on auth.refresh_tokens to postgres;
grant update(banned_until) on auth.users to postgres;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('44',32),'hex'),'base64'),'ffcmapp.atestado.rv','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.rv') on conflict do nothing;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,descricao,exposicao)
 select gen_random_uuid(),'ffcm.acessos.ativo','true'::jsonb,'booleano','Fixture','Fixture','administracao'
 where not exists(select 1 from identidade.configuracao_sistema where chave='ffcm.acessos.ativo');
update identidade.configuracao_sistema set valor='true'::jsonb where chave='ffcm.acessos.ativo';

create function pg_temp.rv_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"rv","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function pg_temp.rv_hmac(email text) returns text language sql as $$
 select rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:hmac:v1:email-concessao:'||email,'UTF8'),
  decode((select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.hmac.email.v1'),'base64'),'sha256'),'base64'),'+/','-_'),'=') $$;
create function pg_temp.rv_claims(ator uuid,sid uuid,metodo text) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,
  'amr',jsonb_build_array(jsonb_build_object('method',metodo)))::text,true)::void $$;
create function pg_temp.rv_metodo(ator uuid) returns text language sql as $$
 select case when exists(select 1 from identidade.acesso_gerenciado g where g.usuario_id=ator and g.metodo='interno') then 'password' else 'oauth' end $$;
create function pg_temp.rv_assinar(e jsonb,acao text,chave text default repeat('44',32)) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','rv','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(chave,'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
create function pg_temp.rv_ator(id uuid,sid uuid,perfil text) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,pg_temp.rv_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.rv_env(),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
 return c;
end $$;
-- Chamada atestada como `authenticated`; {excecao: SQLSTATE} quando a RPC levanta.
create function pg_temp.rv_rpc(ator uuid,sid uuid,wrapper text,acao text,e jsonb,chave text default repeat('44',32)) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform pg_temp.rv_claims(ator,sid,pg_temp.rv_metodo(ator));
 t:=pg_temp.rv_assinar(jsonb_build_object('request_id',req)||e,acao,chave);
 begin
  set local role authenticated;
  execute format('select api.%I($1)',wrapper) into r using t;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('rv_req',req);
end $$;
create function pg_temp.rv_mudar(ator uuid,sid uuid,acao text,op uuid,ev uuid default gen_random_uuid()) returns jsonb language sql as $$
 select pg_temp.rv_rpc(ator,sid,'revogacao_acesso_gerenciado_privado',acao,jsonb_build_object('operacao_id',op,'evento_id',ev,
  'motivo_cifrado',pg_temp.rv_env(),'motivo_evento_cifrado',pg_temp.rv_env())) $$;
create function pg_temp.rv_ok(r jsonb,rotulo text) returns jsonb language plpgsql as $$
begin if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if; return r; end $$;
create function pg_temp.rv_codigo(r jsonb,codigo text,rotulo text) returns void language plpgsql as $$
begin
 if r ? 'dados' or r->>'ok' = 'true' or r#>>'{erro,codigo}' is distinct from codigo then raise exception '%_NEGATIVA %',rotulo,r; end if;
end $$;
create function pg_temp.rv_auditoria(uuid,text,text) returns boolean language sql as $$
 select exists(select 1 from auditoria.evento e where e.request_id=$1 and e.acao=$2 and e.resultado=$3) $$;
create function pg_temp.rv_admitir(ator uuid,sid uuid,metodo text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 perform pg_temp.rv_claims(ator,sid,metodo);
 set local role authenticated;
 if metodo='password' then r:=api.admitir_sessao_interna_nativa(gen_random_uuid());
 else r:=api.consultar_sessao_nativa(gen_random_uuid()); end if;
 reset role;
 return r;
end $$;
-- Consulta de sessão gerenciada, como a Edge faz a cada pedido (não admite).
create function pg_temp.rv_contexto(ator uuid,sid uuid,metodo text) returns jsonb language plpgsql as $$
begin perform pg_temp.rv_claims(ator,sid,metodo); return identidade.contexto_acesso_vigente(false); end $$;
-- Conta interna pelo caminho real de Acessos (reserva, Auth stand-in, confirmação, OTP, entrada).
create function pg_temp.rv_criar_interno(admin uuid,sadmin uuid,funcao text,email text,op uuid,alvo uuid,sid uuid) returns jsonb language plpgsql as $$
#variable_conflict use_variable
declare e jsonb; r jsonb; sessao jsonb; pre uuid := gen_random_uuid();
begin
 e:=jsonb_build_object('operacao_id',op,'usuario_id',alvo,'nome_cifrado',pg_temp.rv_env(),'email_cifrado',pg_temp.rv_env(),
  'motivo_cifrado',pg_temp.rv_env(),'email_hmac',pg_temp.rv_hmac(email),'funcao',funcao,'metodo','interno',
  'chave_idempotencia','rv-chave-'||op,'digest_idempotencia',repeat('a',43),
  'email_concessao_cifrado',pg_temp.rv_env(),'motivo_concessao_cifrado',pg_temp.rv_env());
 perform pg_temp.rv_ok(pg_temp.rv_rpc(admin,sadmin,'acesso_gerenciado_privado','api.reservar_acesso_gerenciado',e),'RESERVA_'||funcao);
 insert into auth.users(id,email,aud,role,raw_app_meta_data) values(alvo,email,'authenticated','authenticated',jsonb_build_object('ffcm_provisionamento_id',op));
 perform pg_temp.rv_ok(pg_temp.rv_rpc(admin,sadmin,'acesso_gerenciado_privado','api.confirmar_acesso_gerenciado',
  jsonb_build_object('operacao_id',op,'usuario_id',alvo,'resultado_auth','criado')),'CONFIRMACAO_'||funcao);
 -- A sessão anterior à troca da senha não pode ser admitida.
 -- (a barreira do banco recusa sessão de senha anterior à ativação).
 insert into auth.sessions(id,user_id) values(pre,alvo);
 update auth.users set email_confirmed_at=clock_timestamp() where id=alvo;
 perform pg_temp.rv_claims(alvo,pre,'otp');
 if has_function_privilege('authenticated','api.confirmar_email_acesso_interno_nativo(uuid)','execute')
    or has_function_privilege('authenticated','api.primeiro_acesso_interno(uuid,uuid,uuid,boolean)','execute')
    or has_function_privilege('anon','api.primeiro_acesso_interno(uuid,uuid,uuid,boolean)','execute')
    then raise exception 'ATIVACAO_DIRETA_INDEVIDA'; end if;
 set local role service_role;
 if api.primeiro_acesso_interno(alvo,gen_random_uuid(),gen_random_uuid(),true)
    or not api.primeiro_acesso_interno(alvo,op,gen_random_uuid(),false)
    or not api.primeiro_acesso_interno(alvo,op,gen_random_uuid(),true)
    or api.primeiro_acesso_interno(alvo,op,gen_random_uuid(),true)
    then raise exception 'TROCA_INICIAL_%',funcao; end if;
 reset role;
 delete from auth.sessions where id=pre;
 insert into auth.sessions(id,user_id) values(sid,alvo);
 sessao:=pg_temp.rv_admitir(alvo,sid,'password');
 if sessao is null then raise exception 'ENTRADA_INTERNA_%',funcao; end if;
 return sessao;
end $$;
-- Consulta da sessão como a Edge faz a cada pedido.
create function pg_temp.vs_pedido(ator uuid,sid uuid,metodo text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 perform pg_temp.rv_claims(ator,sid,metodo);
 set local role authenticated;
 r:=api.consultar_sessao_pedido_nativa(gen_random_uuid(),'GET /api/sessao',false);
 reset role;
 return r;
end $$;
-- Nova sessão Auth e admissão pela RPC real da entrada: Google (`oauth`), interna (`password`) ou
-- técnica (`tecnica`: senha pela admissão de /api/auth/tecnica).
create function pg_temp.vs_entrar(ator uuid,sid uuid,metodo text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 insert into auth.sessions(id,user_id) values(sid,ator);
 perform pg_temp.rv_claims(ator,sid,case when metodo='tecnica' then 'password' else metodo end);
 set local role authenticated;
 if metodo='password' then r:=api.admitir_sessao_interna_nativa(gen_random_uuid());
 else r:=api.admitir_sessao_nativa(gen_random_uuid()); end if;
 reset role;
 return r;
end $$;
create function pg_temp.vs_vigentes(ator uuid) returns bigint language sql as $$
 select count(*) from identidade.sessao where usuario_id=ator and revogada_em is null and encerrada_em is null $$;
-- Ids DECRESCENTES com a ordem de admissão: um teto que ordenasse por session_id erraria a saída.
create function pg_temp.vs_s(n integer) returns uuid language sql as $$
 select ('5e200000-0000-4000-8000-'||lpad((100-n)::text,12,'0'))::uuid $$;

-- Atores: Administradora A (Google); G, profissional Google, para as sessões; P (profissional
-- interna gerenciada) para a revogação; Q (profissional interna) com vínculo ao caso.
select pg_temp.rv_ator('5e100000-0000-4000-8000-00000000000a','5e200000-0000-4000-8000-00000000000a','administrador');
select pg_temp.rv_ator('5e100000-0000-4000-8000-000000000001',pg_temp.vs_s(1),'profissional');
select pg_temp.rv_criar_interno('5e100000-0000-4000-8000-00000000000a','5e200000-0000-4000-8000-00000000000a','profissional','p-vs@example.test',
 '5e300000-0000-4000-8000-0000000000b1','5e100000-0000-4000-8000-0000000000b1','5e200000-0000-4000-8000-0000000000b1');
select pg_temp.rv_criar_interno('5e100000-0000-4000-8000-00000000000a','5e200000-0000-4000-8000-00000000000a','profissional','q-vs@example.test',
 '5e300000-0000-4000-8000-0000000000c1','5e100000-0000-4000-8000-0000000000c1','5e200000-0000-4000-8000-0000000000c1');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('5ea00000-0000-4000-8000-000000000001','lote-vs','5e100000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('5ea00000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values('5e400000-0000-4000-8000-000000000001',pg_temp.rv_env(),'5e100000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 ('5e500000-0000-4000-8000-0000000000c1','5e400000-0000-4000-8000-000000000001','5e100000-0000-4000-8000-0000000000c1','5e100000-0000-4000-8000-00000000000a',pg_temp.rv_env());

-- FASE 1: duas sessões convivem ---------------------------------------------------------------
do $$
declare g uuid:='5e100000-0000-4000-8000-000000000001'; r jsonb;
begin
 r:=pg_temp.vs_entrar(g,pg_temp.vs_s(2),'oauth');
 if r->>'session_id' is distinct from pg_temp.vs_s(2)::text then raise exception '1_ADMISSAO_SEGUNDA %',r; end if;
 if pg_temp.vs_pedido(g,pg_temp.vs_s(1),'oauth') is null then raise exception '1_PRIMEIRA_CAIU'; end if;
 if pg_temp.vs_pedido(g,pg_temp.vs_s(2),'oauth')->>'session_id' is distinct from pg_temp.vs_s(2)::text then raise exception '1_SEGUNDA_RECUSADA'; end if;
 if pg_temp.vs_vigentes(g)<>2 then raise exception '1_VIGENTES %',pg_temp.vs_vigentes(g); end if;
 -- Auditadas: a admissão da segunda e as consultas por pedido das duas.
 if not exists(select 1 from auditoria.evento where acao='admitir_sessao_nativa' and objeto_id=pg_temp.vs_s(2) and resultado='permitido' and ator_usuario_id=g)
  or (select count(distinct objeto_id) from auditoria.evento where acao='consultar_sessao_pedido' and ator_usuario_id=g and resultado='permitido'
   and objeto_id in (pg_temp.vs_s(1),pg_temp.vs_s(2)))<>2 then raise exception '1_AUDITORIA'; end if;
 raise notice 'VS_FASE_1_CONVIVEM_OK';
end $$;

-- FASE 2: sair de uma não derruba a outra -----------------------------------------------------
do $$
declare g uuid:='5e100000-0000-4000-8000-000000000001'; r boolean;
begin
 -- Negativo: a sessão 2 não encerra a 1 (o alvo precisa ser a sessão do próprio token).
 perform pg_temp.rv_claims(g,pg_temp.vs_s(2),'oauth');
 set local role authenticated;
 r:=api.encerrar_sessao_nativa(pg_temp.vs_s(1),gen_random_uuid());
 reset role;
 if r or pg_temp.vs_pedido(g,pg_temp.vs_s(1),'oauth') is null then raise exception '2_OUTRA_ENCERROU'; end if;
 -- A sessão 1 sai.
 perform pg_temp.rv_claims(g,pg_temp.vs_s(1),'oauth');
 set local role authenticated;
 r:=api.encerrar_sessao_nativa(pg_temp.vs_s(1),gen_random_uuid());
 reset role;
 if not r then raise exception '2_SAIDA_RECUSADA'; end if;
 if pg_temp.vs_pedido(g,pg_temp.vs_s(1),'oauth') is not null then raise exception '2_SAIDA_VIVA'; end if;
 if pg_temp.vs_pedido(g,pg_temp.vs_s(2),'oauth') is null then raise exception '2_OUTRA_CAIU'; end if;
 if not exists(select 1 from auditoria.evento where acao='encerrar_sessao_nativa' and objeto_id=pg_temp.vs_s(1) and ator_usuario_id=g) then raise exception '2_AUDITORIA'; end if;
 raise notice 'VS_FASE_2_SAIDA_DE_UMA_OK';
end $$;

-- FASE 3: teto de 5 sessões vigentes ----------------------------------------------------------
do $$
declare g uuid:='5e100000-0000-4000-8000-000000000001'; a uuid:='5e100000-0000-4000-8000-00000000000a'; i integer;
begin
 -- Vigentes: 2. Mais quatro: 6..? Não: 2,3,4,5,6 = 5, no teto, nada sai.
 for i in 3..6 loop
  if pg_temp.vs_entrar(g,pg_temp.vs_s(i),'oauth') is null then raise exception '3_ADMISSAO_%',i; end if;
 end loop;
 if pg_temp.vs_vigentes(g)<>5 or exists(select 1 from auditoria.evento where acao='encerrar_sessao_excedente' and ator_usuario_id=g) then
  raise exception '3_NO_TETO_ENCERROU %',pg_temp.vs_vigentes(g); end if;
 -- A sexta vigente: a mais antiga (2) sai; a nova (7) fica.
 if pg_temp.vs_entrar(g,pg_temp.vs_s(7),'oauth')->>'session_id' is distinct from pg_temp.vs_s(7)::text then raise exception '3_NOVA_RECUSADA'; end if;
 if pg_temp.vs_vigentes(g)<>5 then raise exception '3_VIGENTES %',pg_temp.vs_vigentes(g); end if;
 if (select encerrada_em from identidade.sessao where session_id=pg_temp.vs_s(2)) is null
  or pg_temp.vs_pedido(g,pg_temp.vs_s(2),'oauth') is not null then raise exception '3_MAIS_ANTIGA_VIVA'; end if;
 for i in 3..7 loop
  if pg_temp.vs_pedido(g,pg_temp.vs_s(i),'oauth') is null then raise exception '3_SESSAO_%_CAIU',i; end if;
 end loop;
 if (select count(*) from auditoria.evento where acao='encerrar_sessao_excedente' and ator_usuario_id=g
   and objeto_id=pg_temp.vs_s(2) and resultado='permitido' and tipo_objeto='sessao')<>1
  or (select count(*) from auditoria.evento where acao='encerrar_sessao_excedente' and ator_usuario_id=g)<>1 then raise exception '3_AUDITORIA'; end if;
 -- A encerrada pelo teto não volta; repetir a admissão de uma vigente não encerra mais nada.
 if pg_temp.rv_admitir(g,pg_temp.vs_s(2),'oauth') is not null then raise exception '3_ENCERRADA_VOLTOU'; end if;
 perform pg_temp.rv_claims(g,pg_temp.vs_s(7),'oauth');
 set local role authenticated;
 perform api.admitir_sessao_nativa(gen_random_uuid());
 reset role;
 if pg_temp.vs_vigentes(g)<>5 or (select count(*) from auditoria.evento where acao='encerrar_sessao_excedente' and ator_usuario_id=g)<>1 then raise exception '3_REPETICAO'; end if;
 -- Outra conta intacta.
 if pg_temp.vs_pedido(a,'5e200000-0000-4000-8000-00000000000a','oauth') is null then raise exception '3_OUTRA_CONTA'; end if;
 raise notice 'VS_FASE_3_TETO_OK';
end $$;

-- FASE 3b: teto na admissão técnica ----------------------------------------------------------
do $$
declare t uuid:='5e700000-0000-4000-8000-000000000001'; ct uuid:='5e700000-0000-4000-8000-0000000000c1'; i integer;
 st uuid[]:=array(select ('5e800000-0000-4000-8000-'||lpad((50-g)::text,12,'0'))::uuid from generate_series(1,6) g);
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(t,'t-vs@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into public.usuario(id,perfil) values(t,'administrador');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,motivo_cifrado,vinculada_em)
  values(ct,pg_temp.rv_env(),md5(t::text),'administrador','tecnica','vinculada',t,pg_temp.rv_env(),clock_timestamp());
 insert into identidade.excecao_tecnica(usuario_id,concessao_id,motivo_cifrado) values(t,ct,pg_temp.rv_env());
 for i in 1..6 loop
  if pg_temp.vs_entrar(t,st[i],'tecnica')->>'session_id' is distinct from st[i]::text then raise exception '3B_ADMISSAO_%',i; end if;
 end loop;
 if pg_temp.vs_vigentes(t)<>5 or (select encerrada_em from identidade.sessao where session_id=st[1]) is null
  or pg_temp.vs_pedido(t,st[1],'password') is not null or pg_temp.vs_pedido(t,st[6],'password') is null
  or pg_temp.vs_pedido(t,st[2],'password') is null then raise exception '3B_TETO_TECNICA'; end if;
 raise notice 'VS_FASE_3B_TECNICA_OK';
end $$;

-- A leitura de poda ocorre após o gatilho, ainda na transação da admissão.
-- Uma falha nessa leitura deve reverter o encerramento, a admissão e a auditoria.
do $$
declare t uuid:='5e700000-0000-4000-8000-000000000001';
 antiga uuid:='5e800000-0000-4000-8000-000000000048';
 nova uuid:=gen_random_uuid(); eventos_antes bigint;
begin
 select count(*) into eventos_antes from auditoria.evento where ator_usuario_id=t;
 if pg_temp.vs_vigentes(t)<>5 or not exists(select 1 from identidade.sessao where session_id=antiga and encerrada_em is null)
 then raise exception '3B_ATOMICA_FIXTURE'; end if;
 insert into auth.sessions(id,user_id) values(nova,t);
 begin
  execute $ddl$
    create or replace function api.sessoes_cookie_encerradas(p_sessoes uuid[]) returns uuid[]
    language plpgsql stable security definer set search_path = '' set row_security = on as $fn$
    begin
      if not exists(select 1 from identidade.sessao s where s.session_id=p_sessoes[1] and s.encerrada_em is not null)
      then raise exception '3B_ATOMICA_GATILHO_NAO_EXECUTOU'; end if;
      raise exception using errcode='PT503', message='FALHA_FICTICIA_NA_LEITURA';
    end $fn$
  $ddl$;
  perform pg_temp.rv_claims(t,nova,'password');
  set local role authenticated;
  perform api.admitir_sessao_com_poda('equipe',gen_random_uuid(),array[antiga]);
  raise exception '3B_ATOMICA_FALHA_NAO_CHEGOU_AO_CLIENTE';
 exception when sqlstate 'PT503' then
  reset role;
 end;
 if pg_temp.vs_vigentes(t)<>5 or exists(select 1 from identidade.sessao where session_id=nova)
  or exists(select 1 from identidade.sessao where session_id=antiga and encerrada_em is not null)
  or (select count(*) from auditoria.evento where ator_usuario_id=t)<>eventos_antes
 then raise exception '3B_ATOMICA_EFEITO_PARCIAL'; end if;
 raise notice 'VS_FASE_3B_ADMISSAO_ATOMICA_OK';
end $$;

-- FASE 3c: sessão encerrada não altera a inscrição compartilhada --------------------------------
do $$
declare g uuid:='5e100000-0000-4000-8000-000000000001';
 antiga uuid:=pg_temp.vs_s(2); ativa uuid:=pg_temp.vs_s(4); outra uuid:=pg_temp.vs_s(5);
 endpoint text:='https://fcm.googleapis.com/fcm/send/varias-sessoes-fixture';
 credenciais jsonb:=jsonb_build_object('endpoint',endpoint,'p256dh','B'||repeat('A',86),'segredo',repeat('Q',22));
 dispositivo jsonb:=jsonb_build_object('endpoint',endpoint); acao text; r jsonb; encerradas uuid[];
begin
 update identidade.configuracao_sistema set valor='true' where chave='ffcm.avisos_aparelho.ativo';
 perform pg_temp.rv_claims(g,ativa,'oauth');
 set local role authenticated;
 r:=api.avisos_aparelho(ativa,gen_random_uuid(),'inscrever',credenciais);
 encerradas:=api.sessoes_cookie_encerradas(array[antiga,ativa,'5e800000-0000-4000-8000-000000000049'::uuid]);
 reset role;
 if r->>'inscrito' is distinct from 'true' or encerradas is distinct from array[antiga] then
  raise exception '3C_INSCRICAO_OU_PODA'; end if;
 set local role service_role;
 encerradas:=api.sessoes_cookie_orfas(g,array[antiga,ativa]);
 reset role;
 if encerradas is distinct from array[antiga] then raise exception '3C_PONTE_ORFA'; end if;
 foreach acao in array array['inscrever','consultar','remover'] loop
  perform pg_temp.rv_claims(g,antiga,'oauth');
  set local role authenticated;
  r:=api.avisos_aparelho(antiga,gen_random_uuid(),acao,case when acao='inscrever' then credenciais else dispositivo end);
  reset role;
  if r#>>'{erro,codigo}' is distinct from 'nao_autenticado' then raise exception '3C_ENCERRADA_AGE_%',acao; end if;
 end loop;
 if (select sessao_id from identidade.inscricao_aparelho where inscricao_aparelho.endpoint=dispositivo->>'endpoint')
  is distinct from ativa then raise exception '3C_INSCRICAO_ALTERADA'; end if;
 perform pg_temp.rv_claims(g,outra,'oauth');
 set local role authenticated;
 r:=api.avisos_aparelho(outra,gen_random_uuid(),'consultar',dispositivo);
 reset role;
 if r->>'inscrito' is distinct from 'true'
  or (select sessao_id from identidade.inscricao_aparelho where inscricao_aparelho.endpoint=dispositivo->>'endpoint')
  is distinct from outra then raise exception '3C_VIGENTE_NAO_REASSUMIU'; end if;
 perform pg_temp.rv_claims(g,outra,'oauth');
 set local role authenticated;
 if not api.encerrar_sessao_nativa(outra,gen_random_uuid()) then raise exception '3C_SAIDA'; end if;
 reset role;
 perform operacao.avisos_aparelho_varrer();
 insert into operacao.aviso_aparelho_fila (usuario_id,tipo,rota,chave) values(g,'turno_aberto','#home','varias-sessoes');
 set local role ffcmapp_avisos_aparelho_executor;
 r:=operacao.avisos_aparelho_reservar(100);
 reset role;
 if not exists (select 1 from jsonb_array_elements(r) a where a->>'endpoint'=dispositivo->>'endpoint')
  then raise exception '3C_VARREDURA_PERDEU_INSCRICAO_COMPARTILHADA'; end if;
 perform pg_temp.rv_claims(g,outra,'oauth');
 set local role authenticated;
 r:=api.avisos_aparelho(outra,gen_random_uuid(),'remover',dispositivo);
 reset role;
 if r#>>'{erro,codigo}' is distinct from 'nao_autenticado' then raise exception '3C_SAIDA_ALTEROU_AVISOS'; end if;
 perform pg_temp.rv_claims(g,ativa,'oauth');
 set local role authenticated;
 r:=api.avisos_aparelho(ativa,gen_random_uuid(),'remover',dispositivo);
 reset role;
 if r->>'inscrito' is distinct from 'false' then raise exception '3C_REMOCAO_EXPLICITA'; end if;
 raise notice 'VS_FASE_3C_AVISOS_E_PODA_OK';
end $$;

-- Uma inscrição legada sem admissão não reserva entrega. Pode ser retomada
-- pela mesma conta ao reapresentar o endpoint com sua sessão admitida.
do $$
declare g uuid:='5e100000-0000-4000-8000-000000000001';
 legada uuid:=gen_random_uuid(); ativa uuid:=pg_temp.vs_s(4);
 ep text:='https://fcm.googleapis.com/fcm/send/legada-fixture'; r jsonb;
begin
 insert into auth.sessions(id,user_id) values(legada,g);
 insert into identidade.inscricao_aparelho(usuario_id,sessao_id,endpoint,p256dh,segredo)
 values(g,legada,ep,'B'||repeat('A',86),repeat('Q',22));
 perform operacao.avisos_aparelho_varrer();
 insert into operacao.aviso_aparelho_fila(usuario_id,tipo,rota,chave) values(g,'turno_aberto','#home','legada-sem-admissao');
 set local role ffcmapp_avisos_aparelho_executor;
 r:=operacao.avisos_aparelho_reservar(100);
 reset role;
 if exists(select 1 from jsonb_array_elements(r) x where x->>'endpoint'=ep) then raise exception '3D_LEGADA_RESERVOU'; end if;
 perform pg_temp.rv_claims(g,ativa,'oauth');
 set local role authenticated;
 r:=api.avisos_aparelho(ativa,gen_random_uuid(),'consultar',jsonb_build_object('endpoint',ep));
 reset role;
 if r->>'inscrito' is distinct from 'true' then raise exception '3D_LEGADA_NAO_REASSUMIDA'; end if;
 insert into operacao.aviso_aparelho_fila(usuario_id,tipo,rota,chave) values(g,'turno_aberto','#home','legada-reassociada');
 set local role ffcmapp_avisos_aparelho_executor;
 r:=operacao.avisos_aparelho_reservar(100);
 reset role;
 if not exists(select 1 from jsonb_array_elements(r) x where x->>'endpoint'=ep) then raise exception '3D_LEGADA_REASSOCIADA_NAO_RESERVOU'; end if;
 raise notice 'VS_FASE_3D_LEGADO_SEM_ADMISSAO_OK';
end $$;

-- FASE 4: trocar o perfil derruba todas -------------------------------------------------------
do $$
declare g uuid:='5e100000-0000-4000-8000-000000000001'; i integer; r jsonb;
 ep text:='https://fcm.googleapis.com/fcm/send/legada-fixture';
begin
 update public.usuario set perfil='administrador', versao=versao+1 where id=g;
 for i in 3..7 loop
  if pg_temp.vs_pedido(g,pg_temp.vs_s(i),'oauth') is not null then raise exception '4_SESSAO_%_VIVA',i; end if;
 end loop;
 perform pg_temp.rv_claims(g,pg_temp.vs_s(4),'oauth');
 set local role authenticated;
 r:=api.avisos_aparelho(pg_temp.vs_s(4),gen_random_uuid(),'consultar');
 reset role;
 if r#>>'{erro,codigo}' is distinct from 'nao_autenticado' then raise exception '4_PERFIL_ALTEROU_AVISOS'; end if;
 -- O evento combina com o perfil NOVO. O endpoint só tem sessão da concessão anterior.
 insert into operacao.aviso_aparelho_fila(usuario_id,tipo,rota,chave) values(g,'resumo_atencao','#home','troca-perfil');
 set local role ffcmapp_avisos_aparelho_executor;
 r:=operacao.avisos_aparelho_reservar(100);
 reset role;
 if exists(select 1 from jsonb_array_elements(r) x where x->>'endpoint'=ep) then raise exception '4_PERFIL_RESERVOU'; end if;
 perform operacao.avisos_aparelho_varrer();
 if exists(select 1 from identidade.inscricao_aparelho where endpoint=ep) then raise exception '4_PERFIL_VARREDURA'; end if;
 raise notice 'VS_FASE_4_PERFIL_OK';
end $$;

-- Com o subject original e a conta ativa, o Google gerenciado perde acesso ao
-- mudar de domínio, perder a verificação ou apresentar outro e-mail. A reserva aplica os três negativos.
do $$
declare g uuid:='5e100000-0000-4000-8000-0000000000d1'; sid uuid:=gen_random_uuid();
 admin uuid:='5e100000-0000-4000-8000-00000000000a'; concessao uuid;
 ep text:='https://fcm.googleapis.com/fcm/send/google-workspace-fixture'; r jsonb;
 dados_google jsonb; invalida jsonb; i integer:=0;
begin
 concessao:=pg_temp.rv_ator(g,sid,'administrador');
 insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,
  funcao,metodo,estado,subject_google,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values(gen_random_uuid(),g,pg_temp.rv_env(),pg_temp.rv_env(),pg_temp.rv_env(),pg_temp.rv_hmac(g::text||'@example.test'),
  'administrador','google_workspace','ativo','g-'||g,concessao,admin,'fixture-google-varias-sessoes',repeat('v',43));
 if pg_temp.vs_pedido(g,sid,'oauth') is null then raise exception '4B_GOOGLE_ATIVO_INDISPONIVEL'; end if;
 perform pg_temp.rv_claims(g,sid,'oauth');
 set local role authenticated;
 r:=api.avisos_aparelho(sid,gen_random_uuid(),'inscrever',jsonb_build_object('endpoint',ep,'p256dh','B'||repeat('A',86),'segredo',repeat('Q',22)));
 reset role;
 if r->>'inscrito' is distinct from 'true' then raise exception '4B_GOOGLE_INSCRICAO_ATIVA'; end if;
 insert into operacao.aviso_aparelho_fila(usuario_id,tipo,rota,chave) values(g,'resumo_atencao','#home','google-antes');
 set local role ffcmapp_avisos_aparelho_executor;
 r:=operacao.avisos_aparelho_reservar(100);
 reset role;
 if not exists(select 1 from jsonb_array_elements(r) x where x->>'endpoint'=ep) then raise exception '4B_GOOGLE_ATIVO_NAO_RESERVOU'; end if;
 select identity_data into strict dados_google from auth.identities where user_id=g and provider='google';
 foreach invalida in array array[jsonb_set(dados_google,'{custom_claims,hd}','"externo.example.test"'),
  jsonb_set(dados_google,'{email_verified}','false'),
  jsonb_set(dados_google,'{email}','"outro-verificado@example.test"')] loop
  i:=i+1;
  update auth.identities set identity_data=invalida where user_id=g and provider='google';
  if pg_temp.vs_pedido(g,sid,'oauth') is not null then raise exception '4B_GOOGLE_PEDIDO_%',i; end if;
  insert into operacao.aviso_aparelho_fila(usuario_id,tipo,rota,chave) values(g,'resumo_atencao','#home','google-invalido-'||i);
  set local role ffcmapp_avisos_aparelho_executor;
  r:=operacao.avisos_aparelho_reservar(100);
  reset role;
  if exists(select 1 from jsonb_array_elements(r) x where x->>'endpoint'=ep) then raise exception '4B_GOOGLE_RESERVOU_%',i; end if;
 end loop;
 raise notice 'VS_FASE_4B_GOOGLE_WORKSPACE_OK';
end $$;

-- FASE 5: revogar a conta derruba todas -------------------------------------------------------
do $$
declare p uuid:='5e100000-0000-4000-8000-0000000000b1'; opp uuid:='5e300000-0000-4000-8000-0000000000b1';
 a uuid:='5e100000-0000-4000-8000-00000000000a'; sa uuid:='5e200000-0000-4000-8000-00000000000a';
 p1 uuid:='5e200000-0000-4000-8000-0000000000b1'; p2 uuid:='5e200000-0000-4000-8000-0000000000b2'; r jsonb;
 ep text:='https://fcm.googleapis.com/fcm/send/revogacao-fixture';
begin
 if pg_temp.vs_entrar(p,p2,'password') is null then raise exception '5_SEGUNDA_RECUSADA'; end if;
 if pg_temp.vs_pedido(p,p1,'password') is null or pg_temp.vs_pedido(p,p2,'password') is null then raise exception '5_ANTES'; end if;
 perform pg_temp.rv_claims(p,p1,'password');
 set local role authenticated;
 r:=api.avisos_aparelho(p1,gen_random_uuid(),'inscrever',jsonb_build_object('endpoint',ep,'p256dh','B'||repeat('A',86),'segredo',repeat('Q',22)));
 reset role;
 if r->>'inscrito' is distinct from 'true' then raise exception '5_ANTES_INSCRICAO'; end if;
 insert into operacao.aviso_aparelho_fila(usuario_id,tipo,rota,chave) values(p,'turno_aberto','#home','revogar-fixture');
 r:=pg_temp.rv_ok(pg_temp.rv_mudar(a,sa,'api.revogar_acesso_gerenciado',opp),'5_REVOGAR');
 set local role ffcmapp_avisos_aparelho_executor;
 r:=operacao.avisos_aparelho_reservar(100);
 reset role;
 if exists(select 1 from jsonb_array_elements(r) x where x->>'endpoint'=ep) then raise exception '5_REVOGACAO_RESERVOU'; end if;
 if pg_temp.vs_pedido(p,p1,'password') is not null or pg_temp.vs_pedido(p,p2,'password') is not null then raise exception '5_SESSAO_VIVA'; end if;
 if pg_temp.vs_vigentes(p)<>0 then raise exception '5_VIGENTES %',pg_temp.vs_vigentes(p); end if;
 if pg_temp.vs_pedido(a,sa,'oauth') is null then raise exception '5_ADMINISTRADORA_CAIU'; end if;
 raise notice 'VS_FASE_5_REVOGACAO_OK';
end $$;

-- FASE 6: encerrar o vínculo tira o caso de todas ---------------------------------------------
do $$
declare q uuid:='5e100000-0000-4000-8000-0000000000c1'; a uuid:='5e100000-0000-4000-8000-00000000000a';
 q1 uuid:='5e200000-0000-4000-8000-0000000000c1'; q2 uuid:='5e200000-0000-4000-8000-0000000000c2'; caso text:='5e400000-0000-4000-8000-000000000001';
begin
 if pg_temp.vs_entrar(q,q2,'password') is null then raise exception '6_SEGUNDA_RECUSADA'; end if;
 if pg_temp.rv_rpc(q,q1,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20))::text not like '%'||caso||'%'
  or pg_temp.rv_rpc(q,q2,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20))::text not like '%'||caso||'%' then raise exception '6_ANTES'; end if;
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id=a, motivo_revogacao_cifrado=pg_temp.rv_env(), versao=versao+1
  where id='5e500000-0000-4000-8000-0000000000c1';
 if pg_temp.rv_rpc(q,q1,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20))::text like '%'||caso||'%'
  or pg_temp.rv_rpc(q,q2,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20))::text like '%'||caso||'%' then raise exception '6_CASO_VISIVEL'; end if;
 raise notice 'VS_FASE_6_VINCULO_OK';
end $$;

-- FASE 7: acesso direto -----------------------------------------------------------------------
do $$
declare a uuid:='5e100000-0000-4000-8000-00000000000a'; sa uuid:='5e200000-0000-4000-8000-00000000000a'; n integer; i integer;
begin
 perform pg_temp.rv_claims(a,sa,'oauth');
 set local role authenticated;
 begin update identidade.sessao set encerrada_em=clock_timestamp() where usuario_id=a; get diagnostics n=row_count;
  if n>0 then raise exception '7_SESSAO_ALTERADA'; end if;
 exception when insufficient_privilege then null; end;
 begin insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
  select gen_random_uuid(),a,concessao_id,1,'google_workspace' from identidade.sessao where session_id=sa;
  raise exception '7_SESSAO_INSERIDA';
 exception when insufficient_privilege then null; end;
 begin insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  values(gen_random_uuid(),a,'encerrar_sessao_excedente','sessao',sa,'permitido',gen_random_uuid());
  raise exception '7_AUDITORIA_FORJADA';
 exception when insufficient_privilege then null; end;
 reset role;
 -- Inserção sem JWT (fixture de superusuário): o gatilho não encerra nada.
 perform set_config('request.jwt.claims','',true);
 for i in 1..6 loop
  insert into auth.sessions(id,user_id) values(('5e600000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,a);
  insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
   select ('5e600000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,a,concessao_id,1,'google_workspace' from identidade.sessao where session_id=sa;
 end loop;
 if pg_temp.vs_vigentes(a)<>7 then raise exception '7_SEM_JWT_ENCERROU %',pg_temp.vs_vigentes(a); end if;
 if exists(select 1 from unnest(array['anon','authenticated','service_role','ffcmapp_avisos_aparelho_executor',
     'ffcmapp_avisos_aparelho_owner','ffcmapp_avisos_aparelho_api_owner']) papel
   where has_function_privilege(papel,'identidade.hmac_email_concessao(text,text)','EXECUTE')
     or has_function_privilege(papel,'identidade.email_concessao_confere(text,text)','EXECUTE'))
  or has_function_privilege('anon','api.admitir_sessao_com_poda(text,uuid,uuid[])','EXECUTE')
  or not has_function_privilege('authenticated','api.admitir_sessao_com_poda(text,uuid,uuid[])','EXECUTE')
  or (select prosecdef from pg_proc where oid='api.admitir_sessao_com_poda(text,uuid,uuid[])'::regprocedure)
  or has_function_privilege('authenticated','api.sessoes_cookie_orfas(uuid,uuid[])','EXECUTE')
  or has_function_privilege('anon','api.sessoes_cookie_orfas(uuid,uuid[])','EXECUTE')
  or not has_schema_privilege('service_role','api','USAGE')
  or not has_function_privilege('service_role','api.primeiro_acesso_interno(uuid,uuid,uuid,boolean)','EXECUTE')
  or not has_function_privilege('service_role','api.sessoes_cookie_orfas(uuid,uuid[])','EXECUTE')
  or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='api'
    and p.oid not in ('api.sessoes_cookie_orfas(uuid,uuid[])'::regprocedure,
      'api.primeiro_acesso_interno(uuid,uuid,uuid,boolean)'::regprocedure)
    and has_function_privilege('service_role',p.oid,'EXECUTE'))
  or has_function_privilege('authenticated','identidade.travar_conta_gerenciada_avisos()','EXECUTE')
  or has_function_privilege('authenticated','identidade.sessao_aparelho_legada(uuid,uuid)','EXECUTE')
  or has_function_privilege('authenticated','identidade.limitar_sessoes_ativas()','EXECUTE')
  or has_function_privilege('anon','identidade.limitar_sessoes_ativas()','EXECUTE')
  or has_function_privilege('service_role','identidade.limitar_sessoes_ativas()','EXECUTE')
  or (select prosecdef is not true or proconfig is null or not ('search_path=""'=any(proconfig)) or pg_get_userbyid(proowner)<>'ffcmapp_sessoes_limite_owner'
   from pg_proc where oid='identidade.limitar_sessoes_ativas()'::regprocedure)
  or (select rolsuper or rolbypassrls or rolcanlogin from pg_roles where rolname='ffcmapp_sessoes_limite_owner')
  or has_schema_privilege('ffcmapp_sessoes_limite_owner','identidade','CREATE')
  or has_table_privilege('ffcmapp_sessoes_limite_owner','identidade.sessao','INSERT')
  or has_table_privilege('ffcmapp_sessoes_limite_owner','identidade.sessao','DELETE')
  or has_column_privilege('ffcmapp_sessoes_limite_owner','identidade.sessao','usuario_id','UPDATE')
  or not exists(select 1 from pg_trigger where tgname='sessao_limite_ativas' and tgrelid='identidade.sessao'::regclass and tgenabled='O') then
  raise exception '7_ACL';
 end if;
 raise notice 'VS_FASE_7_ACESSO_DIRETO_OK';
end $$;
rollback;
