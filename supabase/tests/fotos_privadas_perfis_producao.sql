\set ON_ERROR_STOP on
\c - supabase_admin
begin;

-- Atestado e envelopes de teste. Nenhuma chave institucional é utilizada.
select vault.create_secret(encode(decode(repeat('57',32),'hex'),'base64'),'ffcmapp.atestado.foto','fixture');
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.foto');
select vault.create_secret(encode(decode(repeat('58',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture')
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;

create function pg_temp.foto_asserir(condicao boolean, mensagem text) returns void language plpgsql as $$
begin
  if condicao is distinct from true then raise exception 'FOTO_PERFIL: %',mensagem; end if;
end $$;

create function pg_temp.foto_id(n integer) returns uuid language sql immutable as $$
  select ('b4800000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.foto_cifra() returns jsonb language sql as $$
 select '{"formato":1,"key_id":"foto","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb
$$;

create function pg_temp.foto_assinar(e jsonb,acao text,ator uuid,sessao uuid) returns jsonb language plpgsql as $$
declare dados jsonb; mac text;
begin
  dados := jsonb_build_object('key_id','foto','usuario_id',ator,'session_id',sessao,'request_id',e->>'request_id',
    'operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds',
    'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(e::text,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
  mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||dados::text,'UTF8'),
    decode(repeat('57',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
  return jsonb_build_object('entrada',e||jsonb_build_object('atestado',dados||jsonb_build_object('mac',mac)),
    'entrada_canonica',e::text,'dados_canonicos',dados::text);
end $$;

create function pg_temp.foto_ator(n integer,perfil text) returns void language plpgsql as $$
declare ator uuid := pg_temp.foto_id(n); sessao uuid := pg_temp.foto_id(n+100); concessao uuid := gen_random_uuid();
begin
  insert into auth.users(id,email,email_confirmed_at,aud,role)
    values(ator,ator::text||'@example.test',now(),'authenticated','authenticated');
  insert into auth.sessions(id,user_id) values(sessao,ator);
  insert into public.usuario(id,perfil) values(ator,perfil);
  if perfil = 'familia' then
    insert into identidade.sessao(session_id,usuario_id,metodo) values(sessao,ator,'familia');
  else
    insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||ator,ator,
      jsonb_build_object('sub','g-'||ator,'email',ator::text||'@example.test','email_verified',true,
        'custom_claims',jsonb_build_object('hd','example.test')),'google');
    insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,
      usuario_id,subject_google,motivo_cifrado,vinculada_em)
      values(concessao,pg_temp.foto_cifra(),md5(ator::text),perfil,'google_workspace','vinculada',
        ator,'g-'||ator,pg_temp.foto_cifra(),clock_timestamp());
    insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
      values(sessao,ator,concessao,1,'google_workspace');
  end if;
end $$;


create function pg_temp.foto_chamar(
  n integer, escopo text, alvo integer, operacao integer default null,
  esperada integer default null, conteudo jsonb default null, assinar boolean default true
) returns jsonb language plpgsql as $$
declare
  ator uuid := pg_temp.foto_id(n);
  sessao uuid := pg_temp.foto_id(n+100);
  entrada jsonb := jsonb_build_object('request_id',gen_random_uuid(),'escopo',escopo,
    'alvo',pg_temp.foto_id(alvo),'operacao_id',pg_temp.foto_id(operacao),
    'revisao_esperada',pg_temp.foto_id(esperada),'conteudo',conteudo);
  transporte jsonb;
  saida jsonb;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated',
    'session_id',sessao,'amr',jsonb_build_array(jsonb_build_object('method',
      case when n = 5 then 'password' else 'oauth' end)))::text,true);
  transporte := pg_temp.foto_assinar(entrada,case when operacao is null
    then 'api.foto_perfil.ler' else 'api.foto_perfil.gravar' end,ator,sessao);
  if not assinar then transporte := jsonb_set(transporte,'{entrada,atestado,mac}','"errado"'); end if;
  set local role authenticated;
  saida := api.foto_perfil_privada(transporte);
  reset role;
  return saida;
end $$;

select pg_temp.foto_ator(1,'profissional');
select pg_temp.foto_ator(2,'profissional');
select pg_temp.foto_ator(4,'administrador');
select pg_temp.foto_ator(5,'familia');
select pg_temp.foto_ator(6,'financeiro');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
  values(pg_temp.foto_id(99),'lote-foto-fixture',pg_temp.foto_id(4));
insert into operacao.configuracao_lote_teste(lote_teste_id)
  values(pg_temp.foto_id(99)) on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id)
  values(pg_temp.foto_id(11),pg_temp.foto_cifra(),pg_temp.foto_id(4));
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  values(gen_random_uuid(),pg_temp.foto_id(11),pg_temp.foto_id(1),pg_temp.foto_id(4),pg_temp.foto_cifra());

do $$
declare
  inicial jsonb := '{"revisao":null,"conteudo":null}';
  a jsonb := pg_temp.foto_cifra();
  b jsonb := jsonb_set(a,'{ciphertext}','"Yg"');
begin
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'propria',1)=inicial,'foto começa ausente');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'propria',1,21,null,a)->'conteudo'=a,'grava própria');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'propria',1,21,null,a)->'conteudo'=a,'retry da inclusão');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(2,'equipe',1)#>>'{erro,codigo}'='sem_permissao','outra conta não lê');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(2,'propria',1,22,21,b)#>>'{erro,codigo}'='sem_permissao','alvo forjado não escreve');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'equipe',1)->'conteudo'=a,'admin lê foto da equipe');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'equipe',1,22,21,b)->'conteudo'=b,'admin troca');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'propria',1,23,21,a)#>>'{erro,codigo}'='conflito_versao','escrita concorrente recuada');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'propria',1)->'conteudo'=b,'leitura encontra a troca');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'equipe',1,24,22)->'conteudo'='null','admin retira');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'propria',1,21,null,a)#>>'{erro,codigo}'='conflito_versao','retry não ressuscita foto');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'propria',1)->'conteudo'='null','foto removida continua ausente');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(6,'propria',6)=inicial,'Financeiro abre própria');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(5,'propria',5)#>>'{erro,codigo}' in ('sem_permissao','nao_autenticado'),'Família não recebe editor');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'equipe',5)#>>'{erro,codigo}'='nao_encontrado','admin não usa Equipe para Família');

  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'paciente',11)=inicial,'identificação opcional');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'paciente',11,25,null,a)->'conteudo'=a,'admin grava foto do caso');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(1,'paciente',11)#>>'{erro,codigo}'='sem_permissao','vínculo não equivale a editar identificação');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(2,'paciente',11,26,25,a)#>>'{erro,codigo}'='sem_permissao','sem vínculo nem alçada');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'paciente',11,null,null,null,false)#>>'{erro,codigo}'='sem_permissao','atestado adulterado');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'paciente',12)#>>'{erro,codigo}'='nao_encontrado','caso inexistente');
  update identidade.sessao set revogada_em=clock_timestamp(), revogada_por_usuario_id=pg_temp.foto_id(4), motivo_revogacao_cifrado=a where session_id=pg_temp.foto_id(104);
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'paciente',11)#>>'{erro,codigo}'='nao_autenticado','sessão revogada perde leitura');
  perform pg_temp.foto_asserir(pg_temp.foto_chamar(4,'paciente',11,26,25,b)#>>'{erro,codigo}'='nao_autenticado','sessão revogada perde escrita');

  perform pg_temp.foto_asserir((select count(*)=4 from auditoria.evento where acao in
    ('api.foto_perfil.gravar','api.foto_perfil.remover')), 'audita só mutações confirmadas, uma vez');
  perform pg_temp.foto_asserir(exists (select 1 from auditoria.evento where acao='api.foto_perfil.ler'
    and ator_usuario_id=pg_temp.foto_id(4) and objeto_id=pg_temp.foto_id(11)),
    'audita consulta autorizada da foto do paciente');
  perform pg_temp.foto_asserir(not has_table_privilege('authenticated','identidade.foto_perfil','SELECT')
    and not has_table_privilege('authenticated','identidade.foto_perfil','UPDATE')
    and not has_table_privilege('service_role','identidade.foto_perfil','SELECT')
    and not has_function_privilege('anon','api.foto_perfil_privada(jsonb)','EXECUTE'),
    'tabela e RPC não têm acesso direto indevido');
  raise notice 'FOTOS_PRIVADAS_PERFIS_OK';
end $$;
rollback;
