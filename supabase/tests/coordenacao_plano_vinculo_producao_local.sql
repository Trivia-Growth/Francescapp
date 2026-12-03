\set ON_ERROR_STOP on
-- 20261202140000_coordenacao_plano_exige_vinculo_profissional sobre o ESQUEMA DE PRODUÇÃO restaurado.
-- Executar com:
--   scripts/local/com-trava.sh banco scripts/local/guarda-local.sh sh scripts/testar-coordenacao-plano-vinculo-producao-local.sh
-- Fase A (contraprova): as policies vivas de produção deixam o profissional sem vínculo ler e
-- gravar encaminhamento, orientação, plano de cuidado (e reservar o caso na composição) e plano
-- de crise de outro paciente. Fase B: a migration como `postgres` (NOSUPERUSER), duas vezes,
-- positivos (vínculo vigente, administrador sem vínculo, família vinculada) e negativos (sem
-- vínculo, vínculo revogado, escrita, reserva, família de outro caso, administrador inativo).
-- Dados fictícios; Vault real com chave fictícia; Auth com stand-ins (mesmo molde do #154).

\i /repo/supabase/referencia/producao/privilegios-externos.sql
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado) values('example.test',true);
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.teste','fixture') is not null;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.teste');

create function public.cp_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"teste","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function public.cp_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function public.cp_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','teste','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
create function public.cp_ator(id uuid,sid uuid,perfil text) returns void language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,public.cp_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,public.cp_env(),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
end $$;
create function public.cp_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;
-- Reserva da composição do plano (passo obrigatório antes de criar objetivo). Devolve a resposta.
create function public.cp_reservar(ator uuid,sid uuid,paciente uuid,reserva uuid) returns jsonb language plpgsql as $$
declare e jsonb; t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform public.cp_claims(ator,sid);
 e:=jsonb_build_object('request_id',req,'operacao','api.reservar_plano','epoca',1,'reserva_id',reserva,'paciente_id',paciente);
 t:=public.cp_assinar(e,'api.reservar_plano');
 set local role authenticated;
 r:=api.plano_composicao_privada(t);
 reset role;
 return r||jsonb_build_object('cp_req',req);
end $$;
-- Uma leitura ou escrita por módulo, como `authenticated`. Devolve a resposta da RPC.
-- `reserva` só vale para a escrita do plano (objetivo novo exige reserva aberta).
create function public.cp_chamar(ator uuid,sid uuid,modulo text,paciente uuid,escrever boolean,reserva uuid default null) returns jsonb language plpgsql as $$
declare e jsonb; t jsonb; r jsonb; registro uuid:=gen_random_uuid(); dono uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); acao text;
begin
 perform public.cp_claims(ator,sid);
 e:=jsonb_build_object('request_id',req,'paciente_id',paciente);
 if not escrever then
  acao:=case modulo when 'encaminhamento' then 'api.ler_encaminhamentos' when 'orientacao' then 'api.ler_orientacoes'
   when 'plano' then 'api.ler_plano_cuidado' else 'api.ler_plano_crise' end;
  if modulo='plano' then e:=e||jsonb_build_object('limite',10,'cursor',null); end if;
 elsif modulo='encaminhamento' then
  acao:='api.gravar_encaminhamento';
  e:=e||jsonb_build_object('encaminhamento_id',dono,'registro_id',registro,'versao_esperada',0,'etapa','sugerido','conteudo',public.cp_env(),
   'aad',jsonb_build_object('tabela','cadastro.encaminhamento_versao','paciente_id',paciente::text,'encaminhamento_id',dono::text,'registro_id',registro::text,'versao',1,'campo','conteudo','formato',1));
 elsif modulo='orientacao' then
  acao:='api.gravar_orientacao';
  e:=e||jsonb_build_object('orientacao_id',dono,'registro_id',registro,'versao_esperada',0,'situacao','vigente','visibilidade','interna','conteudo',public.cp_env(),
   'aad',jsonb_build_object('tabela','cadastro.orientacao_versao','paciente_id',paciente::text,'orientacao_id',dono::text,'registro_id',registro::text,'versao',1,'campo','conteudo','formato',1));
 elsif modulo='plano' then
  acao:='api.gravar_objetivo_cuidado';
  e:=e||jsonb_build_object('objetivo_id',dono,'registro_id',registro,'versao_esperada',0,'visibilidade','interna','chave_idempotencia','cp-'||req,'digest_idempotencia',repeat('c',43),
   'conteudo',public.cp_env(),
   'aad',jsonb_build_object('tabela','cadastro.objetivo_cuidado_versao','paciente_id',paciente::text,'objetivo_id',dono::text,'registro_id',registro::text,'versao',1,'campo','conteudo','formato',1));
  if reserva is not null then e:=e||jsonb_build_object('reserva_id',reserva,'geracao_reserva',1); end if;
 else
  acao:='api.gravar_plano_crise';
  e:=e||jsonb_build_object('registro_id',registro,'versao_esperada',0,'chave_idempotencia','cp-'||req,'digest_idempotencia',repeat('c',43),'conteudo',public.cp_env(),
   'aad',jsonb_build_object('tabela','cadastro.plano_crise_versao','paciente_id',paciente::text,'registro_id',registro::text,'versao',1,'campo','conteudo','formato',1));
 end if;
 t:=public.cp_assinar(e,acao);
 set local role authenticated;
 r:=case modulo
  when 'encaminhamento' then api.encaminhamento_privado(t)
  when 'orientacao' then api.orientacao_privada(t)
  when 'plano' then api.plano_cuidado_privado(t)
  else api.plano_crise_operacao_privada(t)
 end;
 reset role;
 return r||jsonb_build_object('cp_req',req);
end $$;
-- Recusa no padrão das fatias: sem_permissao, sem dados e evento 'negado' auditado.
create function public.cp_negado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r#>>'{erro,codigo}' is distinct from 'sem_permissao' or r ? 'dados'
  or not exists(select 1 from auditoria.evento where request_id=(r->>'cp_req')::uuid and resultado='negado') then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
end $$;
create function public.cp_ok(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if;
end $$;
create function public.cp_esperar(ator uuid,sid uuid,paciente uuid,permitido boolean,rotulo text) returns void language plpgsql as $$
declare modulo text; r jsonb;
begin
 foreach modulo in array array['encaminhamento','orientacao','plano','crise'] loop
  r:=public.cp_chamar(ator,sid,modulo,paciente,false);
  if permitido then perform public.cp_ok(r,rotulo||'_'||modulo); else perform public.cp_negado(r,rotulo||'_'||modulo); end if;
 end loop;
end $$;
-- Quantas linhas os quatro módulos têm para um paciente (prova de que a escrita negada não gravou).
create function public.cp_linhas(paciente uuid) returns bigint language sql as $$
 select (select count(*) from cadastro.encaminhamento where paciente_id=paciente)
  +(select count(*) from cadastro.orientacao where paciente_id=paciente)
  +(select count(*) from cadastro.objetivo_cuidado where paciente_id=paciente)
  +(select count(*) from cadastro.plano_crise_versao where paciente_id=paciente)
  +(select count(*) from operacao.reserva_plano where paciente_reservado_id=paciente) $$;
revoke all on function public.cp_env(),public.cp_claims(uuid,uuid),public.cp_assinar(jsonb,text),public.cp_ator(uuid,uuid,text),
 public.cp_familia(uuid,uuid),public.cp_reservar(uuid,uuid,uuid,uuid),public.cp_chamar(uuid,uuid,text,uuid,boolean,uuid),
 public.cp_negado(jsonb,text),public.cp_ok(jsonb,text),public.cp_esperar(uuid,uuid,uuid,boolean,text),public.cp_linhas(uuid)
 from public,anon,authenticated,service_role;

-- Atores: administrador (A, sem vínculo individual), profissional (P, vínculo só em P1),
-- profissional Q (só na contraprova, sem vínculo), família com vínculo em P1 (F) e família sem
-- vínculo (G). Pacientes P1 e P2 (P2: só a contraprova grava nele; P3: intocado, alvo dos
-- negativos de escrita na fase B).
select public.cp_ator('11000000-0000-4000-8000-00000000000a','22000000-0000-4000-8000-00000000000a','administrador');
select public.cp_ator('11000000-0000-4000-8000-00000000000b','22000000-0000-4000-8000-00000000000b','profissional');
select public.cp_ator('11000000-0000-4000-8000-00000000000c','22000000-0000-4000-8000-00000000000c','profissional');
select public.cp_familia('11000000-0000-4000-8000-00000000000f','22000000-0000-4000-8000-00000000000f');
select public.cp_familia('11000000-0000-4000-8000-000000000010','22000000-0000-4000-8000-000000000010');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('45000000-0000-4000-8000-000000000001','lote-fixture','11000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('45000000-0000-4000-8000-000000000001');
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('44000000-0000-4000-8000-000000000001',public.cp_env(),'11000000-0000-4000-8000-00000000000a'),
 ('44000000-0000-4000-8000-000000000002',public.cp_env(),'11000000-0000-4000-8000-00000000000a'),
 ('44000000-0000-4000-8000-000000000003',public.cp_env(),'11000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 (gen_random_uuid(),'44000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-00000000000b','11000000-0000-4000-8000-00000000000a',public.cp_env()),
 (gen_random_uuid(),'44000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-00000000000f','11000000-0000-4000-8000-00000000000a',public.cp_env());

-- FASE A — contraprova: o esquema vivo de produção admite o profissional sem vínculo.
do $$
declare pro uuid:='11000000-0000-4000-8000-00000000000b'; spro uuid:='22000000-0000-4000-8000-00000000000b';
 q uuid:='11000000-0000-4000-8000-00000000000c'; sq uuid:='22000000-0000-4000-8000-00000000000c';
 fam uuid:='11000000-0000-4000-8000-00000000000f'; sfam uuid:='22000000-0000-4000-8000-00000000000f';
 p1 uuid:='44000000-0000-4000-8000-000000000001'; p2 uuid:='44000000-0000-4000-8000-000000000002';
 r jsonb; modulo text; reserva uuid:=gen_random_uuid();
begin
 -- P (vínculo só em P1) lê os quatro módulos de P2.
 perform public.cp_esperar(pro,spro,p2,true,'A_DEFEITO_LEITURA');
 -- Q (sem vínculo algum) grava em P2: encaminhamento, orientação e plano de crise; e reserva
 -- P2 na composição do plano e cria um objetivo com essa reserva.
 foreach modulo in array array['encaminhamento','orientacao','crise'] loop
  perform public.cp_ok(public.cp_chamar(q,sq,modulo,p2,true),'A_DEFEITO_ESCRITA_'||modulo);
 end loop;
 r:=public.cp_reservar(q,sq,p2,reserva);
 if r#>>'{dados,estado}' is distinct from 'aberta' then raise exception 'A_DEFEITO_RESERVA %',r; end if;
 perform public.cp_ok(public.cp_chamar(q,sq,'plano',p2,true,reserva),'A_DEFEITO_ESCRITA_plano');
 if (select count(*) from cadastro.objetivo_cuidado where paciente_id=p2)<>1 then raise exception 'A_DEFEITO_PLANO_NAO_GRAVOU'; end if;
 -- Família como hoje: lê orientação e plano de P1; encaminhamento e plano de crise não têm
 -- trilha familiar (recusados antes e depois da correção).
 perform public.cp_ok(public.cp_chamar(fam,sfam,'orientacao',p1,false),'A_FAMILIA_orientacao');
 perform public.cp_ok(public.cp_chamar(fam,sfam,'plano',p1,false),'A_FAMILIA_plano');
 perform public.cp_negado(public.cp_chamar(fam,sfam,'encaminhamento',p1,false),'A_FAMILIA_encaminhamento');
 perform public.cp_negado(public.cp_chamar(fam,sfam,'crise',p1,false),'A_FAMILIA_crise');
 raise notice 'FASE_A_CONTRAPROVA_DEFEITO_OK';
end $$;

-- FASE B — a migration como postgres (NOSUPERUSER), duas vezes.
\c - postgres
do $$ begin if (select rolsuper from pg_roles where rolname=current_user) then raise exception 'MIGRADOR_SUPERUSUARIO'; end if; end $$;
\i /repo/supabase/migrations/20261202140000_coordenacao_plano_exige_vinculo_profissional.sql
\i /repo/supabase/migrations/20261202140000_coordenacao_plano_exige_vinculo_profissional.sql
\c - supabase_admin
do $$
declare adm uuid:='11000000-0000-4000-8000-00000000000a'; sadm uuid:='22000000-0000-4000-8000-00000000000a';
 pro uuid:='11000000-0000-4000-8000-00000000000b'; spro uuid:='22000000-0000-4000-8000-00000000000b';
 fam uuid:='11000000-0000-4000-8000-00000000000f'; sfam uuid:='22000000-0000-4000-8000-00000000000f';
 sem uuid:='11000000-0000-4000-8000-000000000010'; ssem uuid:='22000000-0000-4000-8000-000000000010';
 p1 uuid:='44000000-0000-4000-8000-000000000001'; p2 uuid:='44000000-0000-4000-8000-000000000002';
 p3 uuid:='44000000-0000-4000-8000-000000000003';
 r jsonb; papel text; modulo text; reserva uuid:=gen_random_uuid(); antes bigint;
begin
 -- B1 vínculo vigente: lê os quatro módulos de P1.
 perform public.cp_esperar(pro,spro,p1,true,'B1_VINCULO');
 -- B2 sem vínculo: recusa auditada nos quatro (inclusive em P2, onde já há dados).
 perform public.cp_esperar(pro,spro,p2,false,'B2_SEM_VINCULO');
 perform public.cp_esperar(pro,spro,p3,false,'B2_SEM_VINCULO_P3');
 -- B3 administrador sem vínculo individual: alcança os casos.
 perform public.cp_esperar(adm,sadm,p2,true,'B3_ADMINISTRADOR');
 perform public.cp_esperar(adm,sadm,p1,true,'B3_ADMINISTRADOR');
 -- B4 escrita e reserva sem vínculo: recusadas e auditadas, nada gravado em P3.
 antes:=public.cp_linhas(p3);
 foreach modulo in array array['encaminhamento','orientacao','plano','crise'] loop
  perform public.cp_negado(public.cp_chamar(pro,spro,modulo,p3,true),'B4_ESCRITA_SEM_VINCULO_'||modulo);
 end loop;
 perform public.cp_negado(public.cp_reservar(pro,spro,p3,gen_random_uuid()),'B4_RESERVA_SEM_VINCULO');
 if public.cp_linhas(p3)<>antes or antes<>0 then raise exception 'B4_ESCRITA_GRAVOU %',public.cp_linhas(p3); end if;
 -- B5 escrita com vínculo: grava nos quatro módulos de P1 (o plano pela reserva da composição).
 foreach modulo in array array['encaminhamento','orientacao','crise'] loop
  perform public.cp_ok(public.cp_chamar(pro,spro,modulo,p1,true),'B5_ESCRITA_VINCULO_'||modulo);
 end loop;
 r:=public.cp_reservar(pro,spro,p1,reserva);
 if r#>>'{dados,estado}' is distinct from 'aberta' then raise exception 'B5_RESERVA_VINCULO %',r; end if;
 perform public.cp_ok(public.cp_chamar(pro,spro,'plano',p1,true,reserva),'B5_ESCRITA_VINCULO_plano');
 if (select count(*) from cadastro.encaminhamento where paciente_id=p1)<>1 or (select count(*) from cadastro.orientacao where paciente_id=p1)<>1
  or (select count(*) from cadastro.objetivo_cuidado where paciente_id=p1)<>1 or (select count(*) from cadastro.plano_crise_versao where paciente_id=p1)<>1 then
  raise exception 'B5_ESCRITA_NAO_GRAVOU';
 end if;
 -- B6 revogação tem efeito na próxima chamada; restaurar devolve o acesso.
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=adm,motivo_revogacao_cifrado=motivo_concessao_cifrado where usuario_id=pro;
 perform public.cp_esperar(pro,spro,p1,false,'B6_REVOGADO');
 update cadastro.acesso_paciente set revogada_em=null,revogado_por_usuario_id=null,motivo_revogacao_cifrado=null where usuario_id=pro;
 perform public.cp_esperar(pro,spro,p1,true,'B6_RESTAURADO');
 -- B7 administrador rebaixado a profissional (sem vínculo) deixa de alcançar P2.
 update public.usuario set perfil='profissional' where id=adm;
 update identidade.concessao_equipe set perfil='profissional' where usuario_id=adm;
 perform public.cp_esperar(adm,sadm,p2,false,'B7_EX_ADMINISTRADOR');
 update public.usuario set perfil='administrador' where id=adm;
 update identidade.concessao_equipe set perfil='administrador' where usuario_id=adm;
 -- B8 família vinculada como hoje (lê orientação e plano de P1; sem trilha em encaminhamento e
 -- plano de crise); família de outro caso (P2) e família sem vínculo são recusadas.
 perform public.cp_ok(public.cp_chamar(fam,sfam,'orientacao',p1,false),'B8_FAMILIA_orientacao');
 perform public.cp_ok(public.cp_chamar(fam,sfam,'plano',p1,false),'B8_FAMILIA_plano');
 perform public.cp_negado(public.cp_chamar(fam,sfam,'encaminhamento',p1,false),'B8_FAMILIA_encaminhamento');
 perform public.cp_negado(public.cp_chamar(fam,sfam,'crise',p1,false),'B8_FAMILIA_crise');
 perform public.cp_esperar(fam,sfam,p2,false,'B8_FAMILIA_OUTRO_CASO');
 perform public.cp_esperar(sem,ssem,p1,false,'B8_FAMILIA_SEM_VINCULO');
 -- B9 administrador inativo é recusado nos quatro.
 update public.usuario set ativo=false where id=adm;
 perform public.cp_esperar(adm,sadm,p2,false,'B9_ADMINISTRADOR_INATIVO');
 update public.usuario set ativo=true where id=adm;
 -- B10 a correção não abriu acesso direto: os papéis da API seguem sem leitura das tabelas.
 foreach papel in array array['anon','authenticated','service_role'] loop
  if has_table_privilege(papel,'cadastro.acesso_paciente','SELECT') or has_table_privilege(papel,'cadastro.encaminhamento_versao','SELECT')
   or has_table_privilege(papel,'cadastro.plano_crise_versao','SELECT') or has_table_privilege(papel,'cadastro.objetivo_cuidado_versao','SELECT')
   or has_table_privilege(papel,'cadastro.orientacao_versao','SELECT') then raise exception 'B10_ACESSO_DIRETO %',papel; end if;
 end loop;
 if (select count(*) from pg_policies where schemaname='cadastro' and tablename='paciente' and permissive='RESTRICTIVE'
   and policyname in ('encaminhamento_owner_paciente_vinculo','orientacao_owner_paciente_vinculo','plano_owner_paciente_vinculo','plano_crise_owner_paciente_vinculo'))<>4 then
  raise exception 'B10_POLICIES_RESTRITIVAS';
 end if;
 raise notice 'FASE_B_VINCULO_OK';
end $$;

-- FASE C — artefatos de operação do PR, no banco descartável (em produção não rodam sem o dono).
-- C1 a consulta de impacto acha as gravações sem vínculo da contraprova (Q: encaminhamento,
-- orientação, objetivo, plano de crise e reserva) e não acusa as de P com vínculo (B5).
\o /tmp/cp_impacto.txt
\i /repo/supabase/drafts/impacto_vinculo_coordenacao_plano.sql
\o
\set cp_q `grep -c '11000000-0000-4000-8000-00000000000c' /tmp/cp_impacto.txt`
\set cp_p `grep -c '11000000-0000-4000-8000-00000000000b' /tmp/cp_impacto.txt || true`
select (:cp_q = 5 and :cp_p = 0) as cp_impacto_ok \gset
\if :cp_impacto_ok
do $$ begin raise notice 'FASE_C1_IMPACTO_OK'; end $$;
\else
do $$ begin raise exception 'C1_IMPACTO_INESPERADO'; end $$;
\endif
-- C2 a reversão, como postgres e duas vezes, devolve o estado anterior: o profissional sem
-- vínculo volta a ler P2 (o defeito reaparece) e as policies/grants da correção somem.
\c - postgres
\i /repo/supabase/drafts/rollback_vinculo_coordenacao_plano.sql
\i /repo/supabase/drafts/rollback_vinculo_coordenacao_plano.sql
\c - supabase_admin
do $$ begin
 perform public.cp_esperar('11000000-0000-4000-8000-00000000000b','22000000-0000-4000-8000-00000000000b','44000000-0000-4000-8000-000000000002',true,'C2_REVERTIDO');
 if exists(select 1 from pg_policies where schemaname='cadastro' and policyname in ('encaminhamento_owner_paciente_vinculo','orientacao_owner_paciente_vinculo',
   'plano_owner_paciente_vinculo','plano_crise_owner_paciente_vinculo','encaminhamento_owner_acesso','plano_crise_owner_acesso'))
  or has_column_privilege('ffcmapp_encaminhamento_owner','cadastro.acesso_paciente','usuario_id','SELECT')
  or has_column_privilege('ffcmapp_plano_crise_owner','cadastro.acesso_paciente','usuario_id','SELECT') then
  raise exception 'C2_REVERSAO_INCOMPLETA';
 end if;
 -- Orientação e plano mantêm a leitura de acesso_paciente que já tinham antes da correção.
 if not exists(select 1 from pg_policies where policyname in ('orientacao_owner_acesso_familiar')) then raise exception 'C2_REVERSAO_AMPLA_DEMAIS'; end if;
 raise notice 'FASE_C2_REVERSAO_OK';
end $$;
