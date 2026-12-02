\set ON_ERROR_STOP on
-- 20261202120000_conteudo_clinico_exige_vinculo_profissional sobre o ESQUEMA DE PRODUÇÃO restaurado.
-- Executar com:
--   scripts/local/com-trava.sh banco scripts/local/guarda-local.sh bash scripts/ensaiar-esquema-producao-local.sh \
--     ensaiar supabase/referencia/producao supabase/tests/conteudo_clinico_vinculo_producao_local.sql
-- Fase A (contraprova): as policies vivas de produção deixam o profissional sem vínculo ler
-- diário, saúde, contexto e rede de outro paciente. Fase B: a migration como `postgres`,
-- reexecução, positivos (vínculo vigente, administrador sem vínculo) e negativos (sem vínculo,
-- vínculo revogado, escrita). Dados fictícios; Vault real com chave fictícia; Auth com stand-ins.

-- Grants em vault/extensions que o dump de esquema não traz (como a pilha local os aplica).
\i /repo/supabase/referencia/producao/privilegios-externos.sql
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado) values('example.test',true);
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.teste','fixture') is not null;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.teste');

create function public.cv_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"teste","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function public.cv_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function public.cv_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','teste','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Colaborador Google com concessão de equipe e sessão vigentes.
create function public.cv_ator(id uuid,sid uuid,perfil text) returns void language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,public.cv_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,public.cv_env(),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
end $$;
-- Família: sessão `familia` por senha, sem concessão de equipe (trilha familiar do diário).
create function public.cv_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;
-- Uma leitura ou escrita por módulo, como `authenticated`. Devolve a resposta da RPC.
create function public.cv_chamar(ator uuid,sid uuid,modulo text,paciente uuid,escrever boolean) returns jsonb language plpgsql as $$
declare e jsonb; t jsonb; r jsonb; registro uuid:=gen_random_uuid(); diario uuid:=gen_random_uuid(); req uuid:=gen_random_uuid();
 tabela text:=case modulo when 'diario' then 'cadastro.diario_registro_versao' when 'saude' then 'cadastro.saude_versao'
  when 'contexto' then 'cadastro.contexto_cuidado_versao' else 'cadastro.rede_cuidado_versao' end;
 sufixo text:=case modulo when 'contexto' then 'contexto_cuidado' when 'rede' then 'rede_cuidado' else modulo end;
begin
 perform public.cv_claims(ator,sid);
 e:=jsonb_build_object('request_id',req,'paciente_id',paciente);
 if escrever and modulo='diario' then
  e:=e||jsonb_build_object('diario_registro_id',diario,'registro_id',registro,'versao_esperada',0,'tipo','evolucao_profissional','estado','publicado',
   'audiencia','equipe','origem_conteudo','texto','atencao',false,'retorno_solicitado',false,'chave_idempotencia','cv-'||req,'digest_idempotencia',repeat('c',43),
   'conteudo',public.cv_env(),'aad',jsonb_build_object('tabela',tabela,'paciente_id',paciente::text,'diario_registro_id',diario::text,'registro_id',registro::text,'versao',1,'campo','conteudo','formato',1));
 elsif escrever then
  e:=e||jsonb_build_object('registro_id',registro,'versao_esperada',0,'chave_idempotencia','cv-'||req,'digest_idempotencia',repeat('c',43),
   'conteudo',public.cv_env(),'aad',jsonb_build_object('tabela',tabela,'paciente_id',paciente::text,'registro_id',registro::text,'versao',1,'campo','conteudo','formato',1));
 end if;
 t:=public.cv_assinar(e,'api.'||case when escrever then 'gravar_' else 'ler_' end||sufixo);
 set local role authenticated;
 r:=case modulo
  when 'diario' then api.diario_privado(t)
  when 'saude' then api.saude_operacao_privada(t)
  when 'contexto' then api.contexto_cuidado_privado(t)
  when 'rede' then api.rede_cuidado_privado(t)
 end;
 reset role;
 return r||jsonb_build_object('cv_req',req);
end $$;
-- Recusa no padrão das fatias: sem_permissao, sem dados e evento 'negado' auditado.
create function public.cv_negado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r#>>'{erro,codigo}' is distinct from 'sem_permissao' or r ? 'dados'
  or not exists(select 1 from auditoria.evento where request_id=(r->>'cv_req')::uuid and resultado='negado') then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
end $$;
create function public.cv_esperar(ator uuid,sid uuid,paciente uuid,permitido boolean,rotulo text) returns void language plpgsql as $$
declare modulo text; r jsonb;
begin
 foreach modulo in array array['diario','saude','contexto','rede'] loop
  r:=public.cv_chamar(ator,sid,modulo,paciente,false);
  if permitido and r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA_% %',rotulo,modulo,r; end if;
  if not permitido then perform public.cv_negado(r,rotulo||'_'||modulo); end if;
 end loop;
end $$;
revoke all on function public.cv_env(),public.cv_claims(uuid,uuid),public.cv_assinar(jsonb,text),public.cv_ator(uuid,uuid,text),
 public.cv_familia(uuid,uuid),public.cv_chamar(uuid,uuid,text,uuid,boolean),public.cv_negado(jsonb,text),
 public.cv_esperar(uuid,uuid,uuid,boolean,text) from public,anon,authenticated,service_role;

-- Atores: administrador (A, sem vínculo individual), profissional (P, vínculo só em P1),
-- família com vínculo em P1 (F) e família sem vínculo (G).
select public.cv_ator('11000000-0000-4000-8000-00000000000a','22000000-0000-4000-8000-00000000000a','administrador');
select public.cv_ator('11000000-0000-4000-8000-00000000000b','22000000-0000-4000-8000-00000000000b','profissional');
select public.cv_familia('11000000-0000-4000-8000-00000000000f','22000000-0000-4000-8000-00000000000f');
select public.cv_familia('11000000-0000-4000-8000-000000000010','22000000-0000-4000-8000-000000000010');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('45000000-0000-4000-8000-000000000001','lote-fixture','11000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('45000000-0000-4000-8000-000000000001');
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('44000000-0000-4000-8000-000000000001',public.cv_env(),'11000000-0000-4000-8000-00000000000a'),
 ('44000000-0000-4000-8000-000000000002',public.cv_env(),'11000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 (gen_random_uuid(),'44000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-00000000000b','11000000-0000-4000-8000-00000000000a',public.cv_env()),
 (gen_random_uuid(),'44000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-00000000000f','11000000-0000-4000-8000-00000000000a',public.cv_env());

-- FASE A — contraprova: o esquema vivo de produção admite P em P2 nos quatro módulos.
do $$ declare r jsonb; begin
 perform public.cv_esperar('11000000-0000-4000-8000-00000000000b','22000000-0000-4000-8000-00000000000b','44000000-0000-4000-8000-000000000002',true,'A_DEFEITO');
 -- A família com vínculo já lê o diário hoje; a correção não pode mudar isso (B8).
 r:=public.cv_chamar('11000000-0000-4000-8000-00000000000f','22000000-0000-4000-8000-00000000000f','diario','44000000-0000-4000-8000-000000000001',false);
 if r->>'ok' is distinct from 'true' then raise exception 'A_FIXTURE_FAMILIA %',r; end if;
 raise notice 'FASE_A_CONTRAPROVA_DEFEITO_OK';
end $$;

-- FASE B — a migration como postgres (NOSUPERUSER), duas vezes.
\c - postgres
do $$ begin if (select rolsuper from pg_roles where rolname=current_user) then raise exception 'MIGRADOR_SUPERUSUARIO'; end if; end $$;
\i /repo/supabase/migrations/20261202120000_conteudo_clinico_exige_vinculo_profissional.sql
\i /repo/supabase/migrations/20261202120000_conteudo_clinico_exige_vinculo_profissional.sql
\c - supabase_admin
do $$
declare adm uuid:='11000000-0000-4000-8000-00000000000a'; sadm uuid:='22000000-0000-4000-8000-00000000000a';
 pro uuid:='11000000-0000-4000-8000-00000000000b'; spro uuid:='22000000-0000-4000-8000-00000000000b';
 fam uuid:='11000000-0000-4000-8000-00000000000f'; sfam uuid:='22000000-0000-4000-8000-00000000000f';
 sem uuid:='11000000-0000-4000-8000-000000000010'; ssem uuid:='22000000-0000-4000-8000-000000000010';
 p1 uuid:='44000000-0000-4000-8000-000000000001'; p2 uuid:='44000000-0000-4000-8000-000000000002'; r jsonb; papel text; modulo text;
begin
 -- B1 vínculo vigente: lê os quatro módulos.
 perform public.cv_esperar(pro,spro,p1,true,'B1_VINCULO');
 -- B2 sem vínculo: recusa auditada nos quatro.
 perform public.cv_esperar(pro,spro,p2,false,'B2_SEM_VINCULO');
 -- B3 administrador sem vínculo individual: alcança o caso.
 perform public.cv_esperar(adm,sadm,p2,true,'B3_ADMINISTRADOR');
 perform public.cv_esperar(adm,sadm,p1,true,'B3_ADMINISTRADOR');
 -- B4 escrita sem vínculo nos quatro módulos: recusada e auditada, nada gravado em P2.
 foreach modulo in array array['diario','saude','contexto','rede'] loop
  r:=public.cv_chamar(pro,spro,modulo,p2,true);
  perform public.cv_negado(r,'B4_ESCRITA_SEM_VINCULO_'||modulo);
 end loop;
 if exists(select 1 from cadastro.diario_registro where paciente_id=p2) or exists(select 1 from cadastro.saude_versao where paciente_id=p2)
  or exists(select 1 from cadastro.contexto_cuidado_versao where paciente_id=p2) or exists(select 1 from cadastro.rede_cuidado_versao where paciente_id=p2) then
  raise exception 'B4_ESCRITA_GRAVOU';
 end if;
 -- B5 revogação tem efeito na próxima chamada; restaurar devolve o acesso.
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=adm,motivo_revogacao_cifrado=motivo_concessao_cifrado where usuario_id=pro;
 perform public.cv_esperar(pro,spro,p1,false,'B5_REVOGADO');
 update cadastro.acesso_paciente set revogada_em=null,revogado_por_usuario_id=null,motivo_revogacao_cifrado=null where usuario_id=pro;
 perform public.cv_esperar(pro,spro,p1,true,'B5_RESTAURADO');
 -- B6 administrador que perde o perfil (vira profissional sem vínculo) deixa de alcançar P2.
 update public.usuario set perfil='profissional' where id=adm;
 update identidade.concessao_equipe set perfil='profissional' where usuario_id=adm;
 perform public.cv_esperar(adm,sadm,p2,false,'B6_EX_ADMINISTRADOR');
 update public.usuario set perfil='administrador' where id=adm;
 update identidade.concessao_equipe set perfil='administrador' where usuario_id=adm;
 -- B8 família com vínculo segue lendo o diário de P1; família de outro caso (P2) e família sem
 -- vínculo são recusadas.
 r:=public.cv_chamar(fam,sfam,'diario',p1,false);
 if r->>'ok' is distinct from 'true' then raise exception 'B8_FAMILIA_VINCULADA %',r; end if;
 perform public.cv_negado(public.cv_chamar(fam,sfam,'diario',p2,false),'B8_FAMILIA_OUTRO_CASO');
 perform public.cv_negado(public.cv_chamar(sem,ssem,'diario',p1,false),'B8_FAMILIA_SEM_VINCULO');
 -- B9 administrador inativo é recusado nos quatro.
 update public.usuario set ativo=false where id=adm;
 perform public.cv_esperar(adm,sadm,p2,false,'B9_ADMINISTRADOR_INATIVO');
 update public.usuario set ativo=true where id=adm;
 -- B7 a correção não abriu acesso direto: os papéis da API seguem sem leitura das tabelas.
 foreach papel in array array['anon','authenticated','service_role'] loop
  if has_table_privilege(papel,'cadastro.acesso_paciente','SELECT') or has_table_privilege(papel,'cadastro.saude_versao','SELECT')
   or has_table_privilege(papel,'cadastro.diario_registro_versao','SELECT') then raise exception 'B7_ACESSO_DIRETO %',papel; end if;
 end loop;
 if (select count(*) from pg_policies where schemaname='cadastro' and tablename='paciente' and policyname like '%_owner_paciente_vinculo' and permissive='RESTRICTIVE')<>4 then
  raise exception 'B7_POLICIES_RESTRITIVAS';
 end if;
 raise notice 'FASE_B_VINCULO_OK';
end $$;
