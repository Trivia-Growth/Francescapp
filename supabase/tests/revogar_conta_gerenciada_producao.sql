\set ON_ERROR_STOP on
-- 20261212500000_revogar_conta_gerenciada sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de todas
-- as migrations novas (scripts/testar-revogar-conta-gerenciada-producao-local.sh). Transação
-- desfeita no fim. Dados fictícios; Vault com chave fictícia; Auth com stand-ins (mais
-- `banned_until` e `refresh_tokens`, que o GoTrue real tem e o ensaio não traz).
--
-- Fase A: negativas de autorização: CM (conta interna case_manager), profissional, a própria conta
--   e atestado adulterado não revogam; nada muda e cada recusa fica auditada como `negado`.
-- Fase B: a Administradora revoga a conta interna P: estado `revogado`, usuário inativo, sessão da
--   aplicação encerrada, sessão e refresh token do Auth apagados, Auth bloqueado, histórico e
--   evento com motivo cifrado. A sessão ativa de P cai NA HORA (consulta, admissão e uma leitura de
--   dados recusadas); uma sessão Auth nova também não é admitida. Repetição não duplica nada.
-- Fase C: consulta das revogações vigentes (quem, quando, motivo cifrado), só pela Administradora.
-- Fase D: reativação: estado anterior, usuário ativo, Auth desbloqueado; a sessão antiga continua
--   morta e uma entrada nova é admitida.
-- Fase E: proteções: última Administradora (inclusive a própria) não se revoga; conta técnica
--   protegida; conta em `reservado` e operação inexistente recusadas; com outra Administradora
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

-- Atores: Administradora A (Google). Contas internas: P (profissional), C (case_manager),
-- X (administrador). Paciente com vínculo de P, para a leitura de dados antes/depois.
select pg_temp.rv_ator('71000000-0000-4000-8000-00000000000a','72000000-0000-4000-8000-00000000000a','administrador');
select pg_temp.rv_criar_interno('71000000-0000-4000-8000-00000000000a','72000000-0000-4000-8000-00000000000a','profissional','p-rv@example.test',
 '73000000-0000-4000-8000-0000000000b1','71000000-0000-4000-8000-0000000000b1','72000000-0000-4000-8000-0000000000b1');
select pg_temp.rv_criar_interno('71000000-0000-4000-8000-00000000000a','72000000-0000-4000-8000-00000000000a','case_manager','c-rv@example.test',
 '73000000-0000-4000-8000-0000000000c1','71000000-0000-4000-8000-0000000000c1','72000000-0000-4000-8000-0000000000c1');
select pg_temp.rv_criar_interno('71000000-0000-4000-8000-00000000000a','72000000-0000-4000-8000-00000000000a','administrador','x-rv@example.test',
 '73000000-0000-4000-8000-0000000000d1','71000000-0000-4000-8000-0000000000d1','72000000-0000-4000-8000-0000000000d1');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('7a000000-0000-4000-8000-000000000001','lote-rv','71000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('7a000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values('74000000-0000-4000-8000-000000000001',pg_temp.rv_env(),'71000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 ('75000000-0000-4000-8000-0000000000b1','74000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-0000000000b1','71000000-0000-4000-8000-00000000000a',pg_temp.rv_env());
insert into auth.refresh_tokens(user_id,session_id) values('71000000-0000-4000-8000-0000000000b1','72000000-0000-4000-8000-0000000000b1');

-- FASE A: negativas -------------------------------------------------------------------------
do $$
declare p uuid:='71000000-0000-4000-8000-0000000000b1'; sp uuid:='72000000-0000-4000-8000-0000000000b1'; opp uuid:='73000000-0000-4000-8000-0000000000b1';
 c uuid:='71000000-0000-4000-8000-0000000000c1'; sc uuid:='72000000-0000-4000-8000-0000000000c1';
 a uuid:='71000000-0000-4000-8000-00000000000a'; sa uuid:='72000000-0000-4000-8000-00000000000a'; r jsonb;
begin
 if pg_temp.rv_contexto(c,sc,'password')->>'perfil' is distinct from 'profissional' then raise exception 'A_CM_NAO_E_PROFISSIONAL'; end if;
 r:=pg_temp.rv_mudar(c,sc,'api.revogar_acesso_gerenciado',opp);
 perform pg_temp.rv_codigo(r,'sem_permissao','A_CM');
 if not pg_temp.rv_auditoria((r->>'rv_req')::uuid,'api.revogar_acesso_gerenciado','negado') then raise exception 'A_CM_SEM_AUDITORIA'; end if;
 perform pg_temp.rv_codigo(pg_temp.rv_mudar(p,sp,'api.revogar_acesso_gerenciado',opp),'sem_permissao','A_PROPRIA_CONTA');
 perform pg_temp.rv_codigo(pg_temp.rv_rpc(c,sc,'revogacao_acesso_gerenciado_privado','api.consultar_revogacoes_acesso',
  jsonb_build_object('operacao_ids',jsonb_build_array(opp))),'sem_permissao','A_CM_CONSULTA');
 -- Atestado com chave errada: mesmo a Administradora é recusada.
 r:=pg_temp.rv_rpc(a,sa,'revogacao_acesso_gerenciado_privado','api.revogar_acesso_gerenciado',jsonb_build_object('operacao_id',opp,
  'evento_id',gen_random_uuid(),'motivo_cifrado',pg_temp.rv_env(),'motivo_evento_cifrado',pg_temp.rv_env()),repeat('45',32));
 perform pg_temp.rv_codigo(r,'sem_permissao','A_ATESTADO');
 -- Campo extra: entrada inválida.
 r:=pg_temp.rv_rpc(a,sa,'revogacao_acesso_gerenciado_privado','api.revogar_acesso_gerenciado',jsonb_build_object('operacao_id',opp,
  'evento_id',gen_random_uuid(),'motivo_cifrado',pg_temp.rv_env(),'motivo_evento_cifrado',pg_temp.rv_env(),'usuario_id',p));
 perform pg_temp.rv_codigo(r,'entrada_invalida','A_CAMPO_EXTRA');
 -- Motivo fora do formato cifrado: o histórico recusa.
 r:=pg_temp.rv_rpc(a,sa,'revogacao_acesso_gerenciado_privado','api.revogar_acesso_gerenciado',jsonb_build_object('operacao_id',opp,
  'evento_id',gen_random_uuid(),'motivo_cifrado',jsonb_build_object('texto','claro'),'motivo_evento_cifrado',pg_temp.rv_env()));
 perform pg_temp.rv_codigo(r,'entrada_invalida','A_MOTIVO_CLARO');
 if (select estado from identidade.acesso_gerenciado where operacao_id=opp)<>'ativo' or not (select ativo from public.usuario where id=p)
  or pg_temp.rv_contexto(p,sp,'password') is null or exists(select 1 from identidade.revogacao_acesso_gerenciado where operacao_id=opp) then
  raise exception 'A_ALGO_MUDOU estado=% ativo=% ctx=% hist=%',(select estado from identidade.acesso_gerenciado where operacao_id=opp),
   (select ativo from public.usuario where id=p),pg_temp.rv_contexto(p,sp,'password'),(select jsonb_agg(to_jsonb(h)) from identidade.revogacao_acesso_gerenciado h);
 end if;
 raise notice 'RV_FASE_A_NEGATIVAS_OK';
end $$;

-- FASE B: revogação e queda da sessão ativa -------------------------------------------------
do $$
declare p uuid:='71000000-0000-4000-8000-0000000000b1'; sp uuid:='72000000-0000-4000-8000-0000000000b1'; opp uuid:='73000000-0000-4000-8000-0000000000b1';
 a uuid:='71000000-0000-4000-8000-00000000000a'; sa uuid:='72000000-0000-4000-8000-00000000000a';
 sp2 uuid:='72000000-0000-4000-8000-0000000000b2'; ev uuid:=gen_random_uuid(); r jsonb; versao_antes integer; leitura jsonb;
begin
 -- Antes: a sessão de P está viva e lê o caso vinculado.
 leitura:=pg_temp.rv_rpc(p,sp,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20));
 if leitura::text not like '%74000000-0000-4000-8000-000000000001%' then raise exception 'B_LEITURA_ANTES %',leitura; end if;
 select versao into versao_antes from public.usuario where id=p;
 r:=pg_temp.rv_ok(pg_temp.rv_mudar(a,sa,'api.revogar_acesso_gerenciado',opp,ev),'B_REVOGAR');
 if r#>>'{dados,estado}'<>'revogado' or (r#>>'{dados,sessoes_encerradas}')::int<>2 or r->>'repeticao'<>'false'
  or r->'dados' ? 'email_hmac' or r->'dados' ? 'motivo_cifrado' then raise exception 'B_RESPOSTA %',r; end if;
 if (select ativo from public.usuario where id=p) or (select versao from public.usuario where id=p)<>versao_antes+1 then raise exception 'B_USUARIO_ATIVO'; end if;
 if exists(select 1 from identidade.sessao where usuario_id=p and encerrada_em is null) then raise exception 'B_SESSAO_APLICACAO_VIVA'; end if;
 if exists(select 1 from auth.sessions where user_id=p) or exists(select 1 from auth.refresh_tokens where user_id=p::text) then raise exception 'B_SESSAO_AUTH_VIVA'; end if;
 if (select banned_until from auth.users where id=p) is null or (select banned_until from auth.users where id=p)<clock_timestamp()+interval '50 years' then raise exception 'B_AUTH_SEM_BLOQUEIO'; end if;
 if not exists(select 1 from identidade.revogacao_acesso_gerenciado where id=ev and operacao_id=opp and acao='revogacao' and estado_anterior='ativo'
   and ator_usuario_id=a and sessoes_aplicacao=1 and sessoes_auth=1 and request_id=(r->>'rv_req')::uuid) then raise exception 'B_HISTORICO'; end if;
 if not exists(select 1 from auditoria.evento where id=ev and acao='api.revogar_acesso_gerenciado' and resultado='permitido'
   and ator_usuario_id=a and objeto_id=opp and motivo_cifrado is not null) then raise exception 'B_AUDITORIA'; end if;
 -- Outras sessões e contas não foram tocadas.
 if exists(select 1 from identidade.sessao where usuario_id<>p and usuario_id::text like '71000000-%' and encerrada_em is not null) or not exists(select 1 from auth.sessions where user_id=a) then
  raise exception 'B_EFEITO_COLATERAL';
 end if;
 -- A sessão ativa caiu NA HORA: consulta, admissão e leitura de dados recusadas.
 if pg_temp.rv_contexto(p,sp,'password') is not null then raise exception 'B_CONTEXTO_VIVO'; end if;
 if pg_temp.rv_admitir(p,sp,'password') is not null then raise exception 'B_ADMISSAO_VIVA'; end if;
 leitura:=pg_temp.rv_rpc(p,sp,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20));
 if leitura::text like '%74000000-0000-4000-8000-000000000001%' then raise exception 'B_LEITURA_DEPOIS %',leitura; end if;
 -- Mesmo que o Auth emitisse uma sessão nova (o bloqueio impede), a aplicação não a admite.
 insert into auth.sessions(id,user_id) values(sp2,p);
 if pg_temp.rv_admitir(p,sp2,'password') is not null or exists(select 1 from identidade.sessao where session_id=sp2) then raise exception 'B_ENTRADA_NOVA'; end if;
 delete from auth.sessions where id=sp2;
 -- Repetição: nada novo.
 r:=pg_temp.rv_ok(pg_temp.rv_mudar(a,sa,'api.revogar_acesso_gerenciado',opp),'B_REPETIR');
 if r->>'repeticao'<>'true' or (select count(*) from identidade.revogacao_acesso_gerenciado where operacao_id=opp)<>1 then raise exception 'B_REPETICAO %',r; end if;
 raise notice 'RV_FASE_B_REVOGACAO_E_QUEDA_OK';
end $$;

-- FASE C: consulta das revogações vigentes --------------------------------------------------
do $$
declare opp uuid:='73000000-0000-4000-8000-0000000000b1'; opc uuid:='73000000-0000-4000-8000-0000000000c1';
 a uuid:='71000000-0000-4000-8000-00000000000a'; sa uuid:='72000000-0000-4000-8000-00000000000a'; r jsonb;
begin
 r:=pg_temp.rv_ok(pg_temp.rv_rpc(a,sa,'revogacao_acesso_gerenciado_privado','api.consultar_revogacoes_acesso',
  jsonb_build_object('operacao_ids',jsonb_build_array(opp,opc))),'C_CONSULTA');
 if jsonb_array_length(r#>'{dados,itens}')<>1 or r#>>'{dados,itens,0,operacao_id}'<>opp::text
  or r#>>'{dados,itens,0,revogado_por_usuario_id}'<>a::text or r#>'{dados,itens,0,motivo_cifrado}' is null then raise exception 'C_ITENS %',r; end if;
 if not pg_temp.rv_auditoria((r->>'rv_req')::uuid,'api.consultar_revogacoes_acesso','permitido') then raise exception 'C_AUDITORIA'; end if;
 perform pg_temp.rv_codigo(pg_temp.rv_rpc(a,sa,'revogacao_acesso_gerenciado_privado','api.consultar_revogacoes_acesso',
  jsonb_build_object('operacao_ids','[]'::jsonb)),'entrada_invalida','C_VAZIA');
 raise notice 'RV_FASE_C_CONSULTA_OK';
end $$;

-- FASE D: reativação ------------------------------------------------------------------------
do $$
declare p uuid:='71000000-0000-4000-8000-0000000000b1'; sp uuid:='72000000-0000-4000-8000-0000000000b1'; opp uuid:='73000000-0000-4000-8000-0000000000b1';
 c uuid:='71000000-0000-4000-8000-0000000000c1'; sc uuid:='72000000-0000-4000-8000-0000000000c1';
 a uuid:='71000000-0000-4000-8000-00000000000a'; sa uuid:='72000000-0000-4000-8000-00000000000a';
 sp3 uuid:='72000000-0000-4000-8000-0000000000b3'; ev uuid:=gen_random_uuid(); r jsonb;
begin
 perform pg_temp.rv_codigo(pg_temp.rv_mudar(c,sc,'api.reativar_acesso_gerenciado',opp),'sem_permissao','D_CM_REATIVAR');
 if (select estado from identidade.acesso_gerenciado where operacao_id=opp)<>'revogado' then raise exception 'D_CM_MUDOU'; end if;
 r:=pg_temp.rv_ok(pg_temp.rv_mudar(a,sa,'api.reativar_acesso_gerenciado',opp,ev),'D_REATIVAR');
 if r#>>'{dados,estado}'<>'ativo' or not (select ativo from public.usuario where id=p) or (select banned_until from auth.users where id=p) is not null then raise exception 'D_ESTADO %',r; end if;
 if not exists(select 1 from identidade.revogacao_acesso_gerenciado where id=ev and acao='reativacao' and estado_novo='ativo')
  or not exists(select 1 from auditoria.evento where id=ev and acao='api.reativar_acesso_gerenciado' and resultado='permitido' and motivo_cifrado is not null) then raise exception 'D_HISTORICO'; end if;
 -- A sessão antiga continua morta; uma entrada nova é admitida.
 insert into auth.sessions(id,user_id) values(sp,p);
 if pg_temp.rv_admitir(p,sp,'password') is not null then raise exception 'D_SESSAO_ANTIGA_REABRIU'; end if;
 delete from auth.sessions where id=sp;
 insert into auth.sessions(id,user_id) values(sp3,p);
 if pg_temp.rv_admitir(p,sp3,'password') is null or pg_temp.rv_contexto(p,sp3,'password') is null then raise exception 'D_ENTRADA_NOVA_RECUSADA'; end if;
 r:=pg_temp.rv_ok(pg_temp.rv_mudar(a,sa,'api.reativar_acesso_gerenciado',opp),'D_REPETIR');
 if r->>'repeticao'<>'true' or (select count(*) from identidade.revogacao_acesso_gerenciado where operacao_id=opp)<>2 then raise exception 'D_REPETICAO'; end if;
 r:=pg_temp.rv_ok(pg_temp.rv_rpc(a,sa,'revogacao_acesso_gerenciado_privado','api.consultar_revogacoes_acesso',
  jsonb_build_object('operacao_ids',jsonb_build_array(opp))),'D_CONSULTA');
 if jsonb_array_length(r#>'{dados,itens}')<>0 then raise exception 'D_CONSULTA_AINDA_REVOGADA %',r; end if;
 raise notice 'RV_FASE_D_REATIVACAO_OK';
end $$;

-- FASE E: proteções -------------------------------------------------------------------------
do $$
declare a uuid:='71000000-0000-4000-8000-00000000000a'; sa uuid:='72000000-0000-4000-8000-00000000000a';
 x uuid:='71000000-0000-4000-8000-0000000000d1'; sx uuid:='72000000-0000-4000-8000-0000000000d1'; opx uuid:='73000000-0000-4000-8000-0000000000d1';
 t uuid:='71000000-0000-4000-8000-0000000000e1'; ct uuid:='76000000-0000-4000-8000-0000000000e1'; opt uuid:='73000000-0000-4000-8000-0000000000e1';
 opr uuid:='73000000-0000-4000-8000-0000000000f1'; r jsonb;
begin
 -- Última Administradora: com todas as outras fora (inativas), X não se revoga.
 create temp table rv_outras on commit drop as select id from public.usuario where perfil='administrador' and ativo and id<>x;
 update public.usuario set ativo=false where id in (select id from rv_outras);
 perform pg_temp.rv_codigo(pg_temp.rv_mudar(x,sx,'api.revogar_acesso_gerenciado',opx),'ultima_administradora','E_ULTIMA_PROPRIA');
 if (select estado from identidade.acesso_gerenciado where operacao_id=opx)<>'ativo' or pg_temp.rv_contexto(x,sx,'password') is null then raise exception 'E_ULTIMA_MUDOU'; end if;
 update public.usuario set ativo=true where id in (select id from rv_outras);
 -- Conta técnica (exceção técnica) que aparecesse como gerenciada: protegida.
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(t,'t-rv@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into public.usuario(id,perfil) values(t,'administrador');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,motivo_cifrado,vinculada_em)
  values(ct,pg_temp.rv_env(),md5(t::text),'administrador','tecnica','vinculada',t,pg_temp.rv_env(),clock_timestamp());
 insert into identidade.excecao_tecnica(usuario_id,concessao_id,motivo_cifrado) values(t,ct,pg_temp.rv_env());
 insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  values(opt,t,pg_temp.rv_env(),pg_temp.rv_env(),pg_temp.rv_env(),pg_temp.rv_hmac('t-rv@example.test'),'profissional','interno','ativo',a,'rv-tecnica-0000000',repeat('t',43));
 perform pg_temp.rv_codigo(pg_temp.rv_mudar(a,sa,'api.revogar_acesso_gerenciado',opt),'conta_protegida','E_TECNICA');
 if not (select ativo from public.usuario where id=t) then raise exception 'E_TECNICA_MUDOU'; end if;
 -- Reserva ainda não confirmada e operação inexistente.
 insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  values(opr,gen_random_uuid(),pg_temp.rv_env(),pg_temp.rv_env(),pg_temp.rv_env(),pg_temp.rv_hmac('r-rv@example.test'),'profissional','interno','reservado',a,'rv-reservado-00000',repeat('r',43));
 perform pg_temp.rv_codigo(pg_temp.rv_mudar(a,sa,'api.revogar_acesso_gerenciado',opr),'conflito','E_RESERVADO');
 perform pg_temp.rv_codigo(pg_temp.rv_mudar(a,sa,'api.revogar_acesso_gerenciado',gen_random_uuid()),'nao_encontrado','E_INEXISTENTE');
 -- Com A vigente, X se revoga: permitido, e a sessão da própria X cai.
 r:=pg_temp.rv_ok(pg_temp.rv_mudar(x,sx,'api.revogar_acesso_gerenciado',opx),'E_PROPRIA_COM_OUTRA');
 if pg_temp.rv_contexto(x,sx,'password') is not null or exists(select 1 from auth.sessions where user_id=x) then raise exception 'E_PROPRIA_SESSAO_VIVA'; end if;
 -- A, agora a única Administradora com entrada válida, não se revoga (não é gerenciada: só pela
 -- conta) — e X, revogada, já não age.
 perform pg_temp.rv_codigo(pg_temp.rv_mudar(x,sx,'api.reativar_acesso_gerenciado',opx),'sem_permissao','E_REVOGADA_NAO_AGE');
 raise notice 'RV_FASE_E_PROTECOES_OK';
end $$;

-- FASE F: acesso direto ---------------------------------------------------------------------
do $$
declare p uuid:='71000000-0000-4000-8000-0000000000b1'; sp3 uuid:='72000000-0000-4000-8000-0000000000b3'; n integer;
begin
 perform pg_temp.rv_claims(p,sp3,'password');
 set local role authenticated;
 begin perform count(*) from identidade.revogacao_acesso_gerenciado; raise exception 'F_HISTORICO_LIDO';
 exception when insufficient_privilege then null; end;
 begin perform auth_privado.aplicar_estado_conta_gerenciada(p); raise exception 'F_PONTE_EXECUTADA';
 exception when insufficient_privilege then null; end;
 begin perform identidade.estado_conta_gerenciada(p); raise exception 'F_ESTADO_EXECUTADO';
 exception when insufficient_privilege then null; end;
 begin update public.usuario set ativo=false where id=p; get diagnostics n=row_count; if n>0 then raise exception 'F_USUARIO_ALTERADO'; end if;
 exception when insufficient_privilege then null; end;
 reset role;
 if has_function_privilege('anon','api.revogacao_acesso_gerenciado_privado(jsonb)','EXECUTE')
  or has_function_privilege('service_role','api.revogacao_acesso_gerenciado_privado(jsonb)','EXECUTE')
  or not has_function_privilege('authenticated','api.revogacao_acesso_gerenciado_privado(jsonb)','EXECUTE')
  or (select prosecdef is not true or proconfig is null or not ('search_path=""'=any(proconfig)) from pg_proc where oid='api.revogacao_acesso_gerenciado_privado(jsonb)'::regprocedure)
  or (select pg_get_userbyid(proowner) from pg_proc where oid='api.revogacao_acesso_gerenciado_privado(jsonb)'::regprocedure)<>'ffcmapp_acessos_owner'
  or has_schema_privilege('ffcmapp_acessos_owner','api','CREATE') or has_schema_privilege('ffcmapp_acessos_owner','identidade','CREATE') then
  raise exception 'F_ACL';
 end if;
 raise notice 'RV_FASE_F_ACESSO_DIRETO_OK';
end $$;
rollback;
