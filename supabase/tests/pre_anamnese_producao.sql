\set ON_ERROR_STOP on
\c - supabase_admin
begin;

-- Atestado e envelopes de teste. Nenhuma chave institucional é utilizada.
select vault.create_secret(encode(decode(repeat('57',32),'hex'),'base64'),'ffcmapp.atestado.pa','fixture');
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.pa');
select vault.create_secret(encode(decode(repeat('58',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture')
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;

create function pg_temp.pa_asserir(condicao boolean, mensagem text) returns void language plpgsql as $$
begin
  if condicao is distinct from true then raise exception 'PRE_ANAMNESE: %',mensagem; end if;
end $$;

create function pg_temp.pa_id(n integer) returns uuid language sql immutable as $$
  select ('b5700000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.pa_cifra() returns jsonb language sql as $$
 select '{"formato":1,"key_id":"pa","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb
$$;

create function pg_temp.pa_assinar(e jsonb,acao text,ator uuid,sessao uuid) returns jsonb language plpgsql as $$
declare dados jsonb; mac text;
begin
  dados := jsonb_build_object('key_id','pa','usuario_id',ator,'session_id',sessao,'request_id',e->>'request_id',
    'operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds',
    'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(e::text,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
  mac := rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||dados::text,'UTF8'),
    decode(repeat('57',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
  return jsonb_build_object('entrada',e||jsonb_build_object('atestado',dados||jsonb_build_object('mac',mac)),
    'entrada_canonica',e::text,'dados_canonicos',dados::text);
end $$;

create function pg_temp.pa_ator(n integer,perfil text) returns void language plpgsql as $$
declare ator uuid := pg_temp.pa_id(n); sessao uuid := pg_temp.pa_id(n+100); concessao uuid := gen_random_uuid();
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
      values(concessao,pg_temp.pa_cifra(),md5(ator::text),perfil,'google_workspace','vinculada',
        ator,'g-'||ator,pg_temp.pa_cifra(),clock_timestamp());
    insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
      values(sessao,ator,concessao,1,'google_workspace');
  end if;
end $$;

create function pg_temp.pa_cm(n integer, caso integer, acao text, dados jsonb default '{}') returns jsonb
language plpgsql as $$
declare
  ator uuid := pg_temp.pa_id(n);
  sessao uuid := pg_temp.pa_id(n+100);
  entrada jsonb := jsonb_build_object('request_id',gen_random_uuid(),'acao',acao,
    'paciente_id',pg_temp.pa_id(caso)) || dados;
  transportador jsonb;
  saida jsonb;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated',
    'session_id',sessao,'amr',jsonb_build_array(jsonb_build_object('method',
      case when n = 5 then 'password' else 'oauth' end)))::text,true);
  transportador := pg_temp.pa_assinar(entrada,'pre_anamnese.'||acao,ator,sessao);
  set local role authenticated;
  saida := api.pre_anamnese_cm(transportador);
  reset role;
  return saida;
end $$;

create function pg_temp.pa_publica(acao text, dados jsonb) returns jsonb language plpgsql as $$
declare
  marcador constant uuid := '1f6509eb-b68f-49a1-aadf-14b72e2358f7';
  transportador jsonb := pg_temp.pa_assinar(
    jsonb_build_object('request_id',gen_random_uuid(),'acao',acao)||dados,
    'pre_anamnese.'||acao,marcador,marcador);
  saida jsonb;
begin
  perform set_config('request.jwt.claims','{}',true);
  set local role ffcmapp_vault_executor;
  saida := operacao.pre_anamnese_publica(transportador);
  reset role;
  return saida;
end $$;

select pg_temp.pa_ator(1,'profissional');
select pg_temp.pa_ator(2,'profissional');
select pg_temp.pa_ator(3,'profissional');
select pg_temp.pa_ator(4,'administrador');
select pg_temp.pa_ator(5,'familia');
select pg_temp.pa_ator(6,'financeiro');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
  values(pg_temp.pa_id(99),'lote-pa',pg_temp.pa_id(4));
insert into operacao.configuracao_lote_teste(lote_teste_id) values(pg_temp.pa_id(99)) on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,data_nascimento_cifrada,criado_por_usuario_id)
  select pg_temp.pa_id(n),pg_temp.pa_cifra(),
    case when n=11 then pg_temp.pa_cifra() end,pg_temp.pa_id(4) from unnest(array[11,12]) n;
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),pg_temp.pa_id(caso),pg_temp.pa_id(ator),pg_temp.pa_id(4),pg_temp.pa_cifra()
    from (values (11,1),(11,2),(12,3),(11,4),(11,5)) x(caso,ator);
with eventos as (
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  select gen_random_uuid(),pg_temp.pa_id(4),'fixture','acompanhamento_caso',pg_temp.pa_id(n),'permitido',gen_random_uuid()
    from unnest(array[11,12]) n returning id,objeto_id
)
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  select gen_random_uuid(),objeto_id,1,'ativo',
    case when objeto_id=pg_temp.pa_id(11) then pg_temp.pa_id(1) else pg_temp.pa_id(3) end,
    id,pg_temp.pa_id(4) from eventos;

do $$
declare
  link uuid := pg_temp.pa_id(21);
  caso uuid := pg_temp.pa_id(11);
  registro uuid := pg_temp.pa_id(31);
  assinatura jsonb;
  revisao jsonb;
  digest text := repeat('1',64);
  recebido jsonb;
  envio jsonb := jsonb_build_object('id',link,'paciente_id',caso,'digest',digest,
    'relato_cifrado',pg_temp.pa_cifra(),'destinatario','familia');
  adulto uuid := pg_temp.pa_id(24);
  emissao_adulto jsonb := jsonb_build_object('id',adulto,'digest',repeat('4',64),
    'autorizar',true,'nascimento_verificado',pg_temp.pa_cifra());
  relato_adulto jsonb := jsonb_build_object('id',adulto,'paciente_id',caso,'digest',repeat('4',64),
    'relato_cifrado',pg_temp.pa_cifra(),'destinatario','paciente');
  nega text;
  perfil integer;
begin
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'listar')->'links'='[]','lista vazia do CM');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'emitir',jsonb_build_object('id',link,'digest',digest))->>'id'=link::text,
    'titular vinculado emite');
  perform pg_temp.pa_asserir((select expira_em-emitido_em=interval '168 hours' from cadastro.pre_anamnese_link where id=link),
    'prazo de sete dias');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'emitir',jsonb_build_object('id',pg_temp.pa_id(22),'digest',repeat('2',64)))
    #>>'{erro,codigo}'='conflito','um link ativo por caso');
  -- 4 (Administradora) saiu da lista em 14/12/2026: ela opera a pré-anamnese de qualquer caso
  -- (prova em administrador_sem_vinculo_producao.sql). Profissional não titular, de outro caso,
  -- Família e Financeiro seguem recusados.
  foreach perfil in array array[2,3,5,6] loop
    foreach nega in array array['listar','ler','emitir','consultar_nascimento','emitir_paciente','revogar','revisar'] loop
      perform pg_temp.pa_asserir(pg_temp.pa_cm(perfil,11,nega,jsonb_build_object('id',link,'digest',digest))
        #>>'{erro,codigo}' in ('sem_permissao','nao_autenticado'), format('perfil %s operação %s',perfil,nega));
    end loop;
  end loop;
  perform pg_temp.pa_asserir(pg_temp.pa_cm(3,12,'ler',jsonb_build_object('id',link))#>>'{erro,codigo}'='nao_encontrado',
    'CM não lê um link de outro caso pelo id');
  perform pg_temp.pa_asserir(pg_temp.pa_publica('validar',jsonb_build_object('digest',digest))=
    jsonb_build_object('id',link,'paciente_id',caso,'destinatario','familia'),
    'identificação mínima para o servidor cifrar');
  perform pg_temp.pa_asserir(pg_temp.pa_publica('enviar',envio||jsonb_build_object('paciente_id',pg_temp.pa_id(12)))
    #>>'{erro,codigo}'='convite_indisponivel','token não autoriza outro caso');
  recebido := pg_temp.pa_publica('enviar',envio);
  perform pg_temp.pa_asserir(recebido='{"recebido":true}','recebimento');
  perform pg_temp.pa_asserir(pg_temp.pa_publica('enviar',envio)#>>'{erro,codigo}'='convite_indisponivel',
    'sem segundo envio');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'ler',jsonb_build_object('id',link))->'relato_cifrado'=pg_temp.pa_cifra(),
    'CM recebe o envelope');
  perform pg_temp.pa_asserir(not exists(select 1 from cadastro.anamnese_versao where paciente_id=caso),
    'envio nunca incorpora');
  assinatura := pg_temp.pa_assinar(jsonb_build_object('request_id',gen_random_uuid(),'registro_id',registro,
    'paciente_id',caso, 'versao_esperada',0,'chave_idempotencia',gen_random_uuid(),'digest_idempotencia',repeat('a',43),
    'aad',jsonb_build_object('tabela','cadastro.anamnese_versao','paciente_id',caso,'registro_id',registro,'versao',1,
      'campo','conteudo','formato',1),'conteudo',pg_temp.pa_cifra()),
    'api.gravar_anamnese',pg_temp.pa_id(1),pg_temp.pa_id(101));
  revisao := jsonb_build_object('id',link,'campo','identificacao','anamnese',assinatura);
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'revisar',revisao)->>'ok'='true','CM incorpora');
  perform pg_temp.pa_asserir((select campos_revisados=array['identificacao'] and relato_cifrado=pg_temp.pa_cifra()
    from cadastro.pre_anamnese_link where id=link),'original imutável na revisão');
  assinatura := pg_temp.pa_assinar((assinatura->'entrada')-'atestado'||jsonb_build_object(
    'request_id',gen_random_uuid(),'chave_idempotencia',gen_random_uuid()),
    'api.gravar_anamnese',pg_temp.pa_id(1),pg_temp.pa_id(101));
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'revisar',revisao||jsonb_build_object('campo','rotina','anamnese',assinatura))
    #>>'{erro,codigo}'='conflito',
    'versão conflitante não marca o campo');
  perform pg_temp.pa_asserir((select campos_revisados=array['identificacao'] from cadastro.pre_anamnese_link where id=link),
    'revisão em conflito não deixa metadado');
  perform pg_temp.pa_asserir((select count(*)=1 from auditoria.evento where tipo_objeto='pre_anamnese'
    and objeto_id=link and paciente_id=caso and acao='pre_anamnese.enviar' and resultado='permitido'
    and operador_restrito='pre_anamnese.link'),
    'auditoria de um envio');
  perform pg_temp.pa_asserir(exists(select 1 from auditoria.evento where tipo_objeto='pre_anamnese'
    and objeto_id=link and paciente_id=caso and acao='pre_anamnese.revisar' and resultado='permitido'
    and ator_usuario_id=pg_temp.pa_id(1)),
    'auditoria da revisão');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'emitir',jsonb_build_object('id',pg_temp.pa_id(22),'digest',repeat('2',64))) ? 'id',
    'nova emissão após receber');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'revogar',jsonb_build_object('id',pg_temp.pa_id(22)))->>'revogado'='true',
    'revogação pelo responsável');
  perform pg_temp.pa_asserir(pg_temp.pa_publica('validar',jsonb_build_object('digest',repeat('2',64)))#>>'{erro,codigo}'='convite_indisponivel',
    'revogado indisponível');
  insert into cadastro.pre_anamnese_link(id,paciente_id,emitido_por,emitido_em,expira_em,token_digest)
    values(pg_temp.pa_id(23),caso,pg_temp.pa_id(1),now()-interval '8 days',now()-interval '1 day',repeat('3',64));
  perform pg_temp.pa_asserir(pg_temp.pa_publica('validar',jsonb_build_object('digest',repeat('3',64)))#>>'{erro,codigo}'='convite_indisponivel',
    'expirado indisponível');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'consultar_nascimento')->'nascimento'=pg_temp.pa_cifra(),
    'CM recebe apenas envelope de nascimento pela RPC atestada');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'emitir_paciente',emissao_adulto-'autorizar')
    #>>'{erro,codigo}'='entrada_invalida','sem autorização explícita');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'emitir_paciente',emissao_adulto ||
    jsonb_build_object('nascimento_verificado',pg_temp.pa_cifra() || '{"key_id":"retrato-antigo"}'))
    #>>'{erro,codigo}'='entrada_invalida','nascimento mudou entre a leitura e a emissão');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(3,12,'emitir_paciente',emissao_adulto)
    #>>'{erro,codigo}'='entrada_invalida','nascimento ausente');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'emitir_paciente',emissao_adulto)
    ->>'destinatario'='paciente','titular autoriza o modo paciente');
  perform pg_temp.pa_asserir(exists(select 1 from auditoria.evento where paciente_id=caso
    and objeto_id=adulto and ator_usuario_id=pg_temp.pa_id(1)
    and acao='pre_anamnese.emitir_paciente' and resultado='permitido'),'autorização auditada');
  perform pg_temp.pa_asserir(pg_temp.pa_publica('enviar',relato_adulto ||
    '{"destinatario":"familia"}')#>>'{erro,codigo}'='convite_indisponivel',
    'o modo assinado precisa corresponder ao link');
  perform pg_temp.pa_asserir(pg_temp.pa_publica('enviar',relato_adulto)='{"recebido":true}',
    'relato do paciente recebido');
  perform pg_temp.pa_asserir(pg_temp.pa_publica('enviar',relato_adulto)
    #>>'{erro,codigo}'='convite_indisponivel','link do paciente admite um envio');
  insert into cadastro.pre_anamnese_link
    (id,paciente_id,emitido_por,emitido_em,expira_em,token_digest,recebido_em,relato_cifrado)
    values (pg_temp.pa_id(25),caso,pg_temp.pa_id(1),now()-interval '9 days',now()-interval '2 days',
      repeat('5',64),now()-interval '8 days',pg_temp.pa_cifra());
  perform pg_temp.pa_asserir(pg_temp.pa_publica('validar',jsonb_build_object('digest',repeat('5',64)))
    #>>'{erro,codigo}'='convite_indisponivel','link expirado não abre pelo público');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,'ler',jsonb_build_object('id',pg_temp.pa_id(25)))
    ->'relato_cifrado'=pg_temp.pa_cifra(),'original recebido e ainda não revisado sobrevive à expiração');
  perform pg_temp.pa_asserir(pg_temp.pa_cm(2,11,'ler',jsonb_build_object('id',pg_temp.pa_id(25)))
    #>>'{erro,codigo}'='sem_permissao','guarda do original mantém a alçada');
  update operacao.pre_anamnese_limite set janela=date_trunc('minute',clock_timestamp()),tentativas=120;
  perform pg_temp.pa_asserir(pg_temp.pa_publica('validar',jsonb_build_object('digest',digest))#>>'{erro,codigo}'='limite_excedido',
    'limite no banco');
  update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=pg_temp.pa_id(4),
    motivo_revogacao_cifrado=pg_temp.pa_cifra() where paciente_id=caso and usuario_id=pg_temp.pa_id(1);
  foreach nega in array array['listar','ler','emitir','consultar_nascimento','emitir_paciente','revogar','revisar'] loop
    perform pg_temp.pa_asserir(pg_temp.pa_cm(1,11,nega,jsonb_build_object('id',link,'digest',digest))
      #>>'{erro,codigo}'='sem_permissao', 'perdeu vínculo: '||nega);
  end loop;
  raise notice 'PRE_ANAMNESE_PERFIS_E_TRANSACOES_OK';
end $$;

do $$
declare papel text;
begin
  foreach papel in array array['anon','authenticated','service_role','ffcmapp_vault_executor'] loop
    perform pg_temp.pa_asserir(not has_table_privilege(papel,'cadastro.pre_anamnese_link','SELECT,INSERT,UPDATE,DELETE'),
      'tabela privada: '||papel);
    perform pg_temp.pa_asserir(not has_table_privilege(papel,'operacao.pre_anamnese_limite','SELECT,UPDATE'),
      'contador privado: '||papel);
    perform pg_temp.pa_asserir(has_function_privilege(papel,'operacao.pre_anamnese_publica(jsonb)','EXECUTE') =
      (papel='ffcmapp_vault_executor'), 'executor público restrito: '||papel);
    perform pg_temp.pa_asserir(has_function_privilege(papel,'api.pre_anamnese_cm(jsonb)','EXECUTE') =
      (papel='authenticated'), 'executor CM restrito: '||papel);
  end loop;
  perform set_config('request.jwt.claims','{}',true);
  set local role ffcmapp_vault_executor;
  perform pg_temp.pa_asserir(operacao.pre_anamnese_publica('{"entrada":{"acao":"validar"}}')
    #>>'{erro,codigo}'='convite_indisponivel','mesmo executor precisa de atestado');
  reset role;
  raise notice 'PRE_ANAMNESE_GRANTS_E_ATESTADO_OK';
end $$;
rollback;
