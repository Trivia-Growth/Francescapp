\set ON_ERROR_STOP on
\c - supabase_admin
begin;

-- Ensaio do esquema restaurado, com dois casos e apenas um vínculo de profissional.
insert into identidade.configuracao_auth_nativo(dominio_workspace, google_unico_oauth_confirmado)
values ('d5.example.test', true)
on conflict (singleton) do update set
 dominio_workspace=excluded.dominio_workspace,
 google_unico_oauth_confirmado=excluded.google_unico_oauth_confirmado;
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
values (gen_random_uuid(),'ffcm.turno.ativo','true','booleano','Prova D5','servidor')
on conflict (chave) do update set valor=excluded.valor;
select vault.create_secret(encode(decode(repeat('d5',32),'hex'),'base64'),
 'ffcmapp.atestado.prova-d5','Prova local D5');
insert into identidade.referencias_atestado_vault(referencia) values ('ffcmapp.atestado.prova-d5');

create temporary table atores_d5 (id uuid, sid uuid, cid uuid, perfil text);
insert into atores_d5 values
 ('d5000000-0000-4000-8000-000000000001','d5100000-0000-4000-8000-000000000001',
  'd5200000-0000-4000-8000-000000000001','administrador'),
 ('d5000000-0000-4000-8000-000000000002','d5100000-0000-4000-8000-000000000002',
  'd5200000-0000-4000-8000-000000000002','profissional');
create temporary table casos_d5 (id uuid);
insert into casos_d5 values ('d5300000-0000-4000-8000-000000000001'), ('d5300000-0000-4000-8000-000000000002');
-- Também submete o identificador de um caso ausente, sem inseri-lo no cadastro.


insert into auth.users(id,email_confirmed_at) select id, now() from atores_d5;
insert into auth.sessions(id,user_id) select sid,id from atores_d5;
insert into auth.identities(user_id,provider,provider_id,identity_data)
select id,'google',id::text,jsonb_build_object('sub',id,'email_verified',true,
 'custom_claims',jsonb_build_object('hd','d5.example.test')) from atores_d5;
insert into public.usuario(id,perfil) select id,perfil from atores_d5;
insert into identidade.concessao_equipe
 (id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
select cid,envelope,cid::text,perfil,'google_workspace','vinculada',id,id::text,envelope,
 now()-interval '1 minute',now()
from atores_d5 cross join (values ('{"formato":1,"key_id":"prova","nonce":"n","ciphertext":"c","tag":"t"}'::jsonb)) f(envelope);
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
select sid,id,cid,1,'google_workspace' from atores_d5;

set local session_replication_role = replica;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id)
select id,'{"formato":1,"key_id":"prova","nonce":"n","ciphertext":"c","tag":"t"}',
 'd5000000-0000-4000-8000-000000000001' from casos_d5;
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
values (gen_random_uuid(),'d5300000-0000-4000-8000-000000000001','d5000000-0000-4000-8000-000000000002',
 'd5000000-0000-4000-8000-000000000001','{"formato":1,"key_id":"prova","nonce":"n","ciphertext":"c","tag":"t"}');
insert into cadastro.turno(id,paciente_id,profissional_usuario_id,parametros)
values ('d5700000-0000-4000-8000-000000000001','d5300000-0000-4000-8000-000000000001',
 'd5000000-0000-4000-8000-000000000002','{}');
insert into cadastro.turno_plantao_pendencia_versao(id,registro_id,versao,paciente_id,turno_id,
 conteudo,fonte,visibilidade,situacao,declarado_por_usuario_id,autor_usuario_id)
values (gen_random_uuid(),'d5600000-0000-4000-8000-000000000001',1,
 'd5300000-0000-4000-8000-000000000001','d5700000-0000-4000-8000-000000000001',
 '{"formato":1,"key_id":"prova","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}',
 'observacao_direta','interna','aberta','d5000000-0000-4000-8000-000000000002','d5000000-0000-4000-8000-000000000002');
set local session_replication_role = origin;
insert into cadastro.turno_catalogo_medida(tipo,classe,unidade)
values ('temperatura','afericao','°C') on conflict (tipo) do nothing;

create function pg_temp.assinar_d5(e jsonb, acao text, ator uuid, sid uuid) returns jsonb
language plpgsql as $$
declare
 entrada text := e::text;
 dados jsonb;
 mac text;
begin
 dados := jsonb_build_object('key_id','prova-d5','usuario_id',ator,'session_id',sid,
  'request_id',e->'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second',
  'expira_em',clock_timestamp()+interval '20 seconds',
  'digest_entrada',translate(rtrim(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'='),'+/','-_'));
 mac := translate(rtrim(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||dados::text,'UTF8'),
  decode(repeat('d5',32),'hex'),'sha256'),'base64'),'='),'+/','-_');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',dados||jsonb_build_object('mac',mac)),
  'entrada_canonica',entrada,'dados_canonicos',dados::text);
end $$;

do $$
declare
 ator record;
 caso uuid;
 pedido record;
 req uuid;
 entrada jsonb;
 transporte jsonb;
 resposta jsonb;
 permitido boolean;
 edicao_esperada jsonb;
 primeiro_caso constant uuid := 'd5300000-0000-4000-8000-000000000001';
 ausente constant uuid := 'd5300000-0000-4000-8000-000000000003';
 revogada boolean;
 papel text;
 tabela text;
begin
 foreach revogada in array array[false,true] loop
  for ator in select * from atores_d5 loop
   perform set_config('request.jwt.claims',jsonb_build_object('sub',ator.id,'session_id',ator.sid,
    'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
   for caso in select id from casos_d5 union all select ausente loop
    for pedido in select * from (values
     ('anamnese_privada','api.ler_anamnese','{}'::jsonb,true),
     ('consultar_historico_anamnese_privado','api.ler_anamnese','{"antes_versao":2}',false),
     ('turno_grupo3_privado','api.consultar_escala_turno','{}',true),
     ('ficha_plantao_privado','api.consultar_ficha_plantao','{}',true),
     ('turno_execucao','api.consultar_catalogo_turno','{}',true),
     ('turno_grupo3_privado','api.criar_escala_turno',
      '{"escala_id":"d5500000-0000-4000-8000-000000000001","profissional_previsto_usuario_id":"d5000000-0000-4000-8000-000000000002",
        "inicio_previsto":"2026-12-05T09:00:00-03","fim_previsto":"2026-12-05T13:00:00-03","chave_idempotencia":"d5-escala"}',false),
     ('turno_execucao','api.configurar_catalogo_turno','{"tipo":"temperatura","ativo":false}',false),
     ('ficha_plantao_privado','api.consultar_ficha_plantao','{"turno_id":null}',false),
     ('ficha_plantao_privado','api.resolver_pendencia_plantao',
      '{"registro_id":"d5600000-0000-4000-8000-000000000001","id":"d5600000-0000-4000-8000-000000000002",
        "versao_esperada":1,"chave_idempotencia":"d5-pendencia"}',false),
     ('turno_execucao','api.consultar_concessoes_medicacao_turno','{}',false),
     ('anamnese_privada','api.gravar_anamnese','{}',false)
    ) operacoes(rpc,acao,campos,d5) loop
     if pedido.rpc = 'consultar_historico_anamnese_privado' then
      -- O privilégio de executar o wrapper não dá ao administrador sem vínculo a alçada D5.
      permitido := ator.perfil = 'profissional' and caso = primeiro_caso and not revogada;
     else
      if not pedido.d5 and ator.perfil <> 'administrador' then continue; end if;
      permitido := pedido.d5 and caso <> ausente and
       (ator.perfil = 'administrador' or (caso = primeiro_caso and not revogada));
     end if;
     req := gen_random_uuid();
     entrada := pedido.campos || jsonb_build_object('paciente_id',caso,'request_id',req);
     if pedido.acao in ('api.criar_escala_turno','api.resolver_pendencia_plantao') then
      entrada := entrada || jsonb_build_object('digest_idempotencia',repeat('a',43));
     end if;
     if pedido.acao = 'api.resolver_pendencia_plantao' then
      entrada := entrada || jsonb_build_object('motivo',
       '{"formato":1,"key_id":"prova","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb,
       'aad',jsonb_build_object('tabela','cadastro.turno_plantao_pendencia_versao','registro_id',entrada->'id','campo','motivo','formato',1));
     end if;
     transporte := pg_temp.assinar_d5(entrada,pedido.acao,ator.id,ator.sid);
     set local role authenticated;
     execute format('select api.%I($1)',pedido.rpc) into resposta using transporte;
     reset role;
     if (resposta->'ok') is distinct from to_jsonb(permitido)
      or (not permitido and (resposta ? 'dados' or resposta#>>'{erro,codigo}' is distinct from 'sem_permissao')) then
       raise exception 'D5_AUTORIZACAO: %, %, %, %', pedido.acao, ator.perfil, caso, resposta;
     end if;
     edicao_esperada := case when ator.perfil = 'administrador' then 'false'::jsonb end;
     if permitido and pedido.rpc = 'anamnese_privada'
      and resposta->'pode_editar' is distinct from edicao_esperada then
       raise exception 'D5_ANAMNESE_EDICAO';
     end if;
     if permitido and pedido.acao = 'api.consultar_escala_turno'
      and resposta#>'{dados,pode_gerir}' is distinct from 'false'::jsonb then
       raise exception 'D5_ESCALA_GESTAO';
     end if;
     if caso <> ausente and (select count(*) from auditoria.evento where request_id=req and ator_usuario_id=ator.id
       and objeto_id=caso and tipo_objeto='paciente' and acao=pedido.acao and instante is not null
       and resultado=case when permitido then 'permitido' else 'negado' end) <> 1 then
       raise exception 'D5_AUDITORIA: %, %',pedido.acao,ator.perfil;
     end if;
    end loop;
   end loop;
  end loop;
  if not revogada then
   update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
    revogado_por_usuario_id='d5000000-0000-4000-8000-000000000001',
    motivo_revogacao_cifrado=motivo_concessao_cifrado where paciente_id=primeiro_caso;
  end if;
 end loop;

 -- Administradora ativa em caso existente, sem transporte atestado.
 select * into ator from atores_d5 where perfil = 'administrador';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ator.id,'session_id',ator.sid,
  'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 entrada := jsonb_build_object('paciente_id',primeiro_caso,'request_id',gen_random_uuid());
 foreach papel in array array['anamnese_privada','consultar_historico_anamnese_privado',
  'turno_grupo3_privado','ficha_plantao_privado','turno_execucao'] loop
  begin
   set local role authenticated;
   execute format('select api.%I($1)',papel) into resposta using jsonb_build_object('entrada',entrada);
   reset role;
   if resposta->'ok' is distinct from 'false'::jsonb or resposta ? 'dados' then
    raise exception 'D5_SEM_ATESTADO: %', papel;
   end if;
  exception when insufficient_privilege then
   reset role;
  end;
 end loop;

 foreach papel in array array['anon','authenticated','service_role'] loop
  foreach tabela in array array['anamnese_versao','turno_escala_versao','turno_plantao_pendencia_versao','turno_catalogo_medida'] loop
   if not (select relrowsecurity from pg_class where oid=to_regclass('cadastro.'||tabela))
    or has_any_column_privilege(papel,'cadastro.'||tabela,'SELECT') then
    raise exception 'D5_LEITURA_DIRETA: %, %',papel,tabela;
   end if;
  end loop;
  if has_function_privilege(papel,'operacao.autorizar_execucao_turno(jsonb,text[])','EXECUTE')
   or has_function_privilege(papel,'api.anamnese_operacao_privada(jsonb)','EXECUTE')
   or has_function_privilege(papel,'api.historico_anamnese_privada(jsonb)','EXECUTE')
   or has_function_privilege(papel,'api.historico_anamnese_operacao_privada(jsonb)','EXECUTE')
   or (papel <> 'authenticated' and (
    has_function_privilege(papel,'api.anamnese_privada(jsonb)','EXECUTE')
    or has_function_privilege(papel,'api.consultar_historico_anamnese_privado(jsonb)','EXECUTE')
    or has_function_privilege(papel,'api.turno_grupo3_privado(jsonb)','EXECUTE')
    or has_function_privilege(papel,'api.ficha_plantao_privado(jsonb)','EXECUTE')
    or has_function_privilege(papel,'api.turno_execucao(jsonb)','EXECUTE')
   )) then
   raise exception 'D5_EXECUCAO_DIRETA: %',papel;
  end if;
 end loop;
 if not (select ativo from cadastro.turno_catalogo_medida where tipo='temperatura') then
  raise exception 'D5_CATALOGO_ALTERADO';
 end if;
 -- A concessão administrativa vigente não depende da exceção D5 e pode manter seus controles.
 set local session_replication_role = replica;
 insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 values (gen_random_uuid(),primeiro_caso,ator.id,ator.id,
  '{"formato":1,"key_id":"prova","nonce":"n","ciphertext":"c","tag":"t"}');
 set local session_replication_role = origin;
 entrada := jsonb_build_object('paciente_id',primeiro_caso,'request_id',gen_random_uuid());
 transporte := pg_temp.assinar_d5(entrada,'api.ler_anamnese',ator.id,ator.sid);
 set local role authenticated;
 select api.anamnese_privada(transporte) into resposta;
 reset role;
 if resposta->>'ok' is distinct from 'true' or resposta ? 'pode_editar' then
  raise exception 'D5_CONTRATO_ADMIN_VINCULADA';
 end if;
 entrada := jsonb_build_object('paciente_id',primeiro_caso,'request_id',gen_random_uuid());
 transporte := pg_temp.assinar_d5(entrada,'api.ler_anamnese',ator.id,ator.sid);
 set local role authenticated;
 select api.consultar_historico_anamnese_privado(transporte) into resposta;
 reset role;
 if resposta->>'ok' is distinct from 'true' then
  raise exception 'HISTORICO_ADMIN_VINCULADA';
 end if;
 if (select count(*) from cadastro.turno_plantao_pendencia_versao
  where registro_id='d5600000-0000-4000-8000-000000000001' and situacao='aberta') <> 1 then
  raise exception 'D5_PENDENCIA_ALTERADA';
 end if;
 raise notice 'D5_LEITURAS_AUDITORIA_E_RLS_OK';
end $$;
rollback;
