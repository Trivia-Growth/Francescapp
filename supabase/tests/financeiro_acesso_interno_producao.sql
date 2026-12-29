\set ON_ERROR_STOP on
-- 20261210100000_financeiro_acesso_interno sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de todas
-- as migrations novas (scripts/local/base-producao.sh ou
-- scripts/testar-financeiro-acesso-interno-producao-local.sh). Tudo numa transação desfeita no fim.
--
-- Fase A: a Administradora cria a conta interna `financeiro` pelo caminho de Acessos (reserva e
-- confirmação atestadas); sem e-mail confirmado a entrada é recusada; depois do OTP a entrada por
-- senha devolve perfil e função `financeiro`; cada passo auditado. Quem não é Administrador (nem a
-- própria conta Financeiro) não cria; Financeiro gerenciado por Google é entrada inválida.
-- Fase B: a conta interna opera o financeiro de todos os casos sem vínculo (despesas conferidas por
-- identificador, comprovante pela decisão que as policies chamam, valor, apuração,
-- catálogo) e é negada no clínico, mesmo com vínculo forçado; vínculo novo é recusado; contraprovas
-- (profissional Google e profissional INTERNO, ambos vinculados) leem o clínico.
-- Fase C: profissional interno vinculado só entra no financeiro com a marca, e só no caso dele;
-- família interna fica fora; o gate do turno não vê a conta Financeiro interna.
-- Fase D: um fator por vez, sempre na mesma conta e sessão, desfeito e reconferido: concessão
-- revogada e conta desativada cortam o financeiro e a entrada nova; sessão revogada, encerrada ou
-- expirada corta só aquela sessão (uma entrada nova legítima é admitida e a antiga segue negada);
-- e-mail trocado ou desconfirmado no Auth, OTP no lugar da senha e sessão de outra pessoa negados.
-- Fase E: conversão continua coerente: recusada para a conta Financeiro interna e para conta
-- interna de profissional marcada; a conta Financeiro não converte ninguém; nada muda nelas.
-- Fase F: reversão (rascunho) como `postgres`: recusa com conta Financeiro existente; sem ela,
-- desfaz e preserva dono, ACL, SECURITY e configuração das funções.
-- Dados fictícios; Vault com chave fictícia; Auth com stand-ins.
\c - supabase_admin
begin;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.fai','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.fai') on conflict do nothing;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,descricao,exposicao)
 select gen_random_uuid(),k,'true'::jsonb,'booleano','Fixture','Fixture','administracao'
 from unnest(array['ffcm.acessos.ativo','ffcm.turno.ativo']) k
 where not exists(select 1 from identidade.configuracao_sistema where chave=k);
update identidade.configuracao_sistema set valor='true'::jsonb where chave in ('ffcm.acessos.ativo','ffcm.turno.ativo');

create function pg_temp.fai_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"fai","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
-- HMAC do e-mail com a chave que está no Vault, como a Edge calcula na reserva.
create function pg_temp.fai_hmac(email text) returns text language sql as $$
 select rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:hmac:v1:email-concessao:'||email,'UTF8'),
  decode((select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.hmac.email.v1'),'base64'),'sha256'),'base64'),'+/','-_'),'=') $$;
create function pg_temp.fai_claims(ator uuid,sid uuid,metodo text) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,
  'amr',jsonb_build_array(jsonb_build_object('method',metodo)))::text,true)::void $$;
-- Método da entrada de cada ator: conta interna por senha, colaborador Google por OAuth.
create function pg_temp.fai_metodo(ator uuid) returns text language sql as $$
 select case when exists(select 1 from identidade.acesso_gerenciado g where g.usuario_id=ator and g.metodo='interno') then 'password' else 'oauth' end $$;
create function pg_temp.fai_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','fai','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Colaborador Google: conta, identidade, concessão vinculada do mesmo perfil e sessão vigente.
create function pg_temp.fai_ator(id uuid,sid uuid,perfil text) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,pg_temp.fai_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.fai_env(),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
 return c;
end $$;
-- Chamada atestada como `authenticated`. Devolve o jsonb, ou {excecao: SQLSTATE} quando a RPC
-- levanta, sempre com o request_id do pedido para conferir a auditoria.
create function pg_temp.fai_rpc(ator uuid,sid uuid,wrapper text,acao text,e jsonb) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform pg_temp.fai_claims(ator,sid,coalesce(nullif(current_setting('fai.metodo',true),''),pg_temp.fai_metodo(ator)));
 t:=pg_temp.fai_assinar(jsonb_build_object('request_id',req)||e,acao);
 begin
  set local role authenticated;
  execute format('select api.%I($1)',wrapper) into r using t;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('fai_req',req);
end $$;
create function pg_temp.fai_falhar(rotulo text) returns void language plpgsql as $$ begin raise exception '%',rotulo; end $$;
-- Comprovante: a decisão que as policies do Storage chamam, com as claims do ator. Limitação: o
-- ensaio de produção não tem o schema storage, e `authenticated` não tem USAGE em `operacao` nele
-- (observação anterior a esta fatia, registrada no estado); a prova é da decisão, não da policy.
create function pg_temp.fai_comprovante(ator uuid,sid uuid,nome text) returns bigint language plpgsql as $$
begin
 perform pg_temp.fai_claims(ator,sid,pg_temp.fai_metodo(ator));
 return case when operacao.objeto_comprovante_autorizado('financeiro-comprovantes',nome,false) then 1 else 0 end;
end $$;
create function pg_temp.fai_ler_objeto(ator uuid,sid uuid,nome text) returns bigint language plpgsql as $$
declare n bigint;
begin
 perform pg_temp.fai_claims(ator,sid,pg_temp.fai_metodo(ator));
 set local role authenticated;
 select count(*) into n from storage.objects where bucket_id='financeiro-comprovantes' and name=nome;
 reset role;
 return n;
end $$;
-- Upload pela policy: true se entrou, false se a policy recusou (42501).
create function pg_temp.fai_enviar_objeto(ator uuid,sid uuid,nome text) returns boolean language plpgsql as $$
begin
 perform pg_temp.fai_claims(ator,sid,pg_temp.fai_metodo(ator));
 begin
  set local role authenticated;
  insert into storage.objects(bucket_id,name,metadata) values('financeiro-comprovantes',nome,jsonb_build_object('mimetype','application/pdf','size',10));
  reset role;
  return true;
 exception when insufficient_privilege then
  reset role;
  return false;
 end;
end $$;
create function pg_temp.fai_ok(r jsonb,rotulo text) returns jsonb language plpgsql as $$
begin
 if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if;
 return r;
end $$;
-- Negado de verdade: recusa de autorização (42501 ou sem_permissao), nunca dado nem 22023.
create function pg_temp.fai_negado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r ? 'dados' or r->>'ok' = 'true'
  or (r->>'excecao' = '42501' or r#>>'{erro,codigo}' = 'sem_permissao') is not true then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
end $$;
create function pg_temp.fai_admitir(ator uuid,sid uuid,metodo text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 perform pg_temp.fai_claims(ator,sid,metodo);
 set local role authenticated;
 r:=api.admitir_sessao_interna_nativa(gen_random_uuid());
 reset role;
 return r;
end $$;
create function pg_temp.fai_despesa(ator uuid,sid uuid,acao text,paciente uuid) returns jsonb language plpgsql as $$
declare nova uuid:=gen_random_uuid();
begin
 if acao='consultar' then
  return pg_temp.fai_rpc(ator,sid,'financeiro_despesa_privado','api.consultar_despesas',jsonb_build_object('paciente_id',paciente));
 end if;
 return pg_temp.fai_rpc(ator,sid,'financeiro_despesa_privado','api.registrar_despesa',jsonb_build_object(
  'despesa_id',nova,'paciente_id',paciente,'descricao_cifrada',pg_temp.fai_env(),'valor_centavos',1500,
  'data','2026-12-01','responsavel_usuario_id',ator,'autorizacao_cifrada',pg_temp.fai_env(),
  'comprovante',jsonb_build_object('objeto_nome','fai-'||nova,'mime_type','application/pdf','tamanho_bytes',10,'digest',repeat('d',43)),
  'chave_idempotencia','fai-'||nova,'digest_idempotencia',repeat('c',43),'auditoria_id',gen_random_uuid()));
end $$;
create function pg_temp.fai_catalogo(ator uuid,sid uuid) returns jsonb language sql as $$
 select pg_temp.fai_rpc(ator,sid,'financeiro_catalogo_privado','api.listar_catalogo_financeiro','{}'::jsonb) $$;
create function pg_temp.fai_converter(ator uuid,sid uuid,concessao uuid,versao integer,chave text) returns jsonb language sql as $$
 select pg_temp.fai_rpc(ator,sid,'financeiro_conversao_privado','api.converter_conta_financeiro',jsonb_build_object(
  'concessao_id',concessao,'versao_esperada',versao,'chave_idempotencia',chave,'digest_idempotencia',repeat('k',43),
  'auditoria_id',gen_random_uuid())) $$;
create function pg_temp.fai_clinicas(ator uuid,sid uuid,paciente uuid) returns jsonb language plpgsql as $$
declare e jsonb:=jsonb_build_object('paciente_id',paciente);
begin
 return jsonb_build_object(
  'diario',pg_temp.fai_rpc(ator,sid,'diario_privado','api.ler_diario',e),
  'anamnese',pg_temp.fai_rpc(ator,sid,'anamnese_privada','api.ler_anamnese',e),
  'plano',pg_temp.fai_rpc(ator,sid,'plano_cuidado_privado','api.ler_plano_cuidado',e||jsonb_build_object('limite',20,'cursor',null)),
  'saude',pg_temp.fai_rpc(ator,sid,'saude_operacao_privada','api.ler_saude',e),
  'tarefas',pg_temp.fai_rpc(ator,sid,'tarefa_cuidado_privado','api.ler_tarefas_cuidado',e),
  'turno',pg_temp.fai_rpc(ator,sid,'turno_privado','api.consultar_turno',e),
  'carteira',pg_temp.fai_rpc(ator,sid,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20)),
  'turno_catalogo',pg_temp.fai_rpc(ator,sid,'turno_execucao','api.consultar_catalogo_turno',e),
  'turno_exportacao',pg_temp.fai_rpc(ator,sid,'turno_relatorio','api.consultar_exportacao_turno',
   e||jsonb_build_object('exportacao_id',gen_random_uuid())));
end $$;
-- Conta interna pelo caminho de Acessos, do jeito que a Edge faz: reserva atestada do
-- Administrador, criação no Auth (stand-in no UUID reservado), confirmação atestada, OTP do
-- e-mail e entrada por senha. Confere a recusa antes do OTP e devolve a sessão admitida.
create function pg_temp.fai_criar_interno(admin uuid,sadmin uuid,funcao text,email text,op uuid,alvo uuid,sid uuid) returns jsonb language plpgsql as $$
#variable_conflict use_variable
declare e jsonb; r jsonb; sessao jsonb; pre uuid := gen_random_uuid();
begin
 perform pg_temp.fai_claims(admin,sadmin,'oauth');
 e:=jsonb_build_object('operacao_id',op,'usuario_id',alvo,'nome_cifrado',pg_temp.fai_env(),'email_cifrado',pg_temp.fai_env(),
  'motivo_cifrado',pg_temp.fai_env(),'email_hmac',pg_temp.fai_hmac(email),'funcao',funcao,'metodo','interno',
  'chave_idempotencia','fai-chave-'||op,'digest_idempotencia',repeat('a',43),
  'email_concessao_cifrado',pg_temp.fai_env(),'motivo_concessao_cifrado',pg_temp.fai_env());
 r:=pg_temp.fai_ok(pg_temp.fai_rpc(admin,sadmin,'acesso_gerenciado_privado','api.reservar_acesso_gerenciado',e),'RESERVA_'||funcao);
 if r#>>'{dados,estado}' is distinct from 'reservado' or r#>>'{dados,funcao}' is distinct from funcao
  or exists(select 1 from public.usuario where id=alvo) then
  raise exception 'RESERVA_ESTADO_% %',funcao,r;
 end if;
 insert into auth.users(id,email,aud,role,raw_app_meta_data) values(alvo,email,'authenticated','authenticated',jsonb_build_object('ffcm_provisionamento_id',op));
 r:=pg_temp.fai_ok(pg_temp.fai_rpc(admin,sadmin,'acesso_gerenciado_privado','api.confirmar_acesso_gerenciado',
  jsonb_build_object('operacao_id',op,'usuario_id',alvo,'resultado_auth','criado')),'CONFIRMACAO_'||funcao);
 if r#>>'{dados,estado}' is distinct from 'aguardando_confirmacao_email' then raise exception 'CONFIRMACAO_ESTADO_% %',funcao,r; end if;
 -- Sessão aberta antes do código (Orca 27: a barreira do banco a recusa mesmo depois dele).
 insert into auth.sessions(id,user_id) values(pre,alvo);
 if pg_temp.fai_admitir(alvo,pre,'password') is not null or exists(select 1 from identidade.sessao where session_id=pre) then
  raise exception 'ENTRADA_SEM_EMAIL_CONFIRMADO_%',funcao;
 end if;
 update auth.users set email_confirmed_at=clock_timestamp() where id=alvo;
 perform pg_temp.fai_claims(alvo,pre,'otp');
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
 if pg_temp.fai_admitir(alvo,pre,'password') is not null then raise exception 'SESSAO_PRE_CODIGO_ADMITIDA_%',funcao; end if;
 -- A entrada por senha abre sessão nova no Auth, depois da troca.
 insert into auth.sessions(id,user_id) values(sid,alvo);
 sessao:=pg_temp.fai_admitir(alvo,sid,'password');
 if sessao is null then raise exception 'ENTRADA_INTERNA_%',funcao; end if;
 return sessao;
end $$;

-- Atores: Administradora A (Google); profissional Q (Google, vínculo em P1: contraprova clínica).
-- Contas internas criadas na fase A: F (função financeiro) e P (função profissional, sem marca).
select pg_temp.fai_ator('61000000-0000-4000-8000-00000000000a','62000000-0000-4000-8000-00000000000a','administrador');
select pg_temp.fai_ator('61000000-0000-4000-8000-00000000000c','62000000-0000-4000-8000-00000000000c','profissional');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('6a000000-0000-4000-8000-000000000001','lote-fai','61000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('6a000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('64000000-0000-4000-8000-000000000001',pg_temp.fai_env(),'61000000-0000-4000-8000-00000000000a'),
 ('64000000-0000-4000-8000-000000000002',pg_temp.fai_env(),'61000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 ('65000000-0000-4000-8000-00000000000c','64000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-00000000000c','61000000-0000-4000-8000-00000000000a',pg_temp.fai_env());
insert into financeiro.despesa_lancamento(id,despesa_id,versao,paciente_id,descricao_cifrada,valor_centavos,data,responsavel_usuario_id,
 autorizacao_cifrada,comprovante_objeto_nome,comprovante_mime,comprovante_tamanho_bytes,comprovante_digest,autor_usuario_id)
 values('68000000-0000-4000-8000-000000000001','68000000-0000-4000-8000-000000000001',1,'64000000-0000-4000-8000-000000000001',pg_temp.fai_env(),700,
 '2026-12-01','61000000-0000-4000-8000-00000000000a',pg_temp.fai_env(),'fai-d1','application/pdf',10,repeat('d',43),'61000000-0000-4000-8000-00000000000a'),
 ('68000000-0000-4000-8000-000000000002','68000000-0000-4000-8000-000000000002',1,'64000000-0000-4000-8000-000000000002',pg_temp.fai_env(),900,
 '2026-12-01','61000000-0000-4000-8000-00000000000a',pg_temp.fai_env(),'fai-d2','application/pdf',10,repeat('d',43),'61000000-0000-4000-8000-00000000000a');
-- Atributos de catálogo das duas funções trocadas (depois da migration): a reversão os preserva.
-- Storage: o ensaio de produção não traz storage.objects. Stub mínimo com as MESMAS policies de
-- 20261126200500 (grants de `authenticated` como no Supabase), para provar upload e leitura do
-- comprovante pela policy, como a Edge faz com o cliente da sessão.
do $$ begin
 if to_regclass('storage.objects') is null then
  create schema if not exists storage;
  create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null, metadata jsonb, owner uuid);
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated, ffcmapp_financeiro_owner;
  grant select, insert on storage.objects to authenticated;
  grant select on storage.objects to ffcmapp_financeiro_owner;
  create policy financeiro_owner_objeto on storage.objects for select to ffcmapp_financeiro_owner using (bucket_id = 'financeiro-comprovantes');
  create policy financeiro_comprovante_inserir on storage.objects for insert to authenticated
    with check (bucket_id = 'financeiro-comprovantes' and operacao.objeto_comprovante_autorizado(bucket_id, name, true));
  create policy financeiro_comprovante_ler on storage.objects for select to authenticated
    using (bucket_id = 'financeiro-comprovantes' and operacao.objeto_comprovante_autorizado(bucket_id, name, false));
  create policy financeiro_comprovante_guarda on storage.objects as restrictive to authenticated
    using (bucket_id <> 'financeiro-comprovantes' or operacao.objeto_comprovante_autorizado(bucket_id, name, false))
    with check (bucket_id <> 'financeiro-comprovantes' or operacao.objeto_comprovante_autorizado(bucket_id, name, true));
 end if;
end $$;
insert into storage.objects(bucket_id,name,metadata) values('financeiro-comprovantes','fai-d2',jsonb_build_object('mimetype','application/pdf','size',10));
create temp table fai_atributos as select p.oid::regprocedure::text assinatura, p.proowner, p.proacl::text acl, p.prosecdef, p.proconfig
 from pg_proc p where p.oid in ('operacao.financeiro_audiencia_privada(uuid,uuid)'::regprocedure,'api.acesso_gerenciado_privado(jsonb)'::regprocedure);

-- FASE A ------------------------------------------------------------------------------------
do $$
declare a uuid:='61000000-0000-4000-8000-00000000000a'; sa uuid:='62000000-0000-4000-8000-00000000000a';
 q uuid:='61000000-0000-4000-8000-00000000000c'; sq uuid:='62000000-0000-4000-8000-00000000000c';
 f uuid:='61000000-0000-4000-8000-0000000000f1'; sf uuid:='62000000-0000-4000-8000-0000000000f1'; opf uuid:='63000000-0000-4000-8000-0000000000f1';
 p uuid:='61000000-0000-4000-8000-0000000000b1'; sp uuid:='62000000-0000-4000-8000-0000000000b1'; opp uuid:='63000000-0000-4000-8000-0000000000b1';
 g uuid:='61000000-0000-4000-8000-0000000000d1'; sg uuid:='62000000-0000-4000-8000-0000000000d1'; opg uuid:='63000000-0000-4000-8000-0000000000d1';
 opx uuid:='63000000-0000-4000-8000-0000000000e1'; opy uuid:='63000000-0000-4000-8000-0000000000e2'; r jsonb; sessao jsonb;
begin
 -- Quem não é Administrador não cria conta Financeiro: nem o profissional, nem (depois) a própria.
 r:=pg_temp.fai_rpc(q,sq,'acesso_gerenciado_privado','api.reservar_acesso_gerenciado',jsonb_build_object(
  'operacao_id',opx,'usuario_id',gen_random_uuid(),'nome_cifrado',pg_temp.fai_env(),'email_cifrado',pg_temp.fai_env(),
  'motivo_cifrado',pg_temp.fai_env(),'email_hmac',pg_temp.fai_hmac('outro.financeiro@example.test'),'funcao','financeiro','metodo','interno',
  'chave_idempotencia','fai-chave-'||opx,'digest_idempotencia',repeat('a',43),
  'email_concessao_cifrado',pg_temp.fai_env(),'motivo_concessao_cifrado',pg_temp.fai_env()));
 perform pg_temp.fai_negado(r,'A_PROFISSIONAL_CRIA_FINANCEIRO');
 if exists(select 1 from identidade.acesso_gerenciado where operacao_id=opx)
  or not exists(select 1 from auditoria.evento where request_id=(r->>'fai_req')::uuid and resultado='negado') then
  raise exception 'A_NEGATIVA_SEM_EFEITO_OU_SEM_AUDITORIA';
 end if;
 sessao:=pg_temp.fai_criar_interno(a,sa,'financeiro','financeiro.interno@example.test',opf,f,sf);
 if sessao#>>'{usuario,perfil}' is distinct from 'financeiro' or sessao#>>'{usuario,funcao}' is distinct from 'financeiro'
  or sessao->>'session_id' is distinct from sf::text then
  raise exception 'A_SESSAO_FINANCEIRO %',sessao;
 end if;
 if (select perfil from public.usuario where id=f) is distinct from 'financeiro'
  or not exists(select 1 from identidade.concessao_equipe c where c.id=opf and c.usuario_id=f and c.perfil='financeiro'
   and c.metodo='interno' and c.estado='vinculada' and not c.habilitado_financeiro)
  or (select estado from identidade.acesso_gerenciado where operacao_id=opf) is distinct from 'ativo'
  or not exists(select 1 from identidade.sessao s where s.session_id=sf and s.metodo='interno' and s.concessao_id=opf) then
  raise exception 'A_ESTADO_DA_CONTA';
 end if;
 if (select count(distinct acao) from auditoria.evento where resultado='permitido' and (objeto_id=opf or (ator_usuario_id=f and acao in ('confirmar_email_acesso_interno','admitir_sessao_gerenciada'))))<4 then
  raise exception 'A_AUDITORIA_INCOMPLETA';
 end if;
 sessao:=pg_temp.fai_criar_interno(a,sa,'profissional','profissional.interno@example.test',opp,p,sp);
 if sessao#>>'{usuario,perfil}' is distinct from 'profissional' then raise exception 'A_SESSAO_PROFISSIONAL %',sessao; end if;
 sessao:=pg_temp.fai_criar_interno(a,sa,'familia','familia.interna@example.test',opg,g,sg);
 if sessao#>>'{usuario,perfil}' is distinct from 'familia' then raise exception 'A_SESSAO_FAMILIA %',sessao; end if;
 -- Compatibilidade, recusa por perfil e ausência de identificadores clínicos.
 r:=pg_temp.fai_ok(pg_temp.fai_rpc(a,sa,'acesso_gerenciado_privado','api.listar_acessos_gerenciados','{}'::jsonb),'LISTA_ANTIGA');
 if exists(select from jsonb_array_elements(r#>'{dados,itens}') x where x ? 'casos_vigentes') then
   raise exception 'LISTA_ANTIGA_ALTERADA';
 end if;
 r:=pg_temp.fai_rpc(f,sf,'acesso_gerenciado_privado','api.listar_acessos_gerenciados','{"incluir_casos_vigentes":true}'::jsonb);
 perform pg_temp.fai_negado(r,'FINANCEIRO_CONTAGEM');
 -- A própria conta Financeiro não administra Acessos: nem lista, nem reserva válida.
 r:=pg_temp.fai_rpc(f,sf,'acesso_gerenciado_privado','api.listar_acessos_gerenciados','{}'::jsonb);
 perform pg_temp.fai_negado(r,'A_FINANCEIRO_LISTA_ACESSOS');
 r:=pg_temp.fai_rpc(f,sf,'acesso_gerenciado_privado','api.reservar_acesso_gerenciado',jsonb_build_object(
  'operacao_id',opx,'usuario_id',gen_random_uuid(),'nome_cifrado',pg_temp.fai_env(),'email_cifrado',pg_temp.fai_env(),
  'motivo_cifrado',pg_temp.fai_env(),'email_hmac',pg_temp.fai_hmac('outro.financeiro@example.test'),'funcao','financeiro','metodo','interno',
  'chave_idempotencia','fai-chave-'||opx,'digest_idempotencia',repeat('a',43),
  'email_concessao_cifrado',pg_temp.fai_env(),'motivo_concessao_cifrado',pg_temp.fai_env()));
 perform pg_temp.fai_negado(r,'A_FINANCEIRO_CRIA_FINANCEIRO');
 if exists(select 1 from identidade.acesso_gerenciado where operacao_id=opx) then raise exception 'A_FINANCEIRO_RESERVOU'; end if;
 -- Financeiro gerenciado por Google: entrada inválida mesmo para a Administradora (o caminho
 -- Google do Financeiro é o convite de Equipe do #219).
 r:=pg_temp.fai_rpc(a,sa,'acesso_gerenciado_privado','api.reservar_acesso_gerenciado',jsonb_build_object(
  'operacao_id',opy,'nome_cifrado',pg_temp.fai_env(),'email_cifrado',pg_temp.fai_env(),
  'motivo_cifrado',pg_temp.fai_env(),'email_hmac',pg_temp.fai_hmac('google.financeiro@example.test'),'funcao','financeiro',
  'metodo','google_workspace','dominio_email','example.test',
  'chave_idempotencia','fai-chave-'||opy,'digest_idempotencia',repeat('a',43),
  'email_concessao_cifrado',pg_temp.fai_env(),'motivo_concessao_cifrado',pg_temp.fai_env()));
 if r#>>'{erro,codigo}' is distinct from 'entrada_invalida' or exists(select 1 from identidade.acesso_gerenciado where operacao_id=opy)
  or exists(select 1 from identidade.concessao_equipe where id=opy) then
  raise exception 'A_FINANCEIRO_GOOGLE_GERENCIADO %',r;
 end if;
 raise notice 'FASE_A_CRIACAO_E_ENTRADA_OK';
end $$;

-- FASE B ------------------------------------------------------------------------------------
do $$
declare f uuid:='61000000-0000-4000-8000-0000000000f1'; sf uuid:='62000000-0000-4000-8000-0000000000f1';
 q uuid:='61000000-0000-4000-8000-00000000000c'; sq uuid:='62000000-0000-4000-8000-00000000000c';
 p uuid:='61000000-0000-4000-8000-0000000000b1'; sp uuid:='62000000-0000-4000-8000-0000000000b1';
 p1 uuid:='64000000-0000-4000-8000-000000000001'; p2 uuid:='64000000-0000-4000-8000-000000000002'; r jsonb; k text;
begin
 -- Despesas conferidas pelo identificador semeado em cada caso, com a leitura auditada.
 r:=pg_temp.fai_ok(pg_temp.fai_despesa(f,sf,'consultar',p1),'B_DESPESA_P1');
 if jsonb_array_length(r->'dados')<>1 or position('68000000-0000-4000-8000-000000000001' in (r->'dados')::text)=0 then raise exception 'B_DESPESA_P1_LINHAS %',r; end if;
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fai_req')::uuid and resultado='permitido') then raise exception 'B_DESPESA_SEM_AUDITORIA'; end if;
 r:=pg_temp.fai_ok(pg_temp.fai_despesa(f,sf,'consultar',p2),'B_DESPESA_P2');
 if jsonb_array_length(r->'dados')<>1 or position('68000000-0000-4000-8000-000000000002' in (r->'dados')::text)=0 then raise exception 'B_DESPESA_P2_LINHAS %',r; end if;
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fai_req')::uuid and resultado='permitido') then raise exception 'B_DESPESA_P2_SEM_AUDITORIA'; end if;
 -- Registro com comprovante e upload dos bytes pela policy do Storage, com a sessão interna.
 r:=pg_temp.fai_ok(pg_temp.fai_rpc(f,sf,'financeiro_despesa_privado','api.registrar_despesa',jsonb_build_object(
  'despesa_id','68000000-0000-4000-8000-0000000000f3','paciente_id',p2,'descricao_cifrada',pg_temp.fai_env(),'valor_centavos',1500,
  'data','2026-12-01','responsavel_usuario_id',f,'autorizacao_cifrada',pg_temp.fai_env(),
  'comprovante',jsonb_build_object('objeto_nome','fai-f3','mime_type','application/pdf','tamanho_bytes',10,'digest',repeat('d',43)),
  'chave_idempotencia','fai-f3','digest_idempotencia',repeat('c',43),'auditoria_id',gen_random_uuid())),'B_REGISTRO_P2');
 if pg_temp.fai_enviar_objeto(q,sq,'fai-f3') then raise exception 'B_UPLOAD_POR_SEM_MARCA'; end if;
 if not pg_temp.fai_enviar_objeto(f,sf,'fai-f3') then raise exception 'B_UPLOAD_FINANCEIRO_INTERNO'; end if;
 if pg_temp.fai_enviar_objeto(f,sf,'fai-f3') then raise exception 'B_UPLOAD_REPETIDO_ACEITO'; end if;
 if pg_temp.fai_enviar_objeto(f,sf,'fai-avulso') then raise exception 'B_UPLOAD_AVULSO_ACEITO'; end if;
 if pg_temp.fai_ler_objeto(f,sf,'fai-f3')<>1 or pg_temp.fai_ler_objeto(f,sf,'fai-d2')<>1 then raise exception 'B_DOWNLOAD_FINANCEIRO_INTERNO'; end if;
 if pg_temp.fai_ler_objeto(q,sq,'fai-d2')<>0 or pg_temp.fai_ler_objeto(q,sq,'fai-f3')<>0 then raise exception 'B_DOWNLOAD_SEM_MARCA'; end if;
 if pg_temp.fai_comprovante(f,sf,'fai-d2')<>1 then raise exception 'B_COMPROVANTE_STORAGE'; end if;
 if pg_temp.fai_comprovante(q,sq,'fai-d2')<>0 then raise exception 'B_COMPROVANTE_STORAGE_SEM_MARCA'; end if;
 -- Valor e apuração: a prova é da autorização (resposta aceita e leitura auditada como
 -- permitida); o conteúdo dessas leituras é provado nas suítes próprias do financeiro.
 r:=pg_temp.fai_ok(pg_temp.fai_rpc(f,sf,'financeiro_valor_privado','api.consultar_valor_acordado',
  jsonb_build_object('profissional_usuario_id',q)),'B_VALOR');
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fai_req')::uuid and resultado='permitido') then raise exception 'B_VALOR_SEM_AUDITORIA'; end if;
 r:=pg_temp.fai_ok(pg_temp.fai_rpc(f,sf,'financeiro_apuracao_privado','api.consultar_apuracao_repasse',
  jsonb_build_object('profissional_usuario_id',q,'periodo_inicio','2026-11-01','periodo_fim','2026-11-30')),'B_APURACAO');
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fai_req')::uuid and resultado='permitido') then raise exception 'B_APURACAO_SEM_AUDITORIA'; end if;
 r:=pg_temp.fai_ok(pg_temp.fai_catalogo(f,sf),'B_CATALOGO');
 if (select count(*) from jsonb_array_elements(r#>'{dados,casos}') x where x->>'paciente_id' like '64000000-%')<>2 then raise exception 'B_CATALOGO_CASOS %',r; end if;
 if not exists(select 1 from jsonb_array_elements(r#>'{dados,equipe}') x where x->>'usuario_id'=f::text and x->>'perfil'='financeiro' and (x->>'ativo')::boolean) then
  raise exception 'B_CATALOGO_SEM_A_CONTA_INTERNA %',r;
 end if;
 -- Vínculo de caso para a conta interna: recusado pelo gatilho do #219.
 begin
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
   values(gen_random_uuid(),p2,f,'61000000-0000-4000-8000-00000000000a',pg_temp.fai_env());
  raise exception 'B_VINCULO_FINANCEIRO_ACEITO';
 exception when insufficient_privilege then null; end;
 -- Vínculo forçado (gatilhos desligados só nesta inserção): a negativa clínica vem do perfil.
 set local session_replication_role = replica;
 insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  values('65000000-0000-4000-8000-0000000000f1',p1,f,'61000000-0000-4000-8000-00000000000a',pg_temp.fai_env());
 set local session_replication_role = origin;
 -- Contraprovas: profissional Google e profissional INTERNO (mesmo método de entrada que o
 -- Financeiro), ambos vinculados a P1: a negativa abaixo isola o perfil, não o método.
 insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  values('65000000-0000-4000-8000-0000000000b1',p1,p,'61000000-0000-4000-8000-00000000000a',pg_temp.fai_env());
 -- Duas concessões, uma revogada. Família sem vínculo e Financeiro com vínculo forçado.
 insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 values(gen_random_uuid(),p2,p,'61000000-0000-4000-8000-00000000000a',pg_temp.fai_env());
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
  revogado_por_usuario_id='61000000-0000-4000-8000-00000000000a', motivo_revogacao_cifrado=pg_temp.fai_env()
  where paciente_id=p2 and usuario_id=p;
 r:=pg_temp.fai_ok(pg_temp.fai_rpc('61000000-0000-4000-8000-00000000000a','62000000-0000-4000-8000-00000000000a',
  'acesso_gerenciado_privado','api.listar_acessos_gerenciados','{"incluir_casos_vigentes":true}'::jsonb),'CONTAGEM');
 if not exists(select from jsonb_array_elements(r#>'{dados,itens}') x where x->>'usuario_id'=p::text and x->'casos_vigentes'='1'::jsonb)
  or not exists(select from jsonb_array_elements(r#>'{dados,itens}') x where x->>'funcao'='familia' and x->'casos_vigentes'='0'::jsonb)
  or exists(select from jsonb_array_elements(r#>'{dados,itens}') x where x->>'usuario_id'=f::text and x ? 'casos_vigentes')
  or position(p1::text in r::text)>0 or position(p2::text in r::text)>0 then raise exception 'CONTAGEM_INCORRETA'; end if;
 raise notice 'CONTAGEM_VIGENTE_OK';
 r:=pg_temp.fai_clinicas(q,sq,p1);
 for k in select jsonb_object_keys(r) loop
  if r#>>array[k,'ok'] is distinct from 'true' then raise exception 'B_CONTRAPROVA_%: %',upper(k),r->k; end if;
 end loop;
 r:=pg_temp.fai_clinicas(p,sp,p1);
 for k in select jsonb_object_keys(r) loop
  if r#>>array[k,'ok'] is distinct from 'true' then raise exception 'B_CONTRAPROVA_INTERNA_%: %',upper(k),r->k; end if;
 end loop;
 r:=pg_temp.fai_clinicas(f,sf,p1);
 for k in select jsonb_object_keys(r) loop perform pg_temp.fai_negado(r->k,'B_'||upper(k)); end loop;
 delete from cadastro.acesso_paciente where id='65000000-0000-4000-8000-0000000000f1';
 raise notice 'FASE_B_FINANCEIRO_SEM_CLINICO_OK';
end $$;

-- FASE C ------------------------------------------------------------------------------------
do $$
declare f uuid:='61000000-0000-4000-8000-0000000000f1';
 p uuid:='61000000-0000-4000-8000-0000000000b1'; sp uuid:='62000000-0000-4000-8000-0000000000b1';
 g uuid:='61000000-0000-4000-8000-0000000000d1'; sg uuid:='62000000-0000-4000-8000-0000000000d1';
 opp uuid:='63000000-0000-4000-8000-0000000000b1';
 p1 uuid:='64000000-0000-4000-8000-000000000001'; p2 uuid:='64000000-0000-4000-8000-000000000002'; r jsonb;
begin
 -- Profissional interno vinculado a P1 (fase B): sem a marca, nem o caso dele.
 perform pg_temp.fai_negado(pg_temp.fai_despesa(p,sp,'consultar',p1),'C_PROFISSIONAL_INTERNO_SEM_MARCA_P1');
 perform pg_temp.fai_negado(pg_temp.fai_catalogo(p,sp),'C_PROFISSIONAL_INTERNO_CATALOGO');
 -- Com a marca: o caso vinculado sim, o outro não (regra de 02/12/2026, agora pela entrada interna).
 update identidade.concessao_equipe set habilitado_financeiro=true where id=opp;
 r:=pg_temp.fai_ok(pg_temp.fai_despesa(p,sp,'consultar',p1),'C_PROFISSIONAL_INTERNO_MARCADO_P1');
 if position('68000000-0000-4000-8000-000000000001' in (r->'dados')::text)=0 then raise exception 'C_MARCADO_P1_LINHAS %',r; end if;
 perform pg_temp.fai_negado(pg_temp.fai_despesa(p,sp,'consultar',p2),'C_PROFISSIONAL_INTERNO_MARCADO_P2');
 update identidade.concessao_equipe set habilitado_financeiro=false where id=opp;
 perform pg_temp.fai_negado(pg_temp.fai_despesa(p,sp,'consultar',p1),'C_PROFISSIONAL_INTERNO_DESMARCADO_P1');
 -- Família interna, com sessão válida: fora do financeiro.
 perform pg_temp.fai_negado(pg_temp.fai_despesa(g,sg,'consultar',p1),'C_FAMILIA_INTERNA_DESPESA');
 perform pg_temp.fai_negado(pg_temp.fai_catalogo(g,sg),'C_FAMILIA_INTERNA_CATALOGO');
 if pg_temp.fai_comprovante(g,sg,'fai-d2')<>0 or pg_temp.fai_ler_objeto(g,sg,'fai-d2')<>0 then raise exception 'C_FAMILIA_INTERNA_COMPROVANTE'; end if;
 if identidade.concessao_interna_ativa('63000000-0000-4000-8000-0000000000f1',f) then raise exception 'C_GATE_TURNO_VE_FINANCEIRO'; end if;
 if not identidade.concessao_interna_ativa('63000000-0000-4000-8000-0000000000b1',p) then raise exception 'C_GATE_TURNO_CONTRAPROVA'; end if;
 raise notice 'FASE_C_PROFISSIONAL_INTERNO_E_TURNO_OK';
end $$;

-- FASE D ------------------------------------------------------------------------------------
-- Um fator por vez, numa subtransação desfeita no fim; a negativa e a auditoria são conferidas
-- dentro dela. Depois de desfeita, a mesma sessão volta a operar (a negativa veio do fator).
-- Revogar UMA sessão corta só aquela sessão (como nas demais contas internas); cortar a entrada
-- da pessoa é revogar a concessão ou desativar a conta.
do $$
declare a uuid:='61000000-0000-4000-8000-00000000000a';
 f uuid:='61000000-0000-4000-8000-0000000000f1'; sf uuid:='62000000-0000-4000-8000-0000000000f1';
 sq uuid:='62000000-0000-4000-8000-00000000000c';
 sf2 uuid:='62000000-0000-4000-8000-0000000000f2'; opf uuid:='63000000-0000-4000-8000-0000000000f1';
 p2 uuid:='64000000-0000-4000-8000-000000000002'; r jsonb; caso text; nova jsonb;
begin
 insert into auth.sessions(id,user_id) values(sf2,f);
 -- Sem mutação: OTP no lugar da senha, sessão de outra pessoa e sessão inexistente.
 perform set_config('fai.metodo','otp',true);
 perform pg_temp.fai_negado(pg_temp.fai_despesa(f,sf,'consultar',p2),'D_OTP_COMO_SENHA');
 perform set_config('fai.metodo','',true);
 if pg_temp.fai_admitir(f,sf2,'otp') is not null then raise exception 'D_OTP_ADMITIDO'; end if;
 perform pg_temp.fai_negado(pg_temp.fai_despesa(f,sq,'consultar',p2),'D_SESSAO_ALHEIA');
 perform pg_temp.fai_negado(pg_temp.fai_despesa(f,gen_random_uuid(),'consultar',p2),'D_SESSAO_INEXISTENTE');
 perform pg_temp.fai_ok(pg_temp.fai_despesa(f,sf,'consultar',p2),'D_BASE');
 foreach caso in array array['concessao','conta','email_alterado','email_nao_confirmado','sessao','encerrada','expirada'] loop
  begin
   if caso='concessao' then
    update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),revogada_por_usuario_id=a,
     motivo_revogacao_cifrado=pg_temp.fai_env(),versao=versao+1 where id=opf;
   elsif caso='conta' then
    update public.usuario set ativo=false,versao=versao+1 where id=f;
   elsif caso='email_alterado' then
    update auth.users set email='trocado.financeiro@example.test' where id=f;
   elsif caso='email_nao_confirmado' then
    update auth.users set email_confirmed_at=null where id=f;
   elsif caso='sessao' then
    update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id=a,
     motivo_revogacao_cifrado=pg_temp.fai_env() where session_id=sf;
   elsif caso='encerrada' then
    update identidade.sessao set encerrada_em=clock_timestamp() where session_id=sf;
   else
    update auth.sessions set not_after=clock_timestamp()-interval '1 minute' where id=sf;
   end if;
   if not found then raise exception 'D_%_FIXTURE_SEM_EFEITO',upper(caso); end if;
   r:=pg_temp.fai_despesa(f,sf,'consultar',p2);
   perform pg_temp.fai_negado(r,'D_'||upper(caso));
   if not exists(select 1 from auditoria.evento where request_id=(r->>'fai_req')::uuid and resultado='negado') then
    raise exception 'D_%_SEM_AUDITORIA',upper(caso);
   end if;
   perform pg_temp.fai_negado(pg_temp.fai_catalogo(f,sf),'D_'||upper(caso)||'_CATALOGO');
   if pg_temp.fai_ler_objeto(f,sf,'fai-d2')<>0 then raise exception 'D_%_COMPROVANTE_LIDO',upper(caso); end if;
   nova:=pg_temp.fai_admitir(f,sf2,'password');
   if caso in ('sessao','encerrada','expirada') then
    -- Só aquela sessão caiu: a entrada nova legítima é admitida e opera; a antiga segue negada.
    if nova#>>'{usuario,perfil}' is distinct from 'financeiro' then raise exception 'D_%_ENTRADA_NOVA_RECUSADA %',upper(caso),nova; end if;
    perform pg_temp.fai_ok(pg_temp.fai_despesa(f,sf2,'consultar',p2),'D_'||upper(caso)||'_SESSAO_NOVA');
    perform pg_temp.fai_negado(pg_temp.fai_despesa(f,sf,'consultar',p2),'D_'||upper(caso)||'_ANTIGA_APOS_NOVA');
   elsif nova is not null then
    raise exception 'D_%_ENTRADA_NOVA %',upper(caso),nova;
   end if;
   raise exception using message='FAI_DESFAZER';
  exception when raise_exception then
   if sqlerrm<>'FAI_DESFAZER' then raise; end if;
  end;
  perform pg_temp.fai_ok(pg_temp.fai_despesa(f,sf,'consultar',p2),'D_'||upper(caso)||'_DESFEITA');
 end loop;
 raise notice 'FASE_D_REVOGACAO_OK';
end $$;

-- FASE E ------------------------------------------------------------------------------------
do $$
declare a uuid:='61000000-0000-4000-8000-00000000000a'; sa uuid:='62000000-0000-4000-8000-00000000000a';
 f uuid:='61000000-0000-4000-8000-0000000000f1'; sf uuid:='62000000-0000-4000-8000-0000000000f1';
 opf uuid:='63000000-0000-4000-8000-0000000000f1'; opp uuid:='63000000-0000-4000-8000-0000000000b1';
 p uuid:='61000000-0000-4000-8000-0000000000b1'; r jsonb; versao integer;
 rr uuid:='61000000-0000-4000-8000-0000000000c2'; cr uuid;
begin
 -- A conta Financeiro não converte ninguém: alvo conversível (Google, marcado, sem vínculo).
 cr:=pg_temp.fai_ator(rr,'62000000-0000-4000-8000-0000000000c2','profissional');
 update identidade.concessao_equipe set habilitado_financeiro=true where id=cr returning habilitacao_financeira_versao into versao;
 perform pg_temp.fai_negado(pg_temp.fai_converter(f,sf,cr,versao,'fai-conv-por-f'),'E_FINANCEIRO_CONVERTE');
 if (select perfil from public.usuario where id=rr) is distinct from 'profissional'
  or (select perfil from identidade.concessao_equipe where id=cr) is distinct from 'profissional' then
  raise exception 'E_ALVO_ALTERADO_POR_FINANCEIRO';
 end if;
 -- Contraprova: o mesmo alvo é conversível pela Administradora (a negativa acima veio do ator).
 perform pg_temp.fai_ok(pg_temp.fai_converter(a,sa,cr,versao,'fai-conv-por-a'),'E_ADMIN_CONVERTE');
 r:=pg_temp.fai_converter(a,sa,opf,0,'fai-conv-f');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'E_CONVERTER_FINANCEIRO_INTERNO %',r; end if;
 -- Conta interna de profissional, marcada no financeiro: continua não convertível (a função do
 -- acesso gerenciado decide o perfil na entrada; o caminho é criar a conta Financeiro).
 update identidade.concessao_equipe set habilitado_financeiro=true where id=opp returning habilitacao_financeira_versao into versao;
 r:=pg_temp.fai_converter(a,sa,opp,versao,'fai-conv-p');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'E_CONVERTER_PROFISSIONAL_INTERNO %',r; end if;
 if (select perfil from public.usuario where id=p) is distinct from 'profissional'
  or (select perfil from identidade.concessao_equipe where id=opp) is distinct from 'profissional'
  or (select funcao from identidade.acesso_gerenciado where operacao_id=opp) is distinct from 'profissional' then
  raise exception 'E_CONTA_ALTERADA';
 end if;
 raise notice 'FASE_E_CONVERSAO_COERENTE_OK';
end $$;

-- FASE F ------------------------------------------------------------------------------------
-- Como `postgres`, o papel indicado no rascunho. Primeiro o freio: com a conta Financeiro
-- existente, a reversão tem de falhar. Os erros impressos aqui são esperados; o \if confere
-- que houve falha (sem o freio, todos os comandos passariam e ERROR ficaria falso).
do $$ begin raise notice 'F_FREIO_ERROS_ESPERADOS_A_SEGUIR_OK'; end $$;
savepoint fai_freio;
set local role postgres;
\set ON_ERROR_STOP off
\i /repo/supabase/drafts/20261210100000_financeiro_acesso_interno_rollback.sql
\set ON_ERROR_STOP on
\if :ERROR
rollback to savepoint fai_freio;
do $$ begin
 if position('contexto_interno' in (select prosrc from pg_proc where oid='operacao.financeiro_audiencia_privada(uuid,uuid)'::regprocedure))=0 then
  raise exception 'F_FREIO_DESFEZ_ALGO';
 end if;
 raise notice 'FASE_F_FREIO_OK';
end $$;
\else
rollback to savepoint fai_freio;
select pg_temp.fai_falhar('F_FREIO_NAO_DISPAROU');
\endif
-- Sem conta Financeiro, a reversão passa como `postgres`.
delete from identidade.acesso_gerenciado where funcao='financeiro';
set local role postgres;
\i /repo/supabase/drafts/20261210100000_financeiro_acesso_interno_rollback.sql
reset role;
do $$ begin
 if exists(select 1 from fai_atributos a join pg_proc p on p.oid=a.assinatura::regprocedure
   where p.proowner<>a.proowner or p.proacl::text is distinct from a.acl or p.prosecdef<>a.prosecdef or p.proconfig is distinct from a.proconfig) then
  raise exception 'F_ATRIBUTOS_NAO_PRESERVADOS';
 end if;
 if position('contexto_interno' in (select prosrc from pg_proc where oid='operacao.financeiro_audiencia_privada(uuid,uuid)'::regprocedure))>0
  or position('''financeiro''' in (select prosrc from pg_proc where oid='api.acesso_gerenciado_privado(jsonb)'::regprocedure))>0
  or position('''financeiro''' in (select pg_get_constraintdef(oid) from pg_constraint where conname='acesso_gerenciado_funcao_check'))>0
  or has_function_privilege('ffcmapp_financeiro_audiencia_owner','identidade.contexto_acesso_vigente(boolean)','EXECUTE') then
  raise exception 'F_REVERSAO_INCOMPLETA';
 end if;
 raise notice 'FASE_F_REVERSAO_OK';
end $$;
rollback;
