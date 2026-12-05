\set ON_ERROR_STOP on
-- 20261210100000_financeiro_acesso_interno sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de todas
-- as migrations novas (scripts/local/base-producao.sh ou
-- scripts/testar-financeiro-acesso-interno-producao-local.sh). Tudo numa transação desfeita no fim.
--
-- Fase A: a Administradora cria a conta interna `financeiro` pelo caminho de Acessos (reserva e
-- confirmação atestadas); sem e-mail confirmado a entrada é recusada; depois do OTP a entrada por
-- senha devolve perfil e função `financeiro`; cada passo auditado. Quem não é Administrador não cria.
-- Fase B: a conta interna opera o financeiro de todos os casos sem vínculo (despesa, comprovante,
-- valor, apuração, catálogo) e é negada no clínico, mesmo com vínculo forçado; vínculo novo é
-- recusado; a contraprova (profissional vinculado) lê o clínico; Acessos continua só do Administrador.
-- Fase C: profissional interno sem a marca segue fora do financeiro; o gate do turno não vê a
-- conta Financeiro interna.
-- Fase D: revogação da concessão, da sessão e desativação da conta cortam o financeiro e a
-- entrada nova; desfeitas, a mesma sessão volta a operar (a negativa veio da revogação).
-- Fase E: conversão continua coerente: recusada para a conta Financeiro interna e para conta
-- interna de profissional marcada; nada muda nelas.
-- Fase F: reversão (rascunho) no mesmo banco descartável.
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
 perform pg_temp.fai_claims(ator,sid,pg_temp.fai_metodo(ator));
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
declare e jsonb; r jsonb; sessao jsonb;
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
 insert into auth.sessions(id,user_id) values(sid,alvo);
 if pg_temp.fai_admitir(alvo,sid,'password') is not null or exists(select 1 from identidade.sessao where session_id=sid) then
  raise exception 'ENTRADA_SEM_EMAIL_CONFIRMADO_%',funcao;
 end if;
 update auth.users set email_confirmed_at=clock_timestamp() where id=alvo;
 perform pg_temp.fai_claims(alvo,sid,'otp');
 set local role authenticated;
 r:=api.confirmar_email_acesso_interno_nativo(gen_random_uuid());
 reset role;
 if r->>'ok' is distinct from 'true' then raise exception 'OTP_% %',funcao,r; end if;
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
 values('68000000-0000-4000-8000-000000000002','68000000-0000-4000-8000-000000000002',1,'64000000-0000-4000-8000-000000000002',pg_temp.fai_env(),900,
 '2026-12-01','61000000-0000-4000-8000-00000000000a',pg_temp.fai_env(),'fai-d2','application/pdf',10,repeat('d',43),'61000000-0000-4000-8000-00000000000a');

-- FASE A ------------------------------------------------------------------------------------
do $$
declare a uuid:='61000000-0000-4000-8000-00000000000a'; sa uuid:='62000000-0000-4000-8000-00000000000a';
 q uuid:='61000000-0000-4000-8000-00000000000c'; sq uuid:='62000000-0000-4000-8000-00000000000c';
 f uuid:='61000000-0000-4000-8000-0000000000f1'; sf uuid:='62000000-0000-4000-8000-0000000000f1'; opf uuid:='63000000-0000-4000-8000-0000000000f1';
 p uuid:='61000000-0000-4000-8000-0000000000b1'; sp uuid:='62000000-0000-4000-8000-0000000000b1'; opp uuid:='63000000-0000-4000-8000-0000000000b1';
 opx uuid:='63000000-0000-4000-8000-0000000000e1'; r jsonb; sessao jsonb;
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
 -- A própria conta Financeiro não administra Acessos.
 r:=pg_temp.fai_rpc(f,sf,'acesso_gerenciado_privado','api.listar_acessos_gerenciados','{}'::jsonb);
 perform pg_temp.fai_negado(r,'A_FINANCEIRO_LISTA_ACESSOS');
 raise notice 'FASE_A_CRIACAO_E_ENTRADA_OK';
end $$;

-- FASE B ------------------------------------------------------------------------------------
do $$
declare f uuid:='61000000-0000-4000-8000-0000000000f1'; sf uuid:='62000000-0000-4000-8000-0000000000f1';
 q uuid:='61000000-0000-4000-8000-00000000000c'; sq uuid:='62000000-0000-4000-8000-00000000000c';
 p1 uuid:='64000000-0000-4000-8000-000000000001'; p2 uuid:='64000000-0000-4000-8000-000000000002'; r jsonb; k text;
begin
 perform pg_temp.fai_ok(pg_temp.fai_despesa(f,sf,'consultar',p1),'B_DESPESA_P1');
 r:=pg_temp.fai_ok(pg_temp.fai_despesa(f,sf,'consultar',p2),'B_DESPESA_P2');
 if jsonb_array_length(r->'dados')<>1 then raise exception 'B_DESPESA_P2_LINHAS %',r; end if;
 perform pg_temp.fai_ok(pg_temp.fai_despesa(f,sf,'registrar',p2),'B_REGISTRO_P2');
 perform pg_temp.fai_claims(f,sf,'password');
 if operacao.objeto_comprovante_autorizado('financeiro-comprovantes','fai-d2',false) is not true then raise exception 'B_COMPROVANTE'; end if;
 perform pg_temp.fai_ok(pg_temp.fai_rpc(f,sf,'financeiro_valor_privado','api.consultar_valor_acordado',
  jsonb_build_object('profissional_usuario_id',q)),'B_VALOR');
 perform pg_temp.fai_ok(pg_temp.fai_rpc(f,sf,'financeiro_apuracao_privado','api.consultar_apuracao_repasse',
  jsonb_build_object('profissional_usuario_id',q,'periodo_inicio','2026-11-01','periodo_fim','2026-11-30')),'B_APURACAO');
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
 r:=pg_temp.fai_clinicas(q,sq,p1);
 for k in select jsonb_object_keys(r) loop
  if r#>>array[k,'ok'] is distinct from 'true' then raise exception 'B_CONTRAPROVA_%: %',upper(k),r->k; end if;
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
 p2 uuid:='64000000-0000-4000-8000-000000000002';
begin
 perform pg_temp.fai_negado(pg_temp.fai_despesa(p,sp,'consultar',p2),'C_PROFISSIONAL_INTERNO_DESPESA');
 perform pg_temp.fai_negado(pg_temp.fai_catalogo(p,sp),'C_PROFISSIONAL_INTERNO_CATALOGO');
 if identidade.concessao_interna_ativa('63000000-0000-4000-8000-0000000000f1',f) then raise exception 'C_GATE_TURNO_VE_FINANCEIRO'; end if;
 if not identidade.concessao_interna_ativa('63000000-0000-4000-8000-0000000000b1',p) then raise exception 'C_GATE_TURNO_CONTRAPROVA'; end if;
 raise notice 'FASE_C_PROFISSIONAL_INTERNO_E_TURNO_OK';
end $$;

-- FASE D ------------------------------------------------------------------------------------
-- Cada revogação roda numa subtransação desfeita no fim; a negativa e a auditoria são
-- conferidas dentro dela. Depois de desfeita, a mesma sessão volta a operar.
do $$
declare a uuid:='61000000-0000-4000-8000-00000000000a';
 f uuid:='61000000-0000-4000-8000-0000000000f1'; sf uuid:='62000000-0000-4000-8000-0000000000f1';
 sf2 uuid:='62000000-0000-4000-8000-0000000000f2'; opf uuid:='63000000-0000-4000-8000-0000000000f1';
 p2 uuid:='64000000-0000-4000-8000-000000000002'; r jsonb; caso text;
begin
 insert into auth.sessions(id,user_id) values(sf2,f);
 foreach caso in array array['concessao','sessao','conta'] loop
  begin
   if caso='concessao' then
    update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),revogada_por_usuario_id=a,
     motivo_revogacao_cifrado=pg_temp.fai_env(),versao=versao+1 where id=opf;
   elsif caso='sessao' then
    update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id=a,
     motivo_revogacao_cifrado=pg_temp.fai_env() where session_id=sf;
   else
    update public.usuario set ativo=false,versao=versao+1 where id=f;
   end if;
   r:=pg_temp.fai_despesa(f,sf,'consultar',p2);
   perform pg_temp.fai_negado(r,'D_'||upper(caso));
   if not exists(select 1 from auditoria.evento where request_id=(r->>'fai_req')::uuid and resultado='negado') then
    raise exception 'D_%_SEM_AUDITORIA',upper(caso);
   end if;
   perform pg_temp.fai_negado(pg_temp.fai_catalogo(f,sf),'D_'||upper(caso)||'_CATALOGO');
   if caso<>'sessao' and pg_temp.fai_admitir(f,sf2,'password') is not null then raise exception 'D_%_ENTRADA_NOVA',upper(caso); end if;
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
 opf uuid:='63000000-0000-4000-8000-0000000000f1'; opp uuid:='63000000-0000-4000-8000-0000000000b1';
 p uuid:='61000000-0000-4000-8000-0000000000b1'; r jsonb; versao integer;
begin
 r:=pg_temp.fai_converter(a,sa,opf,0,'fai-conv-f');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'E_CONVERTER_FINANCEIRO_INTERNO %',r; end if;
 -- Conta interna de profissional, marcada no financeiro: continua não convertível (a função do
 -- acesso gerenciado decide o perfil na entrada; o caminho é criar a conta Financeiro).
 update identidade.concessao_equipe set habilitado_financeiro=true where id=opp returning habilitacao_financeira_versao into versao;
 r:=pg_temp.fai_converter(a,sa,opp,versao,'fai-conv-p');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'E_CONVERTER_PROFISSIONAL_INTERNO %',r; end if;
 if (select perfil from public.usuario where id=p)<>'profissional'
  or (select perfil from identidade.concessao_equipe where id=opp)<>'profissional'
  or (select funcao from identidade.acesso_gerenciado where operacao_id=opp)<>'profissional' then
  raise exception 'E_CONTA_ALTERADA';
 end if;
 raise notice 'FASE_E_CONVERSAO_COERENTE_OK';
end $$;

-- FASE F ------------------------------------------------------------------------------------
-- A reversão recusa enquanto houver conta Financeiro interna; aqui ela é retirada antes.
delete from identidade.acesso_gerenciado where funcao='financeiro';
\i /repo/supabase/drafts/20261210100000_financeiro_acesso_interno_rollback.sql
do $$ begin
 if position('contexto_interno' in (select prosrc from pg_proc where oid='operacao.financeiro_audiencia_privada(uuid,uuid)'::regprocedure))>0
  or position('''financeiro''' in (select prosrc from pg_proc where oid='api.acesso_gerenciado_privado(jsonb)'::regprocedure))>0
  or position('''financeiro''' in (select pg_get_constraintdef(oid) from pg_constraint where conname='acesso_gerenciado_funcao_check'))>0
  or has_function_privilege('ffcmapp_financeiro_audiencia_owner','identidade.contexto_acesso_vigente(boolean)','EXECUTE') then
  raise exception 'F_REVERSAO_INCOMPLETA';
 end if;
 raise notice 'FASE_F_REVERSAO_OK';
end $$;
rollback;
