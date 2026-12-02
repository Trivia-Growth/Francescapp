\set ON_ERROR_STOP on
-- 20261202160000_financeiro_e_aprovacao_exigem_vinculo sobre o ESQUEMA DE PRODUÇÃO restaurado.
-- Executar com:
--   scripts/local/com-trava.sh banco scripts/local/guarda-local.sh sh scripts/testar-financeiro-aprovacao-vinculo-producao-local.sh
-- Fase A (contraprova): no esquema vivo, o profissional habilitado no financeiro consulta,
-- registra e retifica despesa e lê o comprovante de paciente sem vínculo (exceção D1), e o
-- aprovador indicado aprova objetivo de paciente sem vínculo. Fase B: a migration como
-- `postgres` (NOSUPERUSER), duas vezes, positivos (vínculo vigente, administrador sem vínculo)
-- e negativos auditados (sem vínculo, revogado, ex-administrador, administrador inativo,
-- família vinculada e de outro caso). Fase C: consulta de impacto e reversão no banco
-- descartável. Dados fictícios; Vault real com chave fictícia; Auth com stand-ins.

\i /repo/supabase/referencia/producao/privilegios-externos.sql
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado) values('example.test',true);
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.teste','fixture') is not null;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.teste');

create function public.fa_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"teste","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function public.fa_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function public.fa_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','teste','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Colaborador Google com concessão de equipe (habilitada no financeiro) e sessão vigentes.
create function public.fa_ator(id uuid,sid uuid,perfil text) returns void language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em,habilitado_financeiro)
  values(c,public.fa_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,public.fa_env(),clock_timestamp(),perfil='profissional');
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
end $$;
create function public.fa_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;
-- Despesa: consultar (paciente), registrar (paciente) ou retificar (despesa), como `authenticated`.
create function public.fa_despesa(ator uuid,sid uuid,acao text,paciente uuid,despesa uuid default null) returns jsonb language plpgsql as $$
declare e jsonb; t jsonb; r jsonb; req uuid:=gen_random_uuid(); nova uuid:=gen_random_uuid();
begin
 perform public.fa_claims(ator,sid);
 e:=jsonb_build_object('request_id',req);
 if acao='consultar' then
  e:=e||jsonb_build_object('paciente_id',paciente);
 elsif acao='registrar' then
  e:=e||jsonb_build_object('despesa_id',nova,'paciente_id',paciente,'descricao_cifrada',public.fa_env(),'valor_centavos',1500,
   'data','2026-12-01','responsavel_usuario_id',ator,'autorizacao_cifrada',public.fa_env(),
   'comprovante',jsonb_build_object('objeto_nome','fa-'||nova,'mime_type','application/pdf','tamanho_bytes',10,'digest',repeat('d',43)),
   'chave_idempotencia','fa-'||req,'digest_idempotencia',repeat('c',43),'auditoria_id',gen_random_uuid());
 else
  e:=e||jsonb_build_object('despesa_id',despesa,'retificacao_id',nova,'descricao_cifrada',public.fa_env(),'valor_centavos',1700,
   'data','2026-12-01','responsavel_usuario_id',ator,'autorizacao_cifrada',public.fa_env(),'motivo_retificacao_cifrado',public.fa_env(),
   'chave_idempotencia','fa-'||req,'digest_idempotencia',repeat('c',43),'auditoria_id',gen_random_uuid());
 end if;
 t:=public.fa_assinar(e,'api.'||acao||case when acao='consultar' then '_despesas' else '_despesa' end);
 set local role authenticated;
 r:=api.financeiro_despesa_privado(t);
 reset role;
 return r||jsonb_build_object('fa_req',req);
end $$;
create function public.fa_aprovar(ator uuid,sid uuid,registro uuid) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform public.fa_claims(ator,sid);
 t:=public.fa_assinar(jsonb_build_object('request_id',req,'registro_id',registro),'api.aprovar_objetivo_plano');
 set local role authenticated;
 r:=api.aprovar_objetivo_plano_privado(t);
 reset role;
 return r||jsonb_build_object('fa_req',req);
end $$;
-- Leitura do comprovante pela função que as policies do Storage chamam. Ela é SECURITY DEFINER
-- (dono ffcmapp_financeiro_owner, row_security on), então a RLS avaliada é a do dono com as
-- claims do ator; as policies de storage.objects e o USAGE do Storage em `operacao` não estão
-- no dump de esquema, por isso a chamada é direta.
create function public.fa_comprovante(ator uuid,sid uuid,nome text) returns boolean language plpgsql as $$
begin
 perform public.fa_claims(ator,sid);
 return operacao.objeto_comprovante_autorizado('financeiro-comprovantes',nome,false);
end $$;
create function public.fa_negado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r#>>'{erro,codigo}' is distinct from 'sem_permissao' or r ? 'dados'
  or not exists(select 1 from auditoria.evento where request_id=(r->>'fa_req')::uuid and resultado='negado') then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
end $$;
create function public.fa_ok(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if;
end $$;
revoke all on function public.fa_env(),public.fa_claims(uuid,uuid),public.fa_assinar(jsonb,text),public.fa_ator(uuid,uuid,text),
 public.fa_familia(uuid,uuid),public.fa_despesa(uuid,uuid,text,uuid,uuid),public.fa_aprovar(uuid,uuid,uuid),
 public.fa_comprovante(uuid,uuid,text),public.fa_negado(jsonb,text),public.fa_ok(jsonb,text)
 from public,anon,authenticated,service_role;

-- Atores: administrador A (sem vínculo individual), profissional P (habilitado no financeiro,
-- aprovador indicado, vínculo só em P1), profissional Q (idem, sem vínculo; só na contraprova),
-- família F (vínculo em P1) e família G (sem vínculo). Pacientes P1, P2 e P3 (P3 intocado).
select public.fa_ator('11000000-0000-4000-8000-00000000000a','22000000-0000-4000-8000-00000000000a','administrador');
select public.fa_ator('11000000-0000-4000-8000-00000000000b','22000000-0000-4000-8000-00000000000b','profissional');
select public.fa_ator('11000000-0000-4000-8000-00000000000c','22000000-0000-4000-8000-00000000000c','profissional');
select public.fa_familia('11000000-0000-4000-8000-00000000000f','22000000-0000-4000-8000-00000000000f');
select public.fa_familia('11000000-0000-4000-8000-000000000010','22000000-0000-4000-8000-000000000010');
insert into identidade.aprovador_plano_cuidado(usuario_id,criado_por_usuario_id) values
 ('11000000-0000-4000-8000-00000000000b','11000000-0000-4000-8000-00000000000a'),
 ('11000000-0000-4000-8000-00000000000c','11000000-0000-4000-8000-00000000000a');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('45000000-0000-4000-8000-000000000001','lote-fixture','11000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('45000000-0000-4000-8000-000000000001');
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('44000000-0000-4000-8000-000000000001',public.fa_env(),'11000000-0000-4000-8000-00000000000a'),
 ('44000000-0000-4000-8000-000000000002',public.fa_env(),'11000000-0000-4000-8000-00000000000a'),
 ('44000000-0000-4000-8000-000000000003',public.fa_env(),'11000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 (gen_random_uuid(),'44000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-00000000000b','11000000-0000-4000-8000-00000000000a',public.fa_env()),
 (gen_random_uuid(),'44000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-00000000000f','11000000-0000-4000-8000-00000000000a',public.fa_env());
-- Objetivos do plano: O1 em P1, O2 e O2b em P2 (O2b só para a aprovação do administrador).
insert into cadastro.objetivo_cuidado(id,paciente_id) values
 ('46000000-0000-4000-8000-000000000001','44000000-0000-4000-8000-000000000001'),
 ('46000000-0000-4000-8000-000000000002','44000000-0000-4000-8000-000000000002');
insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id) values
 ('47000000-0000-4000-8000-000000000001','46000000-0000-4000-8000-000000000001',1,null,public.fa_env(),'11000000-0000-4000-8000-00000000000a'),
 ('47000000-0000-4000-8000-000000000002','46000000-0000-4000-8000-000000000002',1,null,public.fa_env(),'11000000-0000-4000-8000-00000000000a'),
 ('47000000-0000-4000-8000-000000000003','46000000-0000-4000-8000-000000000002',2,1,public.fa_env(),'11000000-0000-4000-8000-00000000000a');
-- Despesa D2 em P2, gravada pelo administrador (fixture direta).
insert into financeiro.despesa_lancamento(id,despesa_id,versao,paciente_id,descricao_cifrada,valor_centavos,data,responsavel_usuario_id,
 autorizacao_cifrada,comprovante_objeto_nome,comprovante_mime,comprovante_tamanho_bytes,comprovante_digest,autor_usuario_id)
 values('48000000-0000-4000-8000-000000000002','48000000-0000-4000-8000-000000000002',1,'44000000-0000-4000-8000-000000000002',public.fa_env(),900,
 '2026-12-01','11000000-0000-4000-8000-00000000000a',public.fa_env(),'fa-d2','application/pdf',10,repeat('d',43),'11000000-0000-4000-8000-00000000000a');

-- FASE A — contraprova: o esquema vivo admite o profissional sem vínculo (D1 e aprovador global).
do $$
declare pro uuid:='11000000-0000-4000-8000-00000000000b'; spro uuid:='22000000-0000-4000-8000-00000000000b';
 q uuid:='11000000-0000-4000-8000-00000000000c'; sq uuid:='22000000-0000-4000-8000-00000000000c';
 fam uuid:='11000000-0000-4000-8000-00000000000f'; sfam uuid:='22000000-0000-4000-8000-00000000000f';
 p1 uuid:='44000000-0000-4000-8000-000000000001'; p2 uuid:='44000000-0000-4000-8000-000000000002'; r jsonb;
begin
 r:=public.fa_despesa(pro,spro,'consultar',p2);
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados')<>1 then raise exception 'A_DEFEITO_CONSULTA %',r; end if;
 perform public.fa_ok(public.fa_despesa(q,sq,'registrar',p2),'A_DEFEITO_REGISTRO');
 perform public.fa_ok(public.fa_despesa(q,sq,'retificar',null,'48000000-0000-4000-8000-000000000002'),'A_DEFEITO_RETIFICACAO');
 if public.fa_comprovante(pro,spro,'fa-d2') is not true then raise exception 'A_DEFEITO_COMPROVANTE'; end if;
 perform public.fa_ok(public.fa_aprovar(q,sq,'47000000-0000-4000-8000-000000000002'),'A_DEFEITO_APROVACAO');
 -- Família vinculada, como hoje: sem audiência financeira nem papel de aprovador.
 perform public.fa_negado(public.fa_despesa(fam,sfam,'consultar',p1),'A_FAMILIA_CONSULTA');
 perform public.fa_negado(public.fa_aprovar(fam,sfam,'47000000-0000-4000-8000-000000000001'),'A_FAMILIA_APROVACAO');
 raise notice 'FASE_A_CONTRAPROVA_DEFEITO_OK';
end $$;

-- FASE B — a migration como postgres (NOSUPERUSER), duas vezes.
\c - postgres
do $$ begin if (select rolsuper from pg_roles where rolname=current_user) then raise exception 'MIGRADOR_SUPERUSUARIO'; end if; end $$;
\i /repo/supabase/migrations/20261202160000_financeiro_e_aprovacao_exigem_vinculo.sql
\i /repo/supabase/migrations/20261202160000_financeiro_e_aprovacao_exigem_vinculo.sql
\c - supabase_admin
do $$
declare adm uuid:='11000000-0000-4000-8000-00000000000a'; sadm uuid:='22000000-0000-4000-8000-00000000000a';
 pro uuid:='11000000-0000-4000-8000-00000000000b'; spro uuid:='22000000-0000-4000-8000-00000000000b';
 fam uuid:='11000000-0000-4000-8000-00000000000f'; sfam uuid:='22000000-0000-4000-8000-00000000000f';
 sem uuid:='11000000-0000-4000-8000-000000000010'; ssem uuid:='22000000-0000-4000-8000-000000000010';
 p1 uuid:='44000000-0000-4000-8000-000000000001'; p2 uuid:='44000000-0000-4000-8000-000000000002';
 p3 uuid:='44000000-0000-4000-8000-000000000003';
 o1 uuid:='47000000-0000-4000-8000-000000000001'; o2 uuid:='47000000-0000-4000-8000-000000000002'; o2b uuid:='47000000-0000-4000-8000-000000000003';
 d2 uuid:='48000000-0000-4000-8000-000000000002';
 r jsonb; d1 uuid; nome1 text; versoes bigint; papel text;
begin
 -- B1 vínculo vigente: P registra, consulta e retifica despesa de P1, lê o comprovante e aprova O1.
 r:=public.fa_despesa(pro,spro,'registrar',p1); perform public.fa_ok(r,'B1_REGISTRO');
 d1:=(r#>>'{dados,despesa_id}')::uuid; nome1:=r#>>'{dados,comprovante_objeto_nome}';
 r:=public.fa_despesa(pro,spro,'consultar',p1);
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados')<>1 then raise exception 'B1_CONSULTA_POSITIVA %',r; end if;
 perform public.fa_ok(public.fa_despesa(pro,spro,'retificar',null,d1),'B1_RETIFICACAO');
 if public.fa_comprovante(pro,spro,nome1) is not true then raise exception 'B1_COMPROVANTE_POSITIVA'; end if;
 perform public.fa_ok(public.fa_aprovar(pro,spro,o1),'B1_APROVACAO');
 -- B2 sem vínculo: consulta, registro, retificação e aprovação recusados e auditados; o
 -- comprovante não é entregue; nada gravado.
 select count(*) into versoes from financeiro.despesa_lancamento where despesa_id=d2;
 perform public.fa_negado(public.fa_despesa(pro,spro,'consultar',p2),'B2_CONSULTA');
 perform public.fa_negado(public.fa_despesa(pro,spro,'registrar',p3),'B2_REGISTRO');
 perform public.fa_negado(public.fa_despesa(pro,spro,'retificar',null,d2),'B2_RETIFICACAO');
 if public.fa_comprovante(pro,spro,'fa-d2') is not false then raise exception 'B2_COMPROVANTE_NEGATIVA'; end if;
 perform public.fa_negado(public.fa_aprovar(pro,spro,o2),'B2_APROVACAO');
 -- Registro inexistente responde igual ao de caso sem vínculo.
 perform public.fa_negado(public.fa_aprovar(pro,spro,gen_random_uuid()),'B2_APROVACAO_INEXISTENTE');
 if exists(select 1 from financeiro.despesa_lancamento where paciente_id=p3)
  or (select count(*) from financeiro.despesa_lancamento where despesa_id=d2)<>versoes
  or exists(select 1 from cadastro.objetivo_cuidado_aprovacao where registro_id=o2 and aprovador_usuario_id=pro) then
  raise exception 'B2_GRAVOU';
 end if;
 -- B3 administrador sem vínculo individual: consulta e registra em P2 e aprova O2b.
 r:=public.fa_despesa(adm,sadm,'consultar',p2);
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados')<1 then raise exception 'B3_ADMINISTRADOR_CONSULTA %',r; end if;
 perform public.fa_ok(public.fa_despesa(adm,sadm,'registrar',p2),'B3_ADMINISTRADOR_REGISTRO');
 if public.fa_comprovante(adm,sadm,'fa-d2') is not true then raise exception 'B3_ADMINISTRADOR_COMPROVANTE'; end if;
 perform public.fa_ok(public.fa_aprovar(adm,sadm,o2b),'B3_ADMINISTRADOR_APROVACAO');
 -- B4 revogação tem efeito na próxima chamada; restaurar devolve o acesso.
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=adm,motivo_revogacao_cifrado=motivo_concessao_cifrado where usuario_id=pro;
 perform public.fa_negado(public.fa_despesa(pro,spro,'consultar',p1),'B4_REVOGADO_CONSULTA');
 perform public.fa_negado(public.fa_aprovar(pro,spro,o1),'B4_REVOGADO_APROVACAO');
 if public.fa_comprovante(pro,spro,nome1) is not false then raise exception 'B4_REVOGADO_COMPROVANTE'; end if;
 update cadastro.acesso_paciente set revogada_em=null,revogado_por_usuario_id=null,motivo_revogacao_cifrado=null where usuario_id=pro;
 perform public.fa_ok(public.fa_despesa(pro,spro,'consultar',p1),'B4_RESTAURADO');
 -- B5 administrador rebaixado a profissional (sem vínculo, habilitado) deixa de alcançar P2.
 update public.usuario set perfil='profissional' where id=adm;
 update identidade.concessao_equipe set perfil='profissional',habilitado_financeiro=true where usuario_id=adm;
 insert into identidade.aprovador_plano_cuidado(usuario_id,criado_por_usuario_id) values(adm,adm);
 perform public.fa_negado(public.fa_despesa(adm,sadm,'consultar',p2),'B5_EX_ADMINISTRADOR_CONSULTA');
 perform public.fa_negado(public.fa_aprovar(adm,sadm,o2),'B5_EX_ADMINISTRADOR_APROVACAO');
 delete from identidade.aprovador_plano_cuidado where usuario_id=adm;
 update public.usuario set perfil='administrador' where id=adm;
 update identidade.concessao_equipe set perfil='administrador',habilitado_financeiro=false where usuario_id=adm;
 -- B6 família vinculada como hoje (recusada nas duas trilhas); família de outro caso e sem vínculo recusadas.
 perform public.fa_negado(public.fa_despesa(fam,sfam,'consultar',p1),'B6_FAMILIA_VINCULADA_CONSULTA');
 perform public.fa_negado(public.fa_aprovar(fam,sfam,o1),'B6_FAMILIA_VINCULADA_APROVACAO');
 perform public.fa_negado(public.fa_despesa(fam,sfam,'consultar',p2),'B6_FAMILIA_OUTRO_CASO_CONSULTA');
 perform public.fa_negado(public.fa_aprovar(fam,sfam,o2),'B6_FAMILIA_OUTRO_CASO_APROVACAO');
 perform public.fa_negado(public.fa_despesa(sem,ssem,'consultar',p1),'B6_FAMILIA_SEM_VINCULO');
 if public.fa_comprovante(fam,sfam,nome1) is not false then raise exception 'B6_FAMILIA_COMPROVANTE'; end if;
 -- B7 administrador inativo é recusado.
 update public.usuario set ativo=false where id=adm;
 perform public.fa_negado(public.fa_despesa(adm,sadm,'consultar',p2),'B7_ADMINISTRADOR_INATIVO_CONSULTA');
 perform public.fa_negado(public.fa_aprovar(adm,sadm,o2),'B7_ADMINISTRADOR_INATIVO_APROVACAO');
 update public.usuario set ativo=true where id=adm;
 -- B8 nenhum acesso direto novo; a policy é RESTRICTIVE.
 foreach papel in array array['anon','authenticated','service_role'] loop
  if has_table_privilege(papel,'financeiro.despesa_lancamento','SELECT') or has_table_privilege(papel,'cadastro.acesso_paciente','SELECT')
   or has_table_privilege(papel,'cadastro.objetivo_cuidado','SELECT') then raise exception 'B8_ACESSO_DIRETO %',papel; end if;
 end loop;
 if not exists(select 1 from pg_policies where schemaname='financeiro' and tablename='despesa_lancamento'
   and policyname='financeiro_owner_despesa_vinculo' and permissive='RESTRICTIVE') then raise exception 'B8_POLICY_RESTRITIVA'; end if;
 raise notice 'FASE_B_VINCULO_OK';
end $$;

-- FASE C — artefatos de operação do PR, no banco descartável (em produção não rodam sem o dono).
-- C1 a consulta de impacto acha as escritas sem vínculo da contraprova (Q: despesa, retificação
-- e aprovação) e não acusa as de P com vínculo (B1).
\o /tmp/fa_impacto.txt
\i /repo/supabase/drafts/impacto_vinculo_financeiro_aprovacao.sql
\o
\set fa_q `grep -c '11000000-0000-4000-8000-00000000000c' /tmp/fa_impacto.txt`
\set fa_p `grep -c '11000000-0000-4000-8000-00000000000b' /tmp/fa_impacto.txt || true`
select (:fa_q = 3 and :fa_p = 0) as fa_impacto_ok \gset
\if :fa_impacto_ok
do $$ begin raise notice 'FASE_C1_IMPACTO_OK'; end $$;
\else
\echo :fa_q :fa_p
do $$ begin raise exception 'C1_IMPACTO_INESPERADO'; end $$;
\endif
-- C2 a reversão, como postgres e duas vezes, devolve o estado anterior: o defeito reaparece.
\c - postgres
\i /repo/supabase/drafts/rollback_vinculo_financeiro_aprovacao.sql
\i /repo/supabase/drafts/rollback_vinculo_financeiro_aprovacao.sql
\c - supabase_admin
do $$
declare pro uuid:='11000000-0000-4000-8000-00000000000b'; spro uuid:='22000000-0000-4000-8000-00000000000b'; r jsonb;
begin
 r:=public.fa_despesa(pro,spro,'consultar','44000000-0000-4000-8000-000000000002');
 if r->>'ok' is distinct from 'true' then raise exception 'C2_REVERTIDO_CONSULTA %',r; end if;
 if public.fa_comprovante(pro,spro,'fa-d2') is not true then raise exception 'C2_REVERTIDO_COMPROVANTE'; end if;
 perform public.fa_ok(public.fa_aprovar(pro,spro,'47000000-0000-4000-8000-000000000003'),'C2_REVERTIDO_APROVACAO');
 if exists(select 1 from pg_policies where policyname in ('financeiro_owner_despesa_vinculo','financeiro_owner_acesso','aprovar_objetivo_acesso','aprovar_objetivo_objetivo_select'))
  or has_column_privilege('ffcmapp_financeiro_owner','cadastro.acesso_paciente','usuario_id','SELECT')
  or has_column_privilege('ffcmapp_financeiro_owner','public.usuario','perfil','SELECT')
  or has_schema_privilege('ffcmapp_financeiro_owner','cadastro','USAGE')
  or has_column_privilege('ffcmapp_aprovar_objetivo_plano_owner','cadastro.objetivo_cuidado','paciente_id','SELECT')
  or has_column_privilege('ffcmapp_aprovar_objetivo_plano_owner','cadastro.acesso_paciente','usuario_id','SELECT') then
  raise exception 'C2_REVERSAO_INCOMPLETA';
 end if;
 raise notice 'FASE_C2_REVERSAO_OK';
end $$;
