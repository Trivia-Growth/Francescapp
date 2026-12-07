\set ON_ERROR_STOP on
-- 20261214700000_exportacao_cm_responsavel sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de
-- todas as migrations novas (scripts/local/base-producao.sh ou
-- scripts/testar-exportacao-cm-responsavel-producao-local.sh). Tudo numa transação desfeita no
-- fim: as outras provas *_producao não veem estas fixtures.
--
-- Decisão do dono de 06/12/2026: exportar o caso é só do CM responsável vigente (titular ou
-- substituto vigente, com vínculo) e da Administradora.
-- Fase A: positivas — Administradora, CM titular e CM substituto vigente listam e registram.
-- Fase A também confirma a entrega de uma exportação registrada (CM titular).
-- Fase B: negativas — profissional com vínculo (antes exportava), CM titular sem vínculo
-- vigente, CM de OUTRO caso, substituto com a substituição encerrada, Família e Financeiro; cada
-- recusa é `sem_permissao`, sem dado, com o evento `negado` na auditoria.
-- Dados fictícios; Vault com chave fictícia; Auth com stand-ins.
\c - supabase_admin
begin;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.ex','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.ex') on conflict do nothing;
-- O autenticador legado lê o HMAC de e-mail antes de decidir: sem ele a recusa do Financeiro
-- seria 55000 (configuração), não a negativa de autorização que esta prova exige.
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');

create function pg_temp.ex_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"ex","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function pg_temp.ex_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function pg_temp.ex_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','ex','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
create function pg_temp.ex_ator(id uuid,sid uuid,perfil text) returns void language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,pg_temp.ex_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.ex_env(),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
end $$;
create function pg_temp.ex_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;
-- Chamada atestada como `authenticated`, pela mesma RPC que a rota usa.
create function pg_temp.ex_rpc(ator uuid,sid uuid,acao text,e jsonb) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform pg_temp.ex_claims(ator,sid);
 t:=pg_temp.ex_assinar(jsonb_build_object('request_id',req)||e,acao);
 begin
  set local role authenticated;
  select api.exportacao_operacao_privada(t) into r;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('ex_req',req);
end $$;
create function pg_temp.ex_listar(ator uuid,sid uuid,paciente uuid) returns jsonb language sql as $$
 select pg_temp.ex_rpc(ator,sid,'api.listar_exportacoes',jsonb_build_object('paciente_id',paciente)) $$;
create function pg_temp.ex_registrar(ator uuid,sid uuid,paciente uuid) returns jsonb language sql as $$
 select pg_temp.ex_rpc(ator,sid,'api.registrar_exportacao',jsonb_build_object('paciente_id',paciente,
  'registro_id',gen_random_uuid(),'chave_idempotencia','ex-'||gen_random_uuid(),'digest_idempotencia',repeat('c',43),
  'finalidade','acompanhamento','destinatario_cifrado',pg_temp.ex_env(),'proposito_cifrado',pg_temp.ex_env())) $$;
create function pg_temp.ex_confirmar(ator uuid,sid uuid,paciente uuid,exportacao uuid) returns jsonb language sql as $$
 select pg_temp.ex_rpc(ator,sid,'api.confirmar_entrega_exportacao',jsonb_build_object('paciente_id',paciente,
  'registro_id',gen_random_uuid(),'chave_idempotencia','ex-'||gen_random_uuid(),'digest_idempotencia',repeat('c',43),
  'exportacao_id',exportacao,'ato','entregue')) $$;
create function pg_temp.ex_ok(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if;
end $$;
-- Negado de verdade: `sem_permissao` sem dado e com o evento `negado` auditado para o pedido.
create function pg_temp.ex_negado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r ? 'dados' or r->>'ok' = 'true' or r#>>'{erro,codigo}' is distinct from 'sem_permissao' then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
 if not exists(select 1 from auditoria.evento ev where ev.request_id=(r->>'ex_req')::uuid and ev.resultado='negado'
   and ev.tipo_objeto='paciente') then
  raise exception '%_NEGATIVA_SEM_AUDITORIA %',rotulo,r;
 end if;
end $$;

-- Atores: Administradora A; CM titular C de P1 (vinculado); substituto vigente S de P1
-- (vinculado); profissional P vinculado a P1 sem ser CM; CM D titular de P2, vinculado só a P2
-- e também vinculado a P1 sem ser CM dele; CM T titular de P3 SEM vínculo vigente (revogado);
-- substituto E de P3 com a substituição encerrada (vinculado); Família G vinculada a P1;
-- Financeiro F.
select pg_temp.ex_ator('71000000-0000-4000-8000-00000000000a','72000000-0000-4000-8000-00000000000a','administrador');
select pg_temp.ex_ator('71000000-0000-4000-8000-00000000000c','72000000-0000-4000-8000-00000000000c','profissional');
select pg_temp.ex_ator('71000000-0000-4000-8000-000000000005','72000000-0000-4000-8000-000000000005','profissional');
select pg_temp.ex_ator('71000000-0000-4000-8000-00000000000b','72000000-0000-4000-8000-00000000000b','profissional');
select pg_temp.ex_ator('71000000-0000-4000-8000-00000000000d','72000000-0000-4000-8000-00000000000d','profissional');
select pg_temp.ex_ator('71000000-0000-4000-8000-000000000007','72000000-0000-4000-8000-000000000007','profissional');
select pg_temp.ex_ator('71000000-0000-4000-8000-00000000000e','72000000-0000-4000-8000-00000000000e','profissional');
select pg_temp.ex_ator('71000000-0000-4000-8000-00000000000f','72000000-0000-4000-8000-00000000000f','financeiro');
select pg_temp.ex_familia('71000000-0000-4000-8000-000000000006','72000000-0000-4000-8000-000000000006');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('7b000000-0000-4000-8000-000000000001','lote-excm','71000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('7b000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('74000000-0000-4000-8000-000000000001',pg_temp.ex_env(),'71000000-0000-4000-8000-00000000000a'),
 ('74000000-0000-4000-8000-000000000002',pg_temp.ex_env(),'71000000-0000-4000-8000-00000000000a'),
 ('74000000-0000-4000-8000-000000000003',pg_temp.ex_env(),'71000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(),v.p::uuid,v.u::uuid,'71000000-0000-4000-8000-00000000000a',pg_temp.ex_env()
 from (values
  ('74000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-00000000000c'),
  ('74000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000005'),
  ('74000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-00000000000b'),
  ('74000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-00000000000d'),
  ('74000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000006'),
  ('74000000-0000-4000-8000-000000000002','71000000-0000-4000-8000-00000000000d'),
  ('74000000-0000-4000-8000-000000000003','71000000-0000-4000-8000-000000000007'),
  ('74000000-0000-4000-8000-000000000003','71000000-0000-4000-8000-00000000000e')) v(p,u);
-- T perde o vínculo com P3 e continua titular: responsabilidade sem vínculo não exporta.
update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id='71000000-0000-4000-8000-00000000000a',
  motivo_revogacao_cifrado=pg_temp.ex_env()
 where paciente_id='74000000-0000-4000-8000-000000000003' and usuario_id='71000000-0000-4000-8000-000000000007';
with titulares(p,r) as (values
  ('74000000-0000-4000-8000-000000000001'::uuid,'71000000-0000-4000-8000-00000000000c'::uuid),
  ('74000000-0000-4000-8000-000000000002'::uuid,'71000000-0000-4000-8000-00000000000d'::uuid),
  ('74000000-0000-4000-8000-000000000003'::uuid,'71000000-0000-4000-8000-000000000007'::uuid)),
 evento as (insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  select gen_random_uuid(),'71000000-0000-4000-8000-00000000000a','fixture','acompanhamento_caso',p,'permitido',gen_random_uuid() from titulares
  returning id,objeto_id)
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 select gen_random_uuid(),t.p,1,'ativo',t.r,ev.id,'71000000-0000-4000-8000-00000000000a'
 from titulares t join evento ev on ev.objeto_id=t.p;
with evento as (insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values(gen_random_uuid(),'71000000-0000-4000-8000-00000000000a','fixture','substituicao_case_manager','74000000-0000-4000-8000-000000000001','permitido',gen_random_uuid()),
       (gen_random_uuid(),'71000000-0000-4000-8000-00000000000a','fixture','substituicao_case_manager','74000000-0000-4000-8000-000000000003','permitido',gen_random_uuid())
 returning id,objeto_id)
insert into cadastro.substituicao_case_manager(id,paciente_id,versao,responsavel_usuario_id,substituto_usuario_id,inicio,fim,
  motivo_cifrado,auditoria_id,registrada_por_usuario_id)
 select gen_random_uuid(),ev.objeto_id,1,
  case when ev.objeto_id='74000000-0000-4000-8000-000000000001' then '71000000-0000-4000-8000-00000000000c'::uuid else '71000000-0000-4000-8000-000000000007'::uuid end,
  case when ev.objeto_id='74000000-0000-4000-8000-000000000001' then '71000000-0000-4000-8000-000000000005'::uuid else '71000000-0000-4000-8000-00000000000e'::uuid end,
  -- A substituição de P3 já terminou: E não é mais CM vigente.
  case when ev.objeto_id='74000000-0000-4000-8000-000000000001' then clock_timestamp()-interval '1 day' else clock_timestamp()-interval '10 days' end,
  case when ev.objeto_id='74000000-0000-4000-8000-000000000001' then clock_timestamp()+interval '7 days' else clock_timestamp()-interval '3 days' end,
  pg_temp.ex_env(),ev.id,'71000000-0000-4000-8000-00000000000a'
 from evento ev;

-- FASE A: positivas -------------------------------------------------------------------------
do $$
declare p1 uuid:='74000000-0000-4000-8000-000000000001'; p2 uuid:='74000000-0000-4000-8000-000000000002';
begin
 perform pg_temp.ex_ok(pg_temp.ex_listar('71000000-0000-4000-8000-00000000000a','72000000-0000-4000-8000-00000000000a',p1),'ADMIN_LISTA');
 perform pg_temp.ex_ok(pg_temp.ex_registrar('71000000-0000-4000-8000-00000000000a','72000000-0000-4000-8000-00000000000a',p1),'ADMIN_REGISTRA');
 perform pg_temp.ex_ok(pg_temp.ex_listar('71000000-0000-4000-8000-00000000000c','72000000-0000-4000-8000-00000000000c',p1),'CM_TITULAR_LISTA');
 perform pg_temp.ex_ok(pg_temp.ex_registrar('71000000-0000-4000-8000-00000000000c','72000000-0000-4000-8000-00000000000c',p1),'CM_TITULAR_REGISTRA');
 perform pg_temp.ex_ok(pg_temp.ex_listar('71000000-0000-4000-8000-000000000005','72000000-0000-4000-8000-000000000005',p1),'CM_SUBSTITUTO_LISTA');
 perform pg_temp.ex_ok(pg_temp.ex_registrar('71000000-0000-4000-8000-000000000005','72000000-0000-4000-8000-000000000005',p1),'CM_SUBSTITUTO_REGISTRA');
 perform pg_temp.ex_ok(pg_temp.ex_listar('71000000-0000-4000-8000-00000000000d','72000000-0000-4000-8000-00000000000d',p2),'CM_OUTRO_CASO_NO_PROPRIO');
 perform pg_temp.ex_ok(pg_temp.ex_confirmar('71000000-0000-4000-8000-00000000000c','72000000-0000-4000-8000-00000000000c',p1,
  (select x.id from cadastro.exportacao_caso x where x.paciente_id=p1 order by x.criado_em limit 1)),'CM_TITULAR_CONFIRMA');
 raise notice 'FASE_A_POSITIVAS_OK';
end $$;

-- FASE B: negativas -------------------------------------------------------------------------
do $$
declare p1 uuid:='74000000-0000-4000-8000-000000000001'; p3 uuid:='74000000-0000-4000-8000-000000000003';
 antes bigint;
 exportacao uuid:=(select x.id from cadastro.exportacao_caso x where x.paciente_id='74000000-0000-4000-8000-000000000001' order by x.criado_em limit 1);
 entregas bigint;
begin
 select count(*) into antes from cadastro.exportacao_caso where paciente_id=p1;
 select count(*) into entregas from cadastro.exportacao_entrega;
 -- Confirmar entrega também é exportar: o profissional não CM é recusado.
 perform pg_temp.ex_negado(pg_temp.ex_confirmar('71000000-0000-4000-8000-00000000000b','72000000-0000-4000-8000-00000000000b',p1,exportacao),'PROFISSIONAL_VINCULADO_CONFIRMA');
 if (select count(*) from cadastro.exportacao_entrega)<>entregas then raise exception 'NEGATIVA_GRAVOU_ENTREGA'; end if;
 -- Profissional com vínculo vigente que não é CM: exportava até 06/12/2026.
 perform pg_temp.ex_negado(pg_temp.ex_listar('71000000-0000-4000-8000-00000000000b','72000000-0000-4000-8000-00000000000b',p1),'PROFISSIONAL_VINCULADO_LISTA');
 perform pg_temp.ex_negado(pg_temp.ex_registrar('71000000-0000-4000-8000-00000000000b','72000000-0000-4000-8000-00000000000b',p1),'PROFISSIONAL_VINCULADO_REGISTRA');
 -- CM de outro caso, vinculado a P1: a responsabilidade é por caso.
 perform pg_temp.ex_negado(pg_temp.ex_registrar('71000000-0000-4000-8000-00000000000d','72000000-0000-4000-8000-00000000000d',p1),'CM_OUTRO_CASO');
 -- Titular sem vínculo vigente e substituto com a substituição encerrada.
 perform pg_temp.ex_negado(pg_temp.ex_listar('71000000-0000-4000-8000-000000000007','72000000-0000-4000-8000-000000000007',p3),'CM_TITULAR_SEM_VINCULO');
 perform pg_temp.ex_negado(pg_temp.ex_registrar('71000000-0000-4000-8000-00000000000e','72000000-0000-4000-8000-00000000000e',p3),'SUBSTITUTO_ENCERRADO');
 -- Família vinculada e Financeiro.
 perform pg_temp.ex_negado(pg_temp.ex_listar('71000000-0000-4000-8000-000000000006','72000000-0000-4000-8000-000000000006',p1),'FAMILIA');
 perform pg_temp.ex_negado(pg_temp.ex_registrar('71000000-0000-4000-8000-00000000000f','72000000-0000-4000-8000-00000000000f',p1),'FINANCEIRO');
 if (select count(*) from cadastro.exportacao_caso where paciente_id=p1)<>antes then
  raise exception 'NEGATIVA_GRAVOU_EXPORTACAO';
 end if;
 raise notice 'FASE_B_NEGATIVAS_OK';
end $$;

rollback;
