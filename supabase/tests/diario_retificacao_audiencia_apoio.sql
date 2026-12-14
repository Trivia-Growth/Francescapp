-- Apoio da contraprova e da prova de 20261219500000_diario_retificacao_mantem_audiencia sobre o
-- esquema de produção restaurado. Incluído DENTRO da transação de cada arquivo (desfeita no fim).
-- Dados fictícios [TESTE]; Vault com chave fictícia; Auth com stand-ins. Padrão de
-- supabase/tests/conteudo_clinico_vinculo_producao_local.sql.
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado) values('example.test',true);
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.teste','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.teste');

create function public.dr_env(marca text) returns jsonb language sql as $$
 select jsonb_build_object('formato',1,'key_id','teste','nonce',repeat(marca,16),'ciphertext','YQ','tag',repeat(marca,22)) $$;
create function public.dr_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function public.dr_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','teste','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Colaborador Google com concessão de equipe e sessão vigentes.
create function public.dr_ator(id uuid,sid uuid,perfil text) returns void language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,public.dr_env('a'),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,public.dr_env('a'),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
end $$;
-- Família: sessão `familia` por senha, sem concessão de equipe.
create function public.dr_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;

-- Grava uma versão (criação com versao_esperada=0, revisão/retificação com >0) como `authenticated`.
-- Devolve a resposta da RPC, ou {"excecao": "<sqlstate>"} quando ela recusa com exceção.
create function public.dr_gravar(ator uuid,sid uuid,paciente uuid,diario uuid,esperada integer,
  tipo text,estado text,audiencia text) returns jsonb language plpgsql as $$
#variable_conflict use_variable
declare e jsonb; t jsonb; r jsonb; registro uuid:=gen_random_uuid(); req uuid:=gen_random_uuid();
 aad jsonb:=jsonb_build_object('tabela','cadastro.diario_registro_versao','paciente_id',paciente::text,
  'diario_registro_id',diario::text,'registro_id',registro::text,'versao',esperada+1,'formato',1);
begin
 perform public.dr_claims(ator,sid);
 e:=jsonb_build_object('request_id',req,'paciente_id',paciente,'diario_registro_id',diario,'registro_id',registro,
  'versao_esperada',esperada,'tipo',tipo,'estado',estado,'audiencia',audiencia,'origem_conteudo','texto',
  'atencao',false,'retorno_solicitado',false,'chave_idempotencia','dr-'||req,'digest_idempotencia',repeat('d',43),
  'conteudo',public.dr_env('c'),'aad',aad||jsonb_build_object('campo','conteudo'));
 if estado='retificado' then
  e:=e||jsonb_build_object('justificativa',public.dr_env('j'),'aad_justificativa',aad||jsonb_build_object('campo','justificativa'));
 end if;
 t:=public.dr_assinar(e,'api.gravar_diario');
 set local role authenticated;
 begin
  r:=api.diario_privado(t);
 exception when others then
  reset role;
  return jsonb_build_object('excecao',sqlstate);
 end;
 reset role;
 return r;
end $$;

create function public.dr_ler(ator uuid,sid uuid,paciente uuid) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb;
begin
 perform public.dr_claims(ator,sid);
 t:=public.dr_assinar(jsonb_build_object('request_id',gen_random_uuid(),'paciente_id',paciente),'api.ler_diario');
 set local role authenticated;
 r:=api.diario_privado(t);
 reset role;
 return r;
end $$;

-- Versão que a leitura devolve para um registro (nula se o registro não aparece).
create function public.dr_versao_lida(r jsonb,diario uuid) returns integer language sql as $$
 select (i->>'versao')::integer from jsonb_array_elements(coalesce(r->'dados','[]'::jsonb)) i
  where i->>'diario_registro_id'=diario::text $$;
create function public.dr_versoes(diario uuid) returns integer language sql as $$
 select count(*)::integer from cadastro.diario_registro_versao where diario_registro_id=diario $$;

-- Atores: administrador (A), profissional com vínculo em P1 (P, autor) e família com vínculo em P1 (F).
select public.dr_ator('11000000-0000-4000-8000-0000000000a1','22000000-0000-4000-8000-0000000000a1','administrador');
select public.dr_ator('11000000-0000-4000-8000-0000000000b1','22000000-0000-4000-8000-0000000000b1','profissional');
select public.dr_familia('11000000-0000-4000-8000-0000000000f1','22000000-0000-4000-8000-0000000000f1');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('45000000-0000-4000-8000-0000000000d1','lote-dr','11000000-0000-4000-8000-0000000000a1');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('45000000-0000-4000-8000-0000000000d1');
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('44000000-0000-4000-8000-0000000000d1',public.dr_env('n'),'11000000-0000-4000-8000-0000000000a1');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 (gen_random_uuid(),'44000000-0000-4000-8000-0000000000d1','11000000-0000-4000-8000-0000000000b1','11000000-0000-4000-8000-0000000000a1',public.dr_env('m')),
 (gen_random_uuid(),'44000000-0000-4000-8000-0000000000d1','11000000-0000-4000-8000-0000000000f1','11000000-0000-4000-8000-0000000000a1',public.dr_env('m'));
