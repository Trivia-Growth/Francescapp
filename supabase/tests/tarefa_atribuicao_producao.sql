\set ON_ERROR_STOP on
-- 20261215200000_tarefa_atribuicao sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de todas as
-- migrations novas (scripts/local/base-producao.sh ou
-- scripts/testar-tarefa-atribuicao-producao-local.sh). Tudo numa transação desfeita no fim.
--
-- Decisões do dono e da coordenação de 06/12/2026: responsável da tarefa é conta da equipe com
-- vínculo vigente, escolhida pelo CM responsável vigente ou pela Administradora; tarefas antigas
-- mantêm o texto; a Administradora lê as tarefas (D5) e não grava conteúdo.
-- Fase A: positivas — CM e Administradora atribuem; consulta do caso por quem tem vínculo;
--   Minhas tarefas do responsável.
-- Fase B: negativas — profissional não CM, CM de outro caso, titular sem vínculo, sem vínculo,
--   Família e Financeiro; responsável sem vínculo, Família, Financeiro e Administradora sem
--   vínculo; tarefa de outro caso; conflito de versão; recusas auditadas e sem gravação.
-- Fase C: revogação — o responsável que perde o vínculo sai de Minhas tarefas e a consulta marca
--   `com_acesso = false`; acesso direto à tabela negado e linhas imutáveis.
-- Fase D: leitura das tarefas pela Administradora (auditada); desde 14/12/2026 (D1) a escrita
--   dela passa pela autorização (a prova positiva completa está em
--   administrador_sem_vinculo_producao.sql); a profissional segue lendo; Família recusada também
--   no RLS; o conteúdo antigo (texto) fica intocado.
-- Fase E: repasse do cadastro fica dentro do limite com mais de 500 atribuições antigas.
-- Dados fictícios; Vault com chave fictícia; Auth com stand-ins.
\c - supabase_admin
begin;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.ta','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.ta') on conflict do nothing;
-- O autenticador legado lê o HMAC de e-mail antes de decidir: sem ele a recusa do Financeiro
-- seria 55000 (configuração), não a negativa de autorização que esta prova exige.
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');

create function pg_temp.ta_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"ta","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function pg_temp.ta_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function pg_temp.ta_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','ta','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
create function pg_temp.ta_ator(id uuid,sid uuid,perfil text) returns void language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,pg_temp.ta_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.ta_env(),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
end $$;
create function pg_temp.ta_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;
-- RPC de atribuição: (sessão, pedido, operação, comando atestado).
create function pg_temp.ta_atr(ator uuid,sid uuid,op text,e jsonb) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform pg_temp.ta_claims(ator,sid);
 t:=pg_temp.ta_assinar(jsonb_build_object('request_id',req)||e,'api.tarefa_atribuicao.'||op);
 begin
  set local role authenticated;
  select api.tarefa_atribuicao(sid,req,op,t) into r;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('ta_req',req);
end $$;
create function pg_temp.ta_atribuir(ator uuid,sid uuid,paciente uuid,tarefa uuid,versao int,responsavel uuid) returns jsonb language sql as $$
 select pg_temp.ta_atr(ator,sid,'atribuir',jsonb_build_object('paciente_id',paciente,'tarefa_id',tarefa,'id',gen_random_uuid(),
  'versao',versao,'responsavel_usuario_id',responsavel)) $$;
create function pg_temp.ta_consultar(ator uuid,sid uuid,paciente uuid) returns jsonb language sql as $$
 select pg_temp.ta_atr(ator,sid,'consultar',jsonb_build_object('paciente_id',paciente)) $$;
create function pg_temp.ta_minhas(ator uuid,sid uuid) returns jsonb language sql as $$
 select pg_temp.ta_atr(ator,sid,'minhas','{}'::jsonb) $$;
-- Tarefas pela RPC existente (wrapper da rota).
create function pg_temp.ta_tarefas(ator uuid,sid uuid,acao text,e jsonb) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform pg_temp.ta_claims(ator,sid);
 t:=pg_temp.ta_assinar(jsonb_build_object('request_id',req)||e,acao);
 begin
  set local role authenticated;
  select api.tarefa_cuidado_privado(t) into r;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('ta_req',req);
end $$;
create function pg_temp.ta_erro(r jsonb,codigo text,rotulo text) returns void language plpgsql as $$
begin
 if r#>>'{erro,codigo}' is distinct from codigo or r ? 'atribuicoes' or r ? 'tarefas' then
  raise exception '%_ESPERAVA_% %',rotulo,codigo,r;
 end if;
 if not exists(select 1 from auditoria.evento ev where ev.request_id=(r->>'ta_req')::uuid and ev.resultado='negado') then
  raise exception '%_SEM_AUDITORIA %',rotulo,r;
 end if;
end $$;
-- Família: a fixture não admite sessão familiar pelo fluxo real (a admissão compartilhada recusa
-- com `nao_autenticado`, antes de auditar). Com sessão admitida, o perfil é recusado no corpo
-- (`sem_permissao`). Aqui vale qualquer das duas recusas, nunca dado.
create function pg_temp.ta_recusado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r#>>'{erro,codigo}' not in ('sem_permissao','nao_autenticado') or r ? 'atribuicoes' or r ? 'tarefas' or r ? 'excecao' then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
end $$;
create function pg_temp.ta_ok(r jsonb,rotulo text) returns jsonb language plpgsql as $$
begin
 if r ? 'erro' or r ? 'excecao' then raise exception '%_POSITIVA %',rotulo,r; end if;
 if not exists(select 1 from auditoria.evento ev where ev.request_id=(r->>'ta_req')::uuid and ev.resultado='permitido') then
  raise exception '%_SEM_AUDITORIA %',rotulo,r;
 end if;
 return r;
end $$;

-- Atores: Administradora A; CM C titular de P1; S substituta vigente de P1 (vinculada); profissional P (P1, não CM); Q (P1, alvo);
-- R profissional sem vínculo; D titular de P2 e vinculada a P1; T titular de P3 sem vínculo;
-- Família G (P1); Financeiro F (o banco já impede vínculo ao Financeiro).
select pg_temp.ta_ator('a8100000-0000-4000-8000-00000000000a','a8200000-0000-4000-8000-00000000000a','administrador');
select pg_temp.ta_ator('a8100000-0000-4000-8000-00000000000c','a8200000-0000-4000-8000-00000000000c','profissional');
select pg_temp.ta_ator('a8100000-0000-4000-8000-00000000000b','a8200000-0000-4000-8000-00000000000b','profissional');
select pg_temp.ta_ator('a8100000-0000-4000-8000-000000000001','a8200000-0000-4000-8000-000000000001','profissional');
select pg_temp.ta_ator('a8100000-0000-4000-8000-000000000002','a8200000-0000-4000-8000-000000000002','profissional');
select pg_temp.ta_ator('a8100000-0000-4000-8000-00000000000d','a8200000-0000-4000-8000-00000000000d','profissional');
select pg_temp.ta_ator('a8100000-0000-4000-8000-000000000007','a8200000-0000-4000-8000-000000000007','profissional');
select pg_temp.ta_ator('a8100000-0000-4000-8000-00000000000f','a8200000-0000-4000-8000-00000000000f','financeiro');
select pg_temp.ta_ator('a8100000-0000-4000-8000-000000000005','a8200000-0000-4000-8000-000000000005','profissional');
select pg_temp.ta_familia('a8100000-0000-4000-8000-000000000006','a8200000-0000-4000-8000-000000000006');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('a8b00000-0000-4000-8000-000000000001','lote-ta','a8100000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('a8b00000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('a8400000-0000-4000-8000-000000000001',pg_temp.ta_env(),'a8100000-0000-4000-8000-00000000000a'),
 ('a8400000-0000-4000-8000-000000000002',pg_temp.ta_env(),'a8100000-0000-4000-8000-00000000000a'),
 ('a8400000-0000-4000-8000-000000000003',pg_temp.ta_env(),'a8100000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(),v.p::uuid,v.u::uuid,'a8100000-0000-4000-8000-00000000000a',pg_temp.ta_env()
 from (values
  ('a8400000-0000-4000-8000-000000000001','a8100000-0000-4000-8000-00000000000c'),
  ('a8400000-0000-4000-8000-000000000001','a8100000-0000-4000-8000-00000000000b'),
  ('a8400000-0000-4000-8000-000000000001','a8100000-0000-4000-8000-000000000001'),
  ('a8400000-0000-4000-8000-000000000001','a8100000-0000-4000-8000-00000000000d'),
  ('a8400000-0000-4000-8000-000000000001','a8100000-0000-4000-8000-000000000006'),
  ('a8400000-0000-4000-8000-000000000001','a8100000-0000-4000-8000-000000000005'),
  ('a8400000-0000-4000-8000-000000000002','a8100000-0000-4000-8000-00000000000d'),
  ('a8400000-0000-4000-8000-000000000003','a8100000-0000-4000-8000-000000000007')) v(p,u);
update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='a8100000-0000-4000-8000-00000000000a',
  motivo_revogacao_cifrado=pg_temp.ta_env()
 where paciente_id='a8400000-0000-4000-8000-000000000003' and usuario_id='a8100000-0000-4000-8000-000000000007';
with titulares(p,r) as (values
  ('a8400000-0000-4000-8000-000000000001'::uuid,'a8100000-0000-4000-8000-00000000000c'::uuid),
  ('a8400000-0000-4000-8000-000000000002'::uuid,'a8100000-0000-4000-8000-00000000000d'::uuid),
  ('a8400000-0000-4000-8000-000000000003'::uuid,'a8100000-0000-4000-8000-000000000007'::uuid)),
 evento as (insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  select gen_random_uuid(),'a8100000-0000-4000-8000-00000000000a','fixture','acompanhamento_caso',p,'permitido',gen_random_uuid() from titulares
  returning id,objeto_id)
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 select gen_random_uuid(),t.p,1,'ativo',t.r,ev.id,'a8100000-0000-4000-8000-00000000000a'
 from titulares t join evento ev on ev.objeto_id=t.p;
-- S é substituta vigente do CM de P1.
with evento as (insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values(gen_random_uuid(),'a8100000-0000-4000-8000-00000000000a','fixture','substituicao_case_manager','a8400000-0000-4000-8000-000000000001','permitido',gen_random_uuid())
 returning id)
insert into cadastro.substituicao_case_manager(id,paciente_id,versao,responsavel_usuario_id,substituto_usuario_id,inicio,fim,motivo_cifrado,auditoria_id,registrada_por_usuario_id)
 select gen_random_uuid(),'a8400000-0000-4000-8000-000000000001',1,'a8100000-0000-4000-8000-00000000000c','a8100000-0000-4000-8000-000000000005',
  clock_timestamp()-interval '1 day',clock_timestamp()+interval '7 days',pg_temp.ta_env(),evento.id,'a8100000-0000-4000-8000-00000000000a' from evento;
-- Tarefas antigas (responsável em texto dentro do envelope): T1 e T2 em P1, T3 em P2, T4 em P3.
insert into cadastro.tarefa_cuidado(id,paciente_id) values
 ('a8500000-0000-4000-8000-000000000001','a8400000-0000-4000-8000-000000000001'),
 ('a8500000-0000-4000-8000-000000000002','a8400000-0000-4000-8000-000000000001'),
 ('a8500000-0000-4000-8000-000000000003','a8400000-0000-4000-8000-000000000002'),
 ('a8500000-0000-4000-8000-000000000004','a8400000-0000-4000-8000-000000000003');
insert into cadastro.tarefa_cuidado_versao(id,tarefa_id,versao,conteudo_cifrado,criado_por_usuario_id)
 select gen_random_uuid(),t.id,1,pg_temp.ta_env(),'a8100000-0000-4000-8000-00000000000b' from cadastro.tarefa_cuidado t
 where t.id::text like 'a8500000-%';
create temporary table ta_conteudo_antes on commit drop as
 select v.id,v.conteudo_cifrado from cadastro.tarefa_cuidado_versao v where v.tarefa_id::text like 'a8500000-%';

-- FASE A: positivas -------------------------------------------------------------------------
do $$
declare a uuid:='a8100000-0000-4000-8000-00000000000a'; sa uuid:='a8200000-0000-4000-8000-00000000000a';
 c uuid:='a8100000-0000-4000-8000-00000000000c'; sc uuid:='a8200000-0000-4000-8000-00000000000c';
 p uuid:='a8100000-0000-4000-8000-00000000000b'; sp uuid:='a8200000-0000-4000-8000-00000000000b';
 q uuid:='a8100000-0000-4000-8000-000000000001'; sq uuid:='a8200000-0000-4000-8000-000000000001';
 p1 uuid:='a8400000-0000-4000-8000-000000000001';
 t1 uuid:='a8500000-0000-4000-8000-000000000001'; t2 uuid:='a8500000-0000-4000-8000-000000000002';
 r jsonb;
begin
 -- Antes de qualquer atribuição: lista vazia, CM pode atribuir e vê as contas elegíveis.
 r:=pg_temp.ta_ok(pg_temp.ta_consultar(c,sc,p1),'CM_CONSULTA_VAZIA');
 if r->'pode_atribuir' is distinct from 'true'::jsonb or r->'atribuicoes' <> '[]'::jsonb
  or not (r->'contas') @> jsonb_build_array(jsonb_build_object('id',q,'elegivel',true))
  or (r->'contas') @> jsonb_build_array(jsonb_build_object('id','a8100000-0000-4000-8000-000000000006'))
  or (r->'contas') @> jsonb_build_array(jsonb_build_object('id','a8100000-0000-4000-8000-00000000000f'))
  or (r->'contas') @> jsonb_build_array(jsonb_build_object('id','a8100000-0000-4000-8000-000000000002')) then
  raise exception 'CM_CONSULTA_VAZIA %',r;
 end if;
 r:=pg_temp.ta_ok(pg_temp.ta_atribuir(c,sc,p1,t1,0,q),'CM_ATRIBUI');
 if r#>>'{atribuicoes,0,responsavel_usuario_id}' is distinct from q::text or r#>>'{atribuicoes,0,versao}' <> '1' then
  raise exception 'CM_ATRIBUI_PROJECAO %',r;
 end if;
 -- A Administradora (sem vínculo) reatribui e o CM atribui a si mesmo.
 perform pg_temp.ta_ok(pg_temp.ta_atribuir(a,sa,p1,t1,1,p),'ADMIN_ATRIBUI');
 perform pg_temp.ta_ok(pg_temp.ta_atribuir(c,sc,p1,t2,0,c),'CM_ATRIBUI_A_SI');
 r:=pg_temp.ta_ok(pg_temp.ta_consultar(a,sa,p1),'ADMIN_CONSULTA');
 if r->'pode_atribuir' is distinct from 'true'::jsonb or jsonb_array_length(r->'atribuicoes')<>2 then raise exception 'ADMIN_CONSULTA %',r; end if;
 -- Profissional não CM: vê as atribuições e os nomes delas, sem poder atribuir nem ver a lista elegível.
 r:=pg_temp.ta_ok(pg_temp.ta_consultar(p,sp,p1),'PROFISSIONAL_CONSULTA');
 if r->'pode_atribuir' is distinct from 'false'::jsonb or jsonb_array_length(r->'atribuicoes')<>2
  or exists(select 1 from jsonb_array_elements(r->'contas') k where (k->>'elegivel')::boolean)
  or (r->'contas') @> jsonb_build_array(jsonb_build_object('id',q)) then
  raise exception 'PROFISSIONAL_CONSULTA %',r;
 end if;
 r:=pg_temp.ta_ok(pg_temp.ta_minhas(p,sp),'MINHAS_P');
 if r->'tarefas' <> jsonb_build_array(jsonb_build_object('paciente_id',p1,'tarefa_id',t1)) then raise exception 'MINHAS_P %',r; end if;
 r:=pg_temp.ta_ok(pg_temp.ta_minhas(q,sq),'MINHAS_Q');
 if r->'tarefas' <> '[]'::jsonb then raise exception 'MINHAS_Q_REATRIBUIDA %',r; end if;
 if (select count(*) from cadastro.tarefa_atribuicao)<>3 then raise exception 'ATRIBUICOES_GRAVADAS'; end if;
 -- A substituta vigente também gere o caso.
 r:=pg_temp.ta_ok(pg_temp.ta_atribuir('a8100000-0000-4000-8000-000000000005','a8200000-0000-4000-8000-000000000005',p1,t2,1,c),'SUBSTITUTA_ATRIBUI');
 if not (r->'atribuicoes') @> jsonb_build_array(jsonb_build_object('tarefa_id',t2,'versao',2)) then raise exception 'SUBSTITUTA_VERSAO %',r; end if;
 raise notice 'FASE_A_POSITIVAS_OK';
end $$;

-- FASE B: negativas -------------------------------------------------------------------------
do $$
declare a uuid:='a8100000-0000-4000-8000-00000000000a'; sa uuid:='a8200000-0000-4000-8000-00000000000a';
 c uuid:='a8100000-0000-4000-8000-00000000000c'; sc uuid:='a8200000-0000-4000-8000-00000000000c';
 p uuid:='a8100000-0000-4000-8000-00000000000b'; sp uuid:='a8200000-0000-4000-8000-00000000000b';
 q uuid:='a8100000-0000-4000-8000-000000000001';
 r0 uuid:='a8100000-0000-4000-8000-000000000002'; sr uuid:='a8200000-0000-4000-8000-000000000002';
 d uuid:='a8100000-0000-4000-8000-00000000000d'; sd uuid:='a8200000-0000-4000-8000-00000000000d';
 t uuid:='a8100000-0000-4000-8000-000000000007'; st uuid:='a8200000-0000-4000-8000-000000000007';
 g uuid:='a8100000-0000-4000-8000-000000000006'; sg uuid:='a8200000-0000-4000-8000-000000000006';
 f uuid:='a8100000-0000-4000-8000-00000000000f'; sf uuid:='a8200000-0000-4000-8000-00000000000f';
 p1 uuid:='a8400000-0000-4000-8000-000000000001'; p3 uuid:='a8400000-0000-4000-8000-000000000003';
 t1 uuid:='a8500000-0000-4000-8000-000000000001'; t3 uuid:='a8500000-0000-4000-8000-000000000003';
 t4 uuid:='a8500000-0000-4000-8000-000000000004';
 antes bigint:=(select count(*) from cadastro.tarefa_atribuicao);
begin
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(p,sp,p1,t1,2,q),'sem_permissao','PROFISSIONAL_NAO_CM_ATRIBUI');
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(d,sd,p1,t1,2,q),'sem_permissao','CM_OUTRO_CASO_ATRIBUI');
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(t,st,p3,t4,0,t),'sem_permissao','TITULAR_SEM_VINCULO_ATRIBUI');
 perform pg_temp.ta_erro(pg_temp.ta_consultar(t,st,p3),'sem_permissao','TITULAR_SEM_VINCULO_CONSULTA');
 perform pg_temp.ta_erro(pg_temp.ta_consultar(r0,sr,p1),'sem_permissao','SEM_VINCULO_CONSULTA');
 perform pg_temp.ta_recusado(pg_temp.ta_consultar(g,sg,p1),'FAMILIA_CONSULTA');
 perform pg_temp.ta_recusado(pg_temp.ta_atribuir(g,sg,p1,t1,2,g),'FAMILIA_ATRIBUI');
 perform pg_temp.ta_recusado(pg_temp.ta_minhas(g,sg),'FAMILIA_MINHAS');
 perform pg_temp.ta_erro(pg_temp.ta_consultar(f,sf,p1),'sem_permissao','FINANCEIRO_CONSULTA');
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(f,sf,p1,t1,2,q),'sem_permissao','FINANCEIRO_ATRIBUI');
 perform pg_temp.ta_erro(pg_temp.ta_minhas(a,sa),'sem_permissao','ADMIN_MINHAS');
 -- Responsável inelegível: sem vínculo, Família, Financeiro, Administradora sem vínculo.
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(c,sc,p1,t1,2,r0),'responsavel_invalido','RESPONSAVEL_SEM_VINCULO');
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(c,sc,p1,t1,2,g),'responsavel_invalido','RESPONSAVEL_FAMILIA');
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(c,sc,p1,t1,2,f),'responsavel_invalido','RESPONSAVEL_FINANCEIRO');
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(c,sc,p1,t1,2,a),'responsavel_invalido','RESPONSAVEL_ADMIN_SEM_VINCULO');
 -- Tarefa de outro caso pelo caso que o CM gere, e versão vencida.
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(c,sc,p1,t3,0,q),'entrada_invalida','TAREFA_DE_OUTRO_CASO');
 perform pg_temp.ta_erro(pg_temp.ta_atribuir(c,sc,p1,t1,1,q),'conflito_versao','VERSAO_VENCIDA');
 perform pg_temp.ta_erro(pg_temp.ta_atr(c,sc,'atribuir',jsonb_build_object('paciente_id',p1,'tarefa_id',t1,'id',gen_random_uuid(),
  'versao',-1,'responsavel_usuario_id',q)),'entrada_invalida','VERSAO_NEGATIVA');
 -- Sem atestado válido: recusa antes de qualquer leitura.
 perform pg_temp.ta_claims(c,sc);
 begin
  set local role authenticated;
  if api.tarefa_atribuicao(sc,gen_random_uuid(),'consultar',jsonb_build_object('entrada',jsonb_build_object('paciente_id',p1)))#>>'{erro,codigo}' is distinct from 'sem_permissao' then
   raise exception 'SEM_ATESTADO_ACEITO';
  end if;
  reset role;
 end;
 if (select count(*) from cadastro.tarefa_atribuicao)<>antes then raise exception 'NEGATIVA_GRAVOU_ATRIBUICAO'; end if;
 raise notice 'FASE_B_NEGATIVAS_OK';
end $$;

-- FASE C: revogação e acesso direto ---------------------------------------------------------
do $$
declare a uuid:='a8100000-0000-4000-8000-00000000000a';
 c uuid:='a8100000-0000-4000-8000-00000000000c'; sc uuid:='a8200000-0000-4000-8000-00000000000c';
 p uuid:='a8100000-0000-4000-8000-00000000000b'; sp uuid:='a8200000-0000-4000-8000-00000000000b';
 p1 uuid:='a8400000-0000-4000-8000-000000000001'; t1 uuid:='a8500000-0000-4000-8000-000000000001';
 r jsonb; negou boolean;
begin
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=a,motivo_revogacao_cifrado=pg_temp.ta_env()
  where paciente_id=p1 and usuario_id=p and revogada_em is null;
 r:=pg_temp.ta_ok(pg_temp.ta_consultar(c,sc,p1),'CM_CONSULTA_POS_REVOGACAO');
 if not (r->'atribuicoes') @> jsonb_build_array(jsonb_build_object('tarefa_id',t1,'responsavel_usuario_id',p,'com_acesso',false)) then
  raise exception 'SEM_ACESSO_NAO_MARCADO %',r;
 end if;
 if exists(select 1 from jsonb_array_elements(r->'contas') k where k->>'id'=p::text and (k->>'elegivel')::boolean) then
  raise exception 'REVOGADO_ELEGIVEL %',r;
 end if;
 -- Sem vínculo, a ex-responsável não consulta Minhas tarefas daquele caso (lista vazia).
 r:=pg_temp.ta_ok(pg_temp.ta_minhas(p,sp),'MINHAS_POS_REVOGACAO');
 if r->'tarefas' <> '[]'::jsonb then raise exception 'MINHAS_COM_CASO_REVOGADO %',r; end if;
 -- Nenhum papel de API lê ou grava a tabela diretamente.
 if has_table_privilege('authenticated','cadastro.tarefa_atribuicao','select,insert,update,delete')
  or has_table_privilege('anon','cadastro.tarefa_atribuicao','select,insert,update,delete')
  or has_table_privilege('service_role','cadastro.tarefa_atribuicao','select,insert,update,delete')
  or has_function_privilege('anon','api.tarefa_atribuicao(uuid,uuid,text,jsonb)','execute')
  or has_function_privilege('service_role','api.tarefa_atribuicao(uuid,uuid,text,jsonb)','execute') then
  raise exception 'GRANTS_DIRETOS';
 end if;
 negou:=false;
 begin
  update cadastro.tarefa_atribuicao set responsavel_usuario_id=c where tarefa_id=t1;
 exception when insufficient_privilege then negou:=true;
 end;
 if not negou then raise exception 'ATRIBUICAO_MUTAVEL'; end if;
 raise notice 'FASE_C_REVOGACAO_OK';
end $$;

-- FASE D: leitura das tarefas pela Administradora -------------------------------------------
do $$
declare a uuid:='a8100000-0000-4000-8000-00000000000a'; sa uuid:='a8200000-0000-4000-8000-00000000000a';
 c uuid:='a8100000-0000-4000-8000-00000000000c'; sc uuid:='a8200000-0000-4000-8000-00000000000c';
 g uuid:='a8100000-0000-4000-8000-000000000006'; sg uuid:='a8200000-0000-4000-8000-000000000006';
 f uuid:='a8100000-0000-4000-8000-00000000000f'; sf uuid:='a8200000-0000-4000-8000-00000000000f';
 p1 uuid:='a8400000-0000-4000-8000-000000000001';
 r jsonb;
begin
 r:=pg_temp.ta_tarefas(a,sa,'api.ler_tarefas_cuidado',jsonb_build_object('paciente_id',p1));
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados')<>2 then raise exception 'ADMIN_LE_TAREFAS %',r; end if;
 if not exists(select 1 from auditoria.evento ev where ev.request_id=(r->>'ta_req')::uuid and ev.resultado='permitido' and ev.ator_usuario_id=a) then
  raise exception 'ADMIN_LEITURA_SEM_AUDITORIA';
 end if;
 r:=pg_temp.ta_tarefas(a,sa,'api.gravar_tarefa_cuidado',jsonb_build_object('paciente_id',p1,'tarefa_id',gen_random_uuid(),
  'registro_id',gen_random_uuid(),'versao_esperada',0,'reserva_id',gen_random_uuid(),'geracao_reserva',1,
  'chave_idempotencia','ta-'||gen_random_uuid(),'digest_idempotencia',repeat('c',43),'conteudo',pg_temp.ta_env(),'aad','{}'::jsonb));
 -- D1 (14/12/2026): a Administradora passa pela autorização; a entrada sem AAD válido é recusada
 -- na validação (22023), não mais como `sem_permissao`. Nada é gravado.
 if r->>'excecao' is distinct from '22023' then raise exception 'ADMIN_GRAVACAO_NAO_CHEGOU_A_VALIDACAO %',r; end if;
 r:=pg_temp.ta_tarefas(c,sc,'api.ler_tarefas_cuidado',jsonb_build_object('paciente_id',p1));
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados')<>2 then raise exception 'PROFISSIONAL_LE_TAREFAS %',r; end if;
 r:=pg_temp.ta_tarefas(g,sg,'api.ler_tarefas_cuidado',jsonb_build_object('paciente_id',p1));
 if r->>'ok' = 'true' then raise exception 'FAMILIA_LEU_TAREFAS %',r; end if;
 r:=pg_temp.ta_tarefas(f,sf,'api.ler_tarefas_cuidado',jsonb_build_object('paciente_id',p1));
 if r->>'ok' = 'true' then raise exception 'FINANCEIRO_LEU_TAREFAS %',r; end if;
 -- Nenhuma versão nova e nenhum envelope alterado: o texto antigo do responsável segue onde estava.
 if exists(select 1 from cadastro.tarefa_cuidado_versao v where v.tarefa_id::text like 'a8500000-%'
    and not exists(select 1 from ta_conteudo_antes x where x.id=v.id and x.conteudo_cifrado=v.conteudo_cifrado))
  or (select count(*) from cadastro.tarefa_cuidado_versao v where v.tarefa_id::text like 'a8500000-%')<>(select count(*) from ta_conteudo_antes) then
  raise exception 'CONTEUDO_ANTIGO_ALTERADO';
 end if;
 -- Efeito declarado (D5): a prova de autorização da leitura também admite a Administradora.
 r:=pg_temp.ta_tarefas(a,sa,'api.ler_tarefas_cuidado',jsonb_build_object('paciente_id',p1,'autorizacao_somente',true));
 if r->>'ok' is distinct from 'true' or r->'dados' <> '[]'::jsonb then raise exception 'ADMIN_AUTORIZACAO_SOMENTE %',r; end if;
 -- Defesa em profundidade: mesmo fora do corpo, o RLS recusa a Família gravando conteúdo
 -- (a restrição de perfil admite só profissional e Administradora desde 14/12/2026).
 perform pg_temp.ta_claims(g,sg);
 begin
  set local role ffcmapp_tarefa_owner;
  insert into cadastro.tarefa_cuidado(id,paciente_id) values(gen_random_uuid(),p1);
  reset role;
  raise exception 'FAMILIA_INSERIU_TAREFA_PELO_RLS';
 exception when insufficient_privilege then reset role;
 end;
 raise notice 'FASE_D_ADMIN_LEITURA_OK';
end $$;

-- FASE E: prioridade do repasse antes do limite de Minhas tarefas -------------------------
do $$
declare
 a uuid:='a8100000-0000-4000-8000-00000000000a';
 c uuid:='a8100000-0000-4000-8000-00000000000c';
 sc uuid:='a8200000-0000-4000-8000-00000000000c';
 d uuid:='a8100000-0000-4000-8000-00000000000d';
 sd uuid:='a8200000-0000-4000-8000-00000000000d';
 p1 uuid:='a8400000-0000-4000-8000-000000000001';
 p2 uuid:='a8400000-0000-4000-8000-000000000002';
 evento uuid:=gen_random_uuid();
 r jsonb;
begin
 -- A mesma profissional pode criar uma tarefa comum, mas não pode usar o
 -- identificador que o #300 e a Visão reconhecem como evidência de repasse.
 perform pg_temp.ta_claims(c,sc);
 set local role ffcmapp_tarefa_owner;
 insert into cadastro.tarefa_cuidado(id,paciente_id) values(gen_random_uuid(),p1);
 begin
  insert into cadastro.tarefa_cuidado(id,paciente_id) values(p1,p1);
  raise exception 'TAREFA_COMUM_USOU_IDENTIFICADOR_RESERVADO';
 exception when insufficient_privilege then null;
 end;
 reset role;
 insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  values(evento,a,'fixture.limite_repasse','paciente',p1,'permitido',gen_random_uuid());
 with tarefas as (
  insert into cadastro.tarefa_cuidado(id,paciente_id)
   select gen_random_uuid(),p1 from generate_series(1,501)
   union all select p2,p2
   returning id,paciente_id
 )
 insert into cadastro.tarefa_atribuicao(id,tarefa_id,paciente_id,versao,responsavel_usuario_id,ator_usuario_id,auditoria_id)
  select gen_random_uuid(),t.id,t.paciente_id,1,d,a,evento from tarefas t;

 r:=pg_temp.ta_ok(pg_temp.ta_minhas(d,sd),'MINHAS_PRIORIZA_REPASSE');
 if jsonb_array_length(r->'tarefas') <> 500
  or not (r->'tarefas') @> jsonb_build_array(jsonb_build_object('paciente_id',p2,'tarefa_id',p2)) then
  raise exception 'LIMITE_OCULTOU_REPASSE_DE_CADASTRO';
 end if;
 raise notice 'FASE_E_LIMITE_REPASSE_OK';
end $$;

rollback;
