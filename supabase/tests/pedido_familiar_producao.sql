-- Matriz do item 117. Esquema restaurado, dados fictícios, sem chamadas externas.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir pedido_familiar_fixture.sql
\ir ../drafts/20261223121700_pedido_familiar_guarda.sql

do $$
declare papel text; tabela text; comando text; r jsonb; e jsonb; t jsonb; d jsonb; tipo text;
  caso uuid:='7f300000-0000-4000-8000-000000000001';
  interruptor text; n bigint;
begin
 foreach papel in array array['anon','authenticated','service_role'] loop
   foreach tabela in array array['pedido_familiar','recibo_familiar'] loop
     foreach comando in array array['select * from identidade.%I','insert into identidade.%I default values',
         'update identidade.%I set id=id','delete from identidade.%I'] loop
       begin
         perform set_config('role',papel,true);
         execute format(comando,tabela);
         raise exception 'ACESSO_DIRETO: % % %',papel,tabela,comando;
       exception when insufficient_privilege then reset role;
       end;
     end loop;
   end loop;
   if papel<>'authenticated' then
     begin
       perform set_config('role',papel,true);
       perform api.pedido_familiar('{}');
       raise exception 'RPC_EXPOSTA: %',papel;
     exception when insufficient_privilege then reset role;
     end;
   end if;
 end loop;
 -- A trava não pode alterar sequer a própria coluna autorizada.
 perform pg_temp.tf_claims('M');
 foreach comando in array array['update public.usuario set ativo=ativo',
   'update cadastro.paciente set versao=1',
   'update cadastro.acesso_paciente set revogada_em=revogada_em'] loop
   begin
     set local role ffcmapp_pedido_familiar_owner;
     execute comando;
     raise exception 'TRAVA_GRAVOU: %',comando;
   exception when insufficient_privilege then reset role;
   end;
 end loop;
 e:=pg_temp.pf_entrada(caso,'pedir',pg_temp.pf_dados(repeat('h',43)));
 foreach tipo in array array['ausente','mac','expirado','operacao','usuario_id','session_id','request_id'] loop
   t:=pg_temp.tf_assinar(e,'pedido_familiar.pedir');
   d:=(t#>'{entrada,atestado}')-'mac';
   if tipo='ausente' then t:=jsonb_build_object('entrada',e);
   elsif tipo='mac' then t:=jsonb_set(t,'{entrada,atestado,mac}',to_jsonb(repeat('A',43)));
   else
     -- MAC válido inclusive nos negativos de tempo e identidade.
     if tipo='operacao' then d:=d||'{"operacao":"pedido_familiar.aprovar"}'::jsonb;
     elsif tipo='expirado' then d:=d||jsonb_build_object('emitido_em',clock_timestamp()-interval '15 seconds',
       'expira_em',clock_timestamp()-interval '1 second');
     else d:=d||jsonb_build_object(tipo,gen_random_uuid()); end if;
     t:=jsonb_set(t,'{dados_canonicos}',to_jsonb(d::text));
     t:=jsonb_set(t,'{entrada,atestado}',d||jsonb_build_object('mac',
       rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||d::text,'UTF8'),
         decode(repeat('7f',32),'hex'),'sha256'),'base64'),'+/','-_'),'=')));
   end if;
   set local role authenticated;
   r:=api.pedido_familiar(t);
   reset role;
   perform pg_temp.pf_ok(r#>>'{erro,codigo}'='sem_permissao',tipo);
 end loop;
 select count(*) into n from auditoria.evento;
 foreach interruptor in array array['ffcm.portal_familia.ativo','ffcm.pedido_familiar.ativo','ffcm.convite_familiar.link_ativo'] loop
   update identidade.configuracao_sistema c set valor='false' where c.chave=interruptor;
   r:=pg_temp.pf_rpc('M',caso,'pedir',pg_temp.pf_dados(repeat('h',43)));
   perform pg_temp.pf_ok(r#>>'{erro,codigo}'='nao_encontrado',interruptor);
   update identidade.configuracao_sistema c set valor='true' where c.chave=interruptor;
 end loop;
 perform pg_temp.pf_ok((select count(*) from auditoria.evento)=n and not exists(select 1 from identidade.pedido_familiar)
   and not exists(select 1 from identidade.recibo_familiar),'efeito com chave desligada');
 raise notice 'PEDIDO_GRANTS_TRAVAS_ATESTADO_CHAVES_OK';
end $$;

savepoint limites;
do $$
declare
 caso uuid:='7f300000-0000-4000-8000-000000000001';
 outro uuid:='7f300000-0000-4000-8000-000000000002';
 r jsonb; anterior jsonb; decisao jsonb; antigo uuid; protocolo_antigo uuid;
begin
 perform pg_temp.pf_conceder('M',outro);
 perform pg_temp.pf_conceder('M5',outro);
 perform pg_temp.pf_preencher('M',1,5);
 anterior:=pg_temp.pf_rpc('M',caso,'recibos');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M',1)=anterior and jsonb_array_length(anterior->'itens')=5,'retomar quinta');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M',6,outro)#>>'{erro,codigo}'='limite_excedido','mesmo autor em outro caso');
 perform pg_temp.pf_preencher('M2',6,10);
 perform pg_temp.pf_preencher('M3',11,15);
 perform pg_temp.pf_preencher('M4',16,20);
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M',6)#>>'{erro,codigo}'='limite_excedido','novo recibo no teto individual');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M',1)=anterior,'retomar nos dois tetos');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M5',21)#>>'{erro,codigo}'='limite_excedido','vigésima primeira pendência');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M5',1)?'itens','outro autor sem consumir vaga do caso');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M5',21,outro)?'itens','outro caso livre');
 perform pg_temp.pf_ok((select count(*) from identidade.pedido_familiar where paciente_id=caso)=20
   and (select count(*) from identidade.recibo_familiar)=22,'tetos sem resíduos');
 r:=pg_temp.pf_rpc('A',caso,'fila');
 decisao:=jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}');
 perform pg_temp.pf_ok(pg_temp.pf_rpc('A',caso,'recusar',decisao)?'itens','liberar vaga');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M',1)?'itens','recusa libera ambos sem carência');
 r:=pg_temp.pf_rpc('C',caso,'fila');
 decisao:=jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}');
 perform pg_temp.pf_ok(pg_temp.pf_rpc('C',caso,'aprovar',decisao)?'itens','aprovação libera vaga');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M',22)?'itens','repor após aprovação');
 perform pg_temp.pf_ok((select count(*) from identidade.pedido_familiar where paciente_id=caso
   and estado='pendente')=20,'apenas abertas');
 -- No teto do caso, a saída do último autor libera as cinco vagas já no commit.
 perform pg_temp.pf_revogar('M3',caso);
 perform pg_temp.pf_ok((select count(*) from identidade.pedido_familiar where paciente_id=caso
   and estado='pendente')=15 and (select count(*) from auditoria.evento where paciente_id=caso
   and acao='pedido_familiar.encerrar_sem_vinculo' and resultado='permitido')=5,'baixa das cinco vagas');
 perform pg_temp.pf_conceder('M3',caso);
 perform pg_temp.pf_preencher('M3',11,15);
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M3',24,outro)#>>'{erro,codigo}'='sem_permissao'
   and pg_temp.pf_pedir('M5',24)#>>'{erro,codigo}'='limite_excedido','teto recomposto e caso isolado');
 -- A limpeza independe da chave de entrada. Reconcessão nunca recupera o protocolo.
 select p.id,r1.protocolo into strict antigo,protocolo_antigo from identidade.pedido_familiar p
   join identidade.recibo_familiar r1 on r1.pedido_id=p.id where p.paciente_id=outro;
 r:=pg_temp.pf_rpc('A',outro,'fila');
 decisao:=jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}');
 update identidade.configuracao_sistema set valor='false' where chave='ffcm.pedido_familiar.ativo';
 perform pg_temp.pf_revogar('M5',outro);
 perform pg_temp.pf_ok(not exists(select 1 from identidade.pedido_familiar where id=antigo)
   and not exists(select 1 from identidade.recibo_familiar where pedido_id=antigo)
   and not exists(select 1 from identidade.convite_familiar where id=antigo)
   and (select count(*) from auditoria.evento where objeto_id=antigo and paciente_id=outro
     and ator_usuario_id=pg_temp.pf_id('A') and tipo_objeto='pedido_familiar'
     and acao='pedido_familiar.encerrar_sem_vinculo' and resultado='permitido' and motivo_cifrado is null)=1,
     'somente auditoria de encerramento');
 update identidade.configuracao_sistema set valor='true' where chave='ffcm.pedido_familiar.ativo';
 perform pg_temp.pf_ok(pg_temp.pf_rpc('A',outro,'fila')->'itens'='[]'::jsonb
   and pg_temp.pf_negado(pg_temp.pf_rpc('A',outro,'aprovar',decisao)),'último autor revogado');
 perform pg_temp.pf_conceder('M5',outro);
 perform pg_temp.pf_ok(pg_temp.pf_rpc('M5',outro,'recibos')->'itens'='[]'::jsonb,'novo vínculo');
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M5',21,outro)?'itens','novo recibo');
 r:=pg_temp.pf_rpc('A',outro,'fila');
 perform pg_temp.pf_ok(r#>>'{itens,0,recibo_id}'<>decisao->>'recibo_id'
   and (select count(*) from identidade.pedido_familiar where paciente_id=outro)=1
   and exists(select 1 from identidade.pedido_familiar p join identidade.recibo_familiar rr on rr.pedido_id=p.id
     where p.paciente_id=outro and p.id<>antigo and rr.protocolo<>protocolo_antigo and p.estado='pendente'),
     'pedido e protocolo novos');
 raise notice 'PEDIDO_ULTIMO_VINCULO_REENTRADA_OK';
 raise notice 'PEDIDO_TETOS_REPETICAO_LIBERACAO_ORFAO_OK';
end $$;
rollback to limites;

-- Um convite independente ainda impede rollback depois da baixa do último recibo.
savepoint guarda_sem_recibo;
do $$
declare caso uuid:='7f300000-0000-4000-8000-000000000001'; fila jsonb;
begin
 perform pg_temp.pf_ok(pg_temp.pf_pedir('M',31)?'itens','preparar guarda');
 fila:=pg_temp.pf_rpc('A',caso,'fila');
 perform pg_temp.pf_ok(pg_temp.pf_rpc('A',caso,'aprovar',
   jsonb_build_object('recibo_id',fila#>>'{itens,0,recibo_id}'))?'itens','aprovar antes da guarda');
 perform pg_temp.pf_revogar('M',caso);
 perform pg_temp.pf_ok(not exists(select 1 from identidade.pedido_familiar)
   and not exists(select 1 from identidade.recibo_familiar),'nenhum dado operacional');
 begin
   perform pg_temp.pedido_guarda_reversao();
   raise exception 'REVERSAO_COM_CONVITE_SEM_RECIBO';
 exception when sqlstate 'P1171' then null;
 end;
 raise notice 'PEDIDO_GUARDA_CONVITE_SEM_RECIBO_OK';
end $$;
rollback to guarda_sem_recibo;

do $$
declare
  caso uuid:='7f300000-0000-4000-8000-000000000001';
  outro uuid:='7f300000-0000-4000-8000-000000000002';
  e jsonb:=pg_temp.pf_dados(repeat('x',43)); r jsonb; r2 jsonb; decisao jsonb;
  rot text; protocolo text; ev uuid:=gen_random_uuid(); anterior jsonb;
  ncontas bigint; nacessos bigint; convite uuid:=gen_random_uuid();
begin
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('M',outro,'pedir',e)),'caso alheio');
 perform pg_temp.pf_ok(pg_temp.pf_rpc('M',caso,'pedir',pg_temp.pf_dados(
   identidade.email_auth_hmac_nativo(pg_temp.pf_id('M'))))#>>'{erro,codigo}'='entrada_invalida','próprio endereço');
 perform pg_temp.pf_conceder('M',outro);
 foreach rot in array array['encerrado','transferido'] loop
   perform pg_temp.pf_retrato(outro,'S',rot);
   perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('M',outro,'pedir',e)),rot);
 end loop;
 perform pg_temp.pf_ok(not exists(select 1 from identidade.pedido_familiar),'pedido indevido');
 perform pg_temp.pf_retrato(outro,'S','ativo');
 r:=pg_temp.pf_rpc('M',caso,'pedir',e);
 protocolo:=r#>>'{itens,0,id}';
 perform pg_temp.pf_ok(jsonb_array_length(r->'itens')=1 and protocolo is not null
   and (r#>'{itens,0}')-array['id','criado_em','estado']='{}'::jsonb,'recibo mínimo');
 begin
   perform pg_temp.pedido_guarda_reversao();
   raise exception 'REVERSAO_COM_PEDIDO';
 exception when sqlstate 'P1172' then null;
 end;
 -- Mesmo o papel interno não pode excluir fora da revogação ou preparar
 -- convite com os dados corretos fora da transição para aprovado.
 set local role ffcmapp_pedido_baixa_owner;
 delete from identidade.recibo_familiar;
 if found then raise exception 'BAIXA_FORA_DO_GATILHO'; end if;
 reset role;
 perform pg_temp.tf_claims('A');
 begin
   set local role ffcmapp_pedido_familiar_owner;
   insert into identidade.convite_familiar(id,paciente_id,email_hmac,email_cifrado,motivo_cifrado,
     digest_entrada,criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,
     acesso_autorizado_em,motivo_acesso_cifrado,digest_autorizacao)
   select id,paciente_id,email_hmac,email_cifrado,motivo_cifrado,digest_entrada,auth_privado.uid(),
     acesso_id,auth_privado.uid(),clock_timestamp(),motivo_acesso,digest_autorizacao
     from identidade.pedido_familiar where id=(e->>'id')::uuid;
   raise exception 'CONVITE_FORA_DA_DECISAO';
 exception when insufficient_privilege then reset role;
 end;
 perform pg_temp.pf_ok(pg_temp.pf_rpc('M',caso,'pedir',pg_temp.pf_dados(repeat('x',43)))=r,'repetição F1');
 r2:=pg_temp.pf_rpc('M2',caso,'pedir',pg_temp.pf_dados(repeat('x',43)));
 perform pg_temp.pf_ok(r2#>>'{itens,0,id}'<>protocolo and jsonb_array_length(r2->'itens')=1
   and (select count(*) from identidade.pedido_familiar)=1 and (select count(*) from identidade.recibo_familiar)=2,
   'deduplicação F1/F2');
 r2:=pg_temp.pf_rpc('M',outro,'pedir',pg_temp.pf_dados(repeat('x',43)));
 perform pg_temp.pf_ok(r2#>>'{itens,0,id}'<>protocolo and jsonb_array_length(r2->'itens')=1
   and pg_temp.pf_rpc('M',caso,'recibos')=r,'isolamento de recibos');
 r:=pg_temp.pf_rpc('C',caso,'fila');
 perform pg_temp.pf_ok(jsonb_array_length(r->'itens')=1 and r#>>'{itens,0,recibo_id}'<>protocolo,'CM titular');
 decisao:=jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}');
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('A',outro,'aprovar',decisao)),'recibo cruzado');
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('A',caso,'aprovar',
   jsonb_build_object('recibo_id',protocolo))),'protocolo não decide');
 foreach rot in array array['P','S','M'] loop
   perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc(rot,caso,'fila'))
     and pg_temp.pf_negado(pg_temp.pf_rpc(rot,caso,'aprovar',decisao)),'perfil ou caso '||rot);
 end loop;
 perform pg_temp.pf_ok(pg_temp.pf_rpc('S',outro,'fila')?'itens','CM de B legítimo');
 perform pg_temp.pf_conceder('S',caso);
 insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values(ev,pg_temp.pf_id('A'),'fixture','substituicao_case_manager',caso,'permitido',gen_random_uuid());
 insert into cadastro.substituicao_case_manager(id,paciente_id,versao,responsavel_usuario_id,substituto_usuario_id,
   inicio,fim,motivo_cifrado,auditoria_id,registrada_por_usuario_id)
 values(gen_random_uuid(),caso,1,pg_temp.pf_id('C'),pg_temp.pf_id('S'),clock_timestamp()-interval '1 hour',
   clock_timestamp()+interval '1 hour',pg_temp.tf_env(),ev,pg_temp.pf_id('A'));
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('S',caso,'recusar',decisao)),'substituto');
 perform pg_temp.pf_retrato(caso,'S','ativo');
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('C',caso,'aprovar',decisao)),'troca titular');
 perform pg_temp.pf_retrato(caso,'C','ativo');
 perform pg_temp.pf_revogar('C',caso);
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('C',caso,'recusar',decisao)),'titular sem vínculo');
 perform pg_temp.pf_conceder('C',caso);
 update public.usuario set ativo=false where id=pg_temp.pf_id('C');
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('C',caso,'aprovar',decisao)),'decisor inativo');
 update public.usuario set ativo=true where id=pg_temp.pf_id('C');
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id=pg_temp.pf_id('A'),
   motivo_revogacao_cifrado=pg_temp.tf_env() where usuario_id=pg_temp.pf_id('S');
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('S',outro,'fila')),'sessão revogada');
 update public.usuario set ativo=false where id=pg_temp.pf_id('M');
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('A',caso,'aprovar',decisao)),'autor inativo');
 update public.usuario set ativo=true where id=pg_temp.pf_id('M');
 perform pg_temp.pf_revogar('M',caso);
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('M',caso,'pedir',pg_temp.pf_dados(repeat('m',43))))
   and pg_temp.pf_negado(pg_temp.pf_rpc('A',caso,'aprovar',decisao)),'revogação autor');
 perform pg_temp.pf_ok(exists(select 1 from identidade.pedido_familiar p where p.id=(e->>'id')::uuid
   and p.estado='pendente' and p.email_hmac=e->>'email_hmac')
   and (select count(*) from identidade.recibo_familiar where pedido_id=(e->>'id')::uuid)=1
   and not exists(select 1 from auditoria.evento where objeto_id=(e->>'id')::uuid
     and acao='pedido_familiar.encerrar_sem_vinculo'),'segundo autor mantém a pendência');
 perform pg_temp.pf_conceder('M',caso);
 perform pg_temp.pf_ok(pg_temp.pf_negado(pg_temp.pf_rpc('A',caso,'aprovar',decisao))
   and pg_temp.pf_rpc('M',caso,'recibos')->'itens'='[]'::jsonb,'reconcessão não recupera recibo');
 select count(*) into ncontas from auth.users;
 select count(*) into nacessos from cadastro.acesso_paciente;
 r:=pg_temp.pf_rpc('A',caso,'fila');
 perform pg_temp.pf_ok(r#>>'{itens,0,recibo_id}'<>decisao->>'recibo_id','outro autor vigente');
 r:=pg_temp.pf_rpc('A',caso,'recusar',jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}'));
 perform pg_temp.pf_ok(r->'itens'='[]'::jsonb and (select count(*) from auth.users)=ncontas
   and (select count(*) from cadastro.acesso_paciente)=nacessos and not exists(select 1 from identidade.convite_familiar)
   and pg_temp.pf_rpc('M2',caso,'recibos')#>>'{itens,0,estado}'='recusado','recusa sem efeitos');
 perform pg_temp.pf_ok((select jsonb_strip_nulls(to_jsonb(p)) from identidade.pedido_familiar p
    where p.id=(e->>'id')::uuid)=jsonb_build_object('id',e->>'id','paciente_id',caso,'estado','recusado'),
    'recusa sem endereço ou derivados');
 raise notice 'PEDIDO_RECIBOS_ALCADAS_REVOGACAO_RECUSA_OK';

 -- Convite administrativo prévio: preservar a linha inteira, sem marcar o pedido aprovado.
 insert into identidade.convite_familiar(id,paciente_id,email_hmac,digest_entrada,email_cifrado,motivo_cifrado,criado_por_usuario_id)
 values(convite,caso,repeat('p',43),'fixture',pg_temp.tf_env(),pg_temp.tf_env(),pg_temp.pf_id('A'));
 select to_jsonb(c) into anterior from identidade.convite_familiar c where c.id=convite;
 perform pg_temp.pf_ok(pg_temp.pf_rpc('M',caso,'pedir',pg_temp.pf_dados(repeat('p',43)))?'itens','pedir conflito');
 r:=pg_temp.pf_rpc('A',caso,'fila');
 decisao:=jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}');
 perform pg_temp.pf_ok(pg_temp.pf_rpc('A',caso,'aprovar',decisao)#>>'{erro,codigo}'='conflito_versao'
   and exists(select 1 from identidade.pedido_familiar where email_hmac=repeat('p',43) and estado='pendente')
   and (select to_jsonb(c) from identidade.convite_familiar c where c.id=convite)=anterior,'conflito preserva convite');
 perform pg_temp.pf_ok(pg_temp.pf_rpc('A',caso,'recusar',decisao)?'itens','recusa após conflito');
 r:=pg_temp.pf_rpc('A',outro,'fila');
 decisao:=jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}');
 perform pg_temp.pf_ok(pg_temp.pf_rpc('A',outro,'aprovar',decisao)?'itens','administradora sem vínculo');
 perform pg_temp.pf_ok(exists(select 1 from identidade.convite_familiar where paciente_id=outro
   and acesso_autorizado_por=pg_temp.pf_id('A')),'convite administrativo');
 begin
   perform pg_temp.pedido_guarda_reversao();
   raise exception 'REVERSAO_COM_CONVITE';
 exception when sqlstate 'P1171' then null;
 end;
 raise notice 'PEDIDO_CONFLITO_ADMIN_GUARDAS_OK';
end $$;

-- Aprovação de C. Reutilizar reserva, link e materialização reais com conta existente.
do $$
declare
 caso uuid:='7f300000-0000-4000-8000-000000000001';
 destino uuid:=pg_temp.pf_id('D'); tentativa uuid:=gen_random_uuid();
 req_antes_aceite uuid:=gen_random_uuid();
 h text:=identidade.email_auth_hmac_nativo(destino); e jsonb:=pg_temp.pf_dados(h);
 convite uuid:=(e->>'id')::uuid; acesso uuid:=(e->>'acesso_id')::uuid;
 r jsonb; t jsonb; base jsonb; vincular jsonb; digest text:=repeat('b',64);
begin
 perform pg_temp.pf_ok(pg_temp.pf_rpc('M',caso,'pedir',e)?'itens','pedir para D');
 r:=pg_temp.pf_rpc('C',caso,'fila');
 r:=pg_temp.pf_rpc('C',caso,'aprovar',jsonb_build_object('recibo_id',r#>>'{itens,0,recibo_id}'));
 perform pg_temp.pf_ok(r->'itens'='[]'::jsonb and exists(select 1 from identidade.convite_familiar c where c.id=convite
   and c.paciente_id=caso and c.acesso_preautorizado_id=acesso and c.acesso_autorizado_por=pg_temp.pf_id('C'))
   and not exists(select 1 from cadastro.acesso_paciente where usuario_id=destino),'aprovação sem vínculo');
 perform pg_temp.pf_ok((select jsonb_strip_nulls(to_jsonb(p)) from identidade.pedido_familiar p where p.id=convite)
   =jsonb_build_object('id',convite,'paciente_id',caso,'estado','aprovado')
   and pg_temp.pf_rpc('M',caso,'recibos')#>>'{itens,0,estado}'='aprovado','aprovação minimizada');
 -- Perder o autor não cancela o convite aprovado.
 perform pg_temp.pf_revogar('M',caso);
 perform pg_temp.pf_ok(not exists(select 1 from identidade.pedido_familiar where id=convite)
   and not exists(select 1 from identidade.recibo_familiar where pedido_id=convite)
   and not exists(select 1 from auditoria.evento where objeto_id=convite and acao='pedido_familiar.encerrar_sem_vinculo')
   and exists(select 1 from identidade.convite_familiar c where c.id=convite and c.acesso_preautorizado_id=acesso
     and c.email_hmac=h and c.email_cifrado=e->'email_cifrado' and c.estado='pendente'),'convite independente');
 raise notice 'PEDIDO_RETENCAO_MINIMA_OK';
 base:=jsonb_build_object('convite_id',convite,'tentativa_id',tentativa);
 perform pg_temp.tf_claims('C');
 t:=pg_temp.tf_assinar(base||jsonb_build_object('request_id',gen_random_uuid(),'acao','reservar'),'api.reenvio_familiar');
 begin
   set local role authenticated;
   perform api.reenvio_familiar_privado(t);
   raise exception 'CM_RESERVOU';
 exception when insufficient_privilege then
   reset role;
   if sqlerrm<>'SEM_PERMISSAO' then raise; end if;
 end;
 perform pg_temp.tf_claims('A');
 t:=pg_temp.tf_assinar(base||jsonb_build_object('request_id',gen_random_uuid(),'acao','reservar'),'api.reenvio_familiar');
 set local role authenticated;
 r:=api.reenvio_familiar_privado(t);
 reset role;
 perform pg_temp.pf_ok(r->>'ok'='true','reserva administrativa');
 vincular:=base||jsonb_build_object('acao','vincular','email','d@example.test','email_hmac',h,
   'usuario_id',destino,'modo','existente','expira_em',clock_timestamp()+interval '30 minutes',
   'digest',digest,'prova','{"formato":1,"nonce":"nnnnnnnnnnnnnnnn","ciphertext":"cccccccccccccccccccccccc"}'::jsonb);
 perform pg_temp.tf_claims('C');
 t:=pg_temp.tf_assinar(vincular||jsonb_build_object('request_id',gen_random_uuid()),'api.convite_familiar_link');
 set local role authenticated;
 r:=api.convite_familiar_link_privado(t);
 reset role;
 perform pg_temp.pf_ok(r->>'codigo'='sem_permissao' and not exists(
   select 1 from identidade.convite_familiar_link where convite_id=convite),'CM não vincula link');
 perform pg_temp.tf_claims('A');
 t:=pg_temp.tf_assinar(vincular||jsonb_build_object('request_id',gen_random_uuid()),'api.convite_familiar_link');
 set local role authenticated;
 r:=api.convite_familiar_link_privado(t);
 reset role;
 perform pg_temp.pf_ok(r->>'ok'='true','vincular link');
 t:=pg_temp.tf_assinar(base||jsonb_build_object('request_id',gen_random_uuid(),'acao','concluir','enviado',true),
   'api.reenvio_familiar');
 set local role authenticated;
 r:=api.reenvio_familiar_privado(t);
 reset role;
 perform pg_temp.pf_ok(r->>'ok'='true','conclusão local sem envio');
 perform set_config('request.jwt.claims','',true);
 set local role ffcmapp_vault_executor;
 r:=identidade.resgatar_link_convite_familiar(digest,gen_random_uuid());
 reset role;
 perform pg_temp.pf_ok(r->>'convite_id'=convite::text,'resgate');
 perform pg_temp.tf_claims('D');
 set local role authenticated;
 r:=api.materializar_acesso_familiar_nativa(req_antes_aceite);
 reset role;
 perform pg_temp.pf_ok(not exists(select 1 from cadastro.acesso_paciente a
   where a.usuario_id=destino or a.id=acesso),'vínculo criado antes do aceite');
 perform pg_temp.pf_ok(r=jsonb_build_object('ok',false,'request_id',req_antes_aceite),
   'retorno inesperado da materialização antes do aceite');
 perform pg_temp.pf_ok(exists(select 1 from auditoria.evento ev where ev.request_id=req_antes_aceite
   and ev.acao='materializar_acesso_familiar' and ev.tipo_objeto='convite_familiar'
   and ev.ator_usuario_id=destino and ev.objeto_id is null and ev.resultado='negado'),
   'negativa de materialização sem auditoria antes do aceite');
 t:=pg_temp.tf_assinar(base||jsonb_build_object('request_id',gen_random_uuid(),'tipo','password','email_hmac',h),
   'api.ativar_convite_familiar');
 set local role authenticated;
 r:=api.ativar_convite_familiar_privado(t);
 reset role;
 perform pg_temp.pf_ok(r->>'ok'='true' and r->>'paciente_id'=caso::text and not exists(
   select 1 from cadastro.acesso_paciente where usuario_id=destino),'ativação separada');
 set local role authenticated;
 r:=api.materializar_acesso_familiar_nativa(gen_random_uuid());
 reset role;
 perform pg_temp.pf_ok(r->>'materializados'='1' and (select count(*) from cadastro.acesso_paciente where usuario_id=destino)=1
   and exists(select 1 from cadastro.acesso_paciente a where a.id=acesso and a.paciente_id=caso
     and a.usuario_id=destino and a.concedido_por_usuario_id=pg_temp.pf_id('C')),'caso e decisor no aceite');
 set local role authenticated;
 r:=api.materializar_acesso_familiar_nativa(gen_random_uuid());
 reset role;
 perform pg_temp.pf_ok(r->>'materializados'='0','materialização única');
 perform set_config('request.jwt.claims','',true);
 set local role ffcmapp_vault_executor;
 r:=identidade.resgatar_link_convite_familiar(digest,gen_random_uuid());
 reset role;
 perform pg_temp.pf_ok(r is null,'link usado');
 perform pg_temp.pf_ok((select count(*) from auditoria.evento where acao='pedido_familiar.aprovar'
   and objeto_id=convite and paciente_id=caso and ator_usuario_id=pg_temp.pf_id('C') and resultado='permitido')=1
   and exists(select 1 from auditoria.evento where acao='pedido_familiar.recusar' and resultado='negado'
     and ator_usuario_id=pg_temp.pf_id('S'))
   and not exists(select 1 from auditoria.evento a where tipo_objeto='pedido_familiar' and (
     (resultado='negado' and (objeto_id is not null or paciente_id is not null))
     or position('@' in a::text)>0 or position(h in a::text)>0 or position(repeat('k',43) in a::text)>0
     or position(repeat('z',43) in a::text)>0)),'auditoria mínima');
 raise notice 'PEDIDO_CM_LINK_ACEITE_AUDITORIA_OK';
end $$;
rollback;
