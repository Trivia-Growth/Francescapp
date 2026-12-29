-- [TESTE] Somente sobre a referência de produção em banco descartável, pelo runner da 2A
-- (exige a sentinela de clone). Fora do glob *_producao.sql de propósito: o ensaio geral
-- `verificar:base-producao` não cria a sentinela.
\set ON_ERROR_STOP on
\c - supabase_admin
select cadastro_relato_portal_bancada.exigir_clone();
begin;
\ir tela_ficha_fixture.sql

insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
  values(gen_random_uuid(),'ffcm.anamnese.ativa','true','booleano','[TESTE] Anamnese','servidor')
  on conflict (chave) do update set valor='true';
-- A migration cria a retenção desligada; a família só alcança o rascunho com ela ligada.
do $$ begin
  if not exists (select 1 from identidade.configuracao_sistema
    where chave='ffcm.cadastro_relato_portal.retencao_ativa' and valor='false'::jsonb) then
    raise exception 'CADASTRO_RELATO_PORTAL: retenção deveria nascer desligada';
  end if;
end $$;
update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';

insert into tf_ator values
 ('M2','7f000000-0000-4000-8000-0000000000e2','7f100000-0000-4000-8000-0000000000e2','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo='M2';
insert into auth.sessions(id,user_id) select sid,id from tf_ator where rotulo='M2';
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo='M2';
insert into identidade.sessao(session_id,usuario_id,metodo)
  select sid,id,'familia' from tf_ator where rotulo='M2';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',id,
    '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo='M2';

-- M3: família com conta gerenciada (Google Workspace, perfil família), sem sessão dedicada.
insert into tf_ator values
 ('M3','7f000000-0000-4000-8000-0000000000e4','7f100000-0000-4000-8000-0000000000e4','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo='M3';
insert into auth.sessions(id,user_id) select sid,id from tf_ator where rotulo='M3';
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo='M3';
insert into auth.identities(provider_id,user_id,identity_data,provider)
  select 'g-'||id,id,jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,
    'custom_claims',jsonb_build_object('hd','example.test')),'google' from tf_ator where rotulo='M3';
insert into identidade.sessao(session_id,usuario_id,metodo)
  select sid,id,'google_workspace' from tf_ator where rotulo='M3';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',id,
    '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo='M3';
-- O HMAC do e-mail Google é calculado como na admissão, com as claims da própria conta.
select set_config('request.jwt.claims',jsonb_build_object('sub',id,'role','authenticated','session_id',sid,
  'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true) from tf_ator where rotulo='M3';
insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,
    email_hmac,funcao,metodo,estado,subject_google,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  select gen_random_uuid(),id,pg_temp.tf_env(),pg_temp.tf_env(),pg_temp.tf_env(),
    identidade.email_google_hmac_nativo(),'familia','google_workspace','ativo','g-'||id,
    '7f000000-0000-4000-8000-00000000000a','fixture-crp-m3',repeat('a',43)
  from tf_ator where rotulo='M3';

create function pg_temp.crp_afirmar(condicao boolean, mensagem text) returns void language plpgsql as $$
begin
  if condicao is distinct from true then raise exception 'CADASTRO_RELATO_PORTAL: %',mensagem; end if;
end $$;

create function pg_temp.crp_pedir(perfil text, caso uuid, acao text, extra jsonb default '{}', com_password boolean default true)
returns jsonb language plpgsql as $$
declare transporte jsonb; resposta jsonb; vinculo uuid;
begin
  perform pg_temp.tf_claims(perfil);
  if not com_password then
    perform set_config('request.jwt.claims', (auth.jwt() || '{"amr":[{"method":"oauth"}]}'::jsonb)::text,true);
  end if;
  if acao in ('salvar','enviar') and not (extra ? 'vinculo_id') then
    select a.id into vinculo from cadastro.acesso_paciente a
      join tf_ator t on t.id=a.usuario_id where t.rotulo=crp_pedir.perfil and a.paciente_id=caso and a.revogada_em is null;
    extra := extra || jsonb_build_object('vinculo_id',coalesce(vinculo, '00000000-0000-4000-8000-000000000000'::uuid));
  end if;
  transporte := pg_temp.tf_assinar(jsonb_build_object(
    'request_id',gen_random_uuid(),'paciente_id',caso,'acao',acao
  ) || extra, 'cadastro_relato_portal.' || acao);
  set local role authenticated;
  resposta := api.cadastro_relato_portal(transporte);
  reset role;
  return resposta;
end $$;

do $$
declare
  caso uuid := '7f300000-0000-4000-8000-000000000001';
  outro uuid := '7f300000-0000-4000-8000-000000000002';
  ator uuid := (select id from tf_ator where rotulo='M');
  admin uuid := (select id from tf_ator where rotulo='A');
  vinculado uuid := (select id from tf_ator where rotulo='P');
  relato uuid := gen_random_uuid();
  original_outro_caso uuid := gen_random_uuid();
  nova_sessao uuid := gen_random_uuid();
  sessao_original uuid := (select sid from tf_ator where rotulo='M');
  familia2 uuid := (select id from tf_ator where rotulo='M2');
  titular uuid := (select id from tf_ator where rotulo='C');
  rascunho_m2 uuid := gen_random_uuid();
  anterior_m2 uuid;
  snapshot_m2 jsonb;
  consulta_m2 jsonb;
  conteudo_m2 jsonb := pg_temp.tf_env() || '{"ciphertext":"VEVTVEU"}';
  vinculo_m uuid;
  inicial_m2 jsonb := jsonb_build_object('id',rascunho_m2,'versao_esperada',0,
    'comando_id',gen_random_uuid(),'conteudo',conteudo_m2);
  alvo jsonb := jsonb_build_object('id',relato);
  primeiro jsonb := alvo || jsonb_build_object('versao_esperada',0,'comando_id',gen_random_uuid(),'conteudo',pg_temp.tf_env());
  segundo jsonb := alvo || jsonb_build_object('versao_esperada',1,'comando_id',gen_random_uuid(),'conteudo',pg_temp.tf_env());
  resumo jsonb;
  cm jsonb;
  papel text;
begin
  select id into vinculo_m from cadastro.acesso_paciente where paciente_id=caso and usuario_id=ator;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar','{}',false) ? 'erro','sem AMR de senha');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('P',caso,'consultar') ? 'erro','profissional na rota familiar');
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.portal_familia.ativo';
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar')#>>'{erro,codigo}'='nao_encontrado','Portal desligado');
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.portal_familia.ativo';
  -- Intertravamento: sem a retenção ligada, nenhuma ação da família alcança o rascunho.
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar')#>>'{erro,codigo}'='nao_encontrado',
    'retenção desligada recusa a consulta');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'salvar',primeiro)#>>'{erro,codigo}'='nao_encontrado',
    'retenção desligada recusa a criação do rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'enviar',alvo||'{"versao_esperada":1}')
    #>>'{erro,codigo}'='nao_encontrado','retenção desligada recusa o envio');
  perform pg_temp.crp_afirmar(not exists (select 1 from cadastro.cadastro_relato_portal_rascunho),
    'retenção desligada não grava rascunho');
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
  update public.usuario set ativo=false where id=ator;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'salvar',primeiro) ? 'erro','conta inativa não grava');
  update public.usuario set ativo=true where id=ator;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar')->>'estado'='inicial','estado inicial da conta');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'salvar',primeiro)#>>'{revisao,id}'=relato::text,
    'gravação da primeira revisão');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'salvar',
    primeiro || jsonb_build_object('id',gen_random_uuid()))#>>'{revisao,id}'=relato::text,
    'repetição da primeira gravação mantém o ID persistido');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'consultar')->>'estado'='inicial',
    'outra família vinculada ao mesmo caso só vê o próprio estado');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'salvar',segundo)#>>'{erro,codigo}'='conflito_versao',
    'outra família não altera o rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'enviar',alvo||'{"versao_esperada":1}')
    #>>'{erro,codigo}'='conflito_versao','outra família não envia o rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',outro,'consultar')#>>'{erro,codigo}'='sem_permissao',
    'mesma conta sem vínculo no outro caso');

  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'salvar',inicial_m2||alvo)
    #>>'{erro,codigo}'='conflito_versao','colisão de PK fora da conta vira conflito neutro');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'salvar',inicial_m2)#>>'{revisao,id}'=rascunho_m2::text,
    'outra conta grava rascunho próprio');
  select id into anterior_m2 from cadastro.acesso_paciente where usuario_id=familia2 and paciente_id=caso;
  update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=admin,
    motivo_revogacao_cifrado=pg_temp.tf_env() where id=anterior_m2;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'salvar',inicial_m2) ? 'erro',
    'revogação recusa replay da gravação');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'salvar',inicial_m2||jsonb_build_object('id',gen_random_uuid())) ? 'erro',
    'revogação recusa primeira gravação');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'enviar',
    jsonb_build_object('id',rascunho_m2,'versao_esperada',1,'conteudo',conteudo_m2)) ? 'erro',
    'revogação recusa o primeiro envio');
  perform pg_temp.crp_afirmar(not exists (select 1 from cadastro.cadastro_relato_portal_original where id=rascunho_m2)
    and (select versao=1 and conteudo=conteudo_m2 from cadastro.cadastro_relato_portal_rascunho where id=rascunho_m2),
    'tentativas revogadas preservam estado');
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values(gen_random_uuid(),caso,familia2,admin,pg_temp.tf_env());
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'consultar')->>'estado'='inicial','novo vínculo não restaura texto');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'salvar',
    inicial_m2 || jsonb_build_object('vinculo_id',anterior_m2))#>>'{erro,codigo}'='sem_permissao','atestado de vínculo antigo');
  rascunho_m2 := gen_random_uuid();
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'salvar',
    inicial_m2||jsonb_build_object('id',rascunho_m2))#>>'{revisao,id}'=rascunho_m2::text,'novo vínculo inicia rascunho novo');
  update cadastro.cadastro_relato_portal_rascunho set usado_em=clock_timestamp()-interval '1 day'
    where id=rascunho_m2;
  select to_jsonb(r) into strict snapshot_m2 from cadastro.cadastro_relato_portal_rascunho r
    where r.id=rascunho_m2;

  perform pg_temp.tf_claims('M2');
  set local role authenticated;
  perform pg_temp.crp_afirmar(api.cadastro_relato_portal(jsonb_build_object('entrada',
    jsonb_build_object('acao','consultar_confirmacao','paciente_id',caso,'request_id',gen_random_uuid())))
    #>>'{erro,codigo}'='sem_permissao','consulta direta de confirmação sem atestado');
  reset role;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',outro,'consultar_confirmacao')#>>'{erro,codigo}'
    ='sem_permissao','consulta de confirmação sem vínculo naquele caso');
  consulta_m2 := pg_temp.crp_pedir('M2',caso,'consultar_confirmacao');
  perform pg_temp.crp_afirmar(consulta_m2->>'estado'='rascunho'
    and consulta_m2#>>'{revisao,id}'=rascunho_m2::text and consulta_m2#>>'{revisao,versao}'='1'
    and consulta_m2->'conteudo'=conteudo_m2 and not (consulta_m2 ? 'recibo'),
    'consulta atestada da confirmação devolve somente o estado autorizado');
  perform pg_temp.crp_afirmar(
    (select to_jsonb(r)=snapshot_m2 from cadastro.cadastro_relato_portal_rascunho r where r.id=rascunho_m2)
    and not exists (select 1 from cadastro.cadastro_relato_portal_original where id=rascunho_m2)
    and exists (select 1 from auditoria.evento where acao='cadastro_relato_portal.consultar_confirmacao'
      and objeto_id=rascunho_m2 and resultado='permitido'),
    'consulta de confirmação audita sem alterar rascunho, uso ou original');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'consultar')=consulta_m2,
    'consulta comum do protocolo anterior conserva a resposta');
  perform pg_temp.crp_afirmar(
    (select usado_em>(snapshot_m2->>'usado_em')::timestamptz
      and (to_jsonb(r)-'usado_em')=(snapshot_m2-'usado_em')
      from cadastro.cadastro_relato_portal_rascunho r where r.id=rascunho_m2),
    'retomada autorizada pelo protocolo anterior renova apenas o uso');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'enviar',
    jsonb_build_object('id',rascunho_m2,'versao_esperada',1,'conteudo',conteudo_m2))->>'estado'='enviado',
    'outra conta envia só o próprio rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M2',caso,'ler_original',alvo) ? 'erro','outra conta não lê original');

  update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id=admin,
    motivo_revogacao_cifrado=pg_temp.tf_env() where session_id=sessao_original;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar') ? 'erro','sessão anterior revogada');
  update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
    where session_id=sessao_original;
  update identidade.sessao set encerrada_em=clock_timestamp() where session_id=sessao_original;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar') ? 'erro','sessão anterior encerrada');
  insert into auth.sessions(id,user_id) values(nova_sessao,ator);
  insert into identidade.sessao(session_id,usuario_id,metodo) values(nova_sessao,ator,'familia');
  update tf_ator set sid=nova_sessao where rotulo='M';
  update cadastro.cadastro_relato_portal_rascunho set usado_em=clock_timestamp()-interval '10 days' where id=relato;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar')->'conteudo'=pg_temp.tf_env(),
    'retomada do envelope em outra sessão da mesma conta');
  perform pg_temp.crp_afirmar((select usado_em > clock_timestamp()-interval '1 minute'
    from cadastro.cadastro_relato_portal_rascunho where id=relato),'consulta do dono renova o último uso');
  update cadastro.cadastro_relato_portal_rascunho set usado_em=clock_timestamp()-interval '10 days' where id=relato;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'salvar',segundo)#>>'{revisao,versao}'='2',
    'revisão atual avança uma vez');
  perform pg_temp.crp_afirmar((select usado_em > clock_timestamp()-interval '1 minute'
    from cadastro.cadastro_relato_portal_rascunho where id=relato),'gravação renova o último uso');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'salvar',primeiro)#>>'{erro,codigo}'='conflito_versao',
    'tentativa antiga não sobrescreve revisão atual');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'enviar',alvo||'{"versao_esperada":1}')
    #>>'{erro,codigo}'='conflito_versao','envio antigo também é recusado');

  resumo := pg_temp.crp_pedir('M',caso,'enviar',
    alvo || jsonb_build_object('versao_esperada',2,'conteudo',pg_temp.tf_env()));
  perform pg_temp.crp_afirmar(resumo->>'estado'='enviado' and not (resumo ? 'conteudo'),'recibo sem envelope');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'enviar',alvo||'{"versao_esperada":2}')=resumo,
    'repetição recupera o mesmo recibo');
  perform pg_temp.crp_afirmar((select count(*)=1 from cadastro.cadastro_relato_portal_original where id=relato),
    'original único');
  perform pg_temp.crp_afirmar((select conteudo is null from cadastro.cadastro_relato_portal_rascunho where id=relato),
    'rascunho encerrado conserva só metadados');

  -- O relato enviado fica: a leitura clínica não depende da retenção do rascunho.
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
  cm := pg_temp.crp_pedir('C',caso,'ler_original',alvo);
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
  perform pg_temp.crp_afirmar(cm->>'autor_id'=ator::text and cm->>'origem'='portal'
    and cm->>'versao'='1' and cm->>'rascunho_versao'='2' and cm->>'vinculo_id'=vinculo_m::text
    and cm->'conteudo'=pg_temp.tf_env(),'CM titular recebe origem, autor e envelope');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('P',caso,'ler_original',alvo)#>>'{erro,codigo}'='sem_permissao',
    'profissional vinculado sem titularidade');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'ler_original',alvo) ? 'erro',
    'conta autora não recebe o envelope original');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('C',outro,'ler_original',alvo)#>>'{erro,codigo}'='sem_permissao',
    'CM não lê por outro caso');

  with evento as (
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values(gen_random_uuid(),admin,'fixture','substituicao_case_manager',caso,'permitido',gen_random_uuid())
      returning id
  )
  insert into cadastro.substituicao_case_manager(id,paciente_id,versao,responsavel_usuario_id,
    substituto_usuario_id,inicio,fim,motivo_cifrado,auditoria_id,registrada_por_usuario_id)
    select gen_random_uuid(),caso,1,titular,vinculado,now()-interval '1 minute',now()+interval '1 hour',
      pg_temp.tf_env(),id,admin from evento;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('P',caso,'ler_original',alvo)#>>'{erro,codigo}'='sem_permissao',
    'CM substituto em exercício não lê original');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('A',caso,'ler_original',alvo) ? 'erro','admin não lê original');
  insert into cadastro.cadastro_relato_portal_original(id,paciente_id,autor_id,vinculo_id,rascunho_versao,recebido_em,conteudo)
    values(original_outro_caso,outro,ator,gen_random_uuid(),1,clock_timestamp(),pg_temp.tf_env());
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('C',caso,'ler_original',
    jsonb_build_object('id',original_outro_caso)) = pg_temp.crp_pedir('C',caso,'ler_original',
    jsonb_build_object('id',gen_random_uuid())),'ID de outro caso e ID inexistente recebem a mesma recusa');

  update identidade.configuracao_sistema set valor='false' where chave='ffcm.anamnese.ativa';
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('C',caso,'ler_original',alvo)#>>'{erro,codigo}'='nao_encontrado',
    'leitura respeita o interruptor da Anamnese');
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.anamnese.ativa';
  with evento as (
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values(gen_random_uuid(),admin,'fixture','acompanhamento_caso',caso,'permitido',gen_random_uuid())
      returning id
  )
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    select gen_random_uuid(),caso,2,'ativo',vinculado,id,admin from evento;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('C',caso,'ler_original',alvo)#>>'{erro,codigo}'='sem_permissao',
    'ex-CM perde alçada mesmo com vínculo vigente');

  update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=admin,
    motivo_revogacao_cifrado=pg_temp.tf_env() where paciente_id=caso and usuario_id=ator;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'enviar',alvo||'{"versao_esperada":2}') ? 'erro',
    'alçada revogada também recusa replay do recibo');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar') ? 'erro','revogada não consulta o andamento');

  perform pg_temp.crp_afirmar(exists (select 1 from auditoria.evento
    where acao='cadastro_relato_portal.salvar' and objeto_id=relato and resultado='permitido')
    and not exists (select 1 from auditoria.evento where tipo_objeto='cadastro_relato_portal'
      and ((acao='cadastro_relato_portal.salvar' and resultado='permitido' and not exists (
          select 1 from cadastro.cadastro_relato_portal_rascunho r where r.id=evento.objeto_id))
        or (resultado='negado' and (objeto_id is not null or paciente_id is not null))
        or to_jsonb(evento)::text ~ 'VEVTVEU|ciphertext|\[TESTE\]')), 'auditoria usa objeto persistido e preserva sigilo');

  foreach papel in array array['anon','authenticated','service_role','ffcmapp_vault_executor'] loop
    perform pg_temp.crp_afirmar(not has_table_privilege(papel,
      'cadastro.cadastro_relato_portal_original','SELECT,INSERT,UPDATE,DELETE'),
      'sem acesso direto ao original: '||papel);
    perform pg_temp.crp_afirmar(not has_table_privilege(papel,
      'cadastro.cadastro_relato_portal_rascunho','SELECT,INSERT,UPDATE,DELETE'),
      'sem acesso direto ao rascunho: '||papel);
    perform pg_temp.crp_afirmar(has_function_privilege(papel,'api.cadastro_relato_portal(jsonb)','EXECUTE')
      = (papel='authenticated'),'grant restrito ao autenticado');
  end loop;
  perform pg_temp.tf_claims('C');
  set local role authenticated;
  perform pg_temp.crp_afirmar(api.cadastro_relato_portal(
    jsonb_build_object('entrada',alvo||'{"acao":"ler_original"}'))#>>'{erro,codigo}'='sem_permissao',
    'chamada direta sem atestado');
  reset role;
  raise notice 'CADASTRO_RELATO_PORTAL_AUTORIZACAO_OK';
end $$;

-- F1: a família com conta gerenciada usa as ações da 2A como a de sessão dedicada.
do $$
declare
  caso uuid := '7f300000-0000-4000-8000-000000000001';
  outro uuid := '7f300000-0000-4000-8000-000000000002';
  gerenciada uuid := (select id from tf_ator where rotulo='M3');
  admin uuid := (select id from tf_ator where rotulo='A');
  rascunho uuid := gen_random_uuid();
  resposta jsonb;
begin
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar','{}',false)->>'estado'='inicial',
    'conta gerenciada consulta o próprio estado');
  resposta := pg_temp.crp_pedir('M3',caso,'salvar',jsonb_build_object('id',rascunho,'versao_esperada',0,
    'comando_id',gen_random_uuid(),'conteudo',pg_temp.tf_env()),false);
  perform pg_temp.crp_afirmar(resposta#>>'{revisao,id}'=rascunho::text,'conta gerenciada grava o rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar','{}',false)#>>'{revisao,versao}'='1',
    'conta gerenciada retoma o rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',outro,'consultar','{}',false)#>>'{erro,codigo}'='sem_permissao',
    'conta gerenciada sem vínculo no outro caso');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar') ? 'erro',
    'conta gerenciada Google com AMR de senha não se passa por sessão dedicada');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'ler_original',jsonb_build_object('id',rascunho),false) ? 'erro',
    'conta gerenciada de família não lê original');
  update identidade.acesso_gerenciado set estado='conflito' where usuario_id=gerenciada;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar','{}',false)#>>'{erro,codigo}'='nao_autenticado',
    'conta gerenciada fora do estado ativo');
  update identidade.acesso_gerenciado set estado='ativo' where usuario_id=gerenciada;
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar','{}',false)#>>'{erro,codigo}'='nao_encontrado',
    'retenção desligada também vale para a conta gerenciada');
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
  update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=admin,
    motivo_revogacao_cifrado=pg_temp.tf_env() where paciente_id=caso and usuario_id=gerenciada;
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar','{}',false)#>>'{erro,codigo}'='sem_permissao',
    'conta gerenciada revogada');
  -- Um vínculo novo da conta gerenciada não reabre o rascunho do vínculo revogado (A5).
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values(gen_random_uuid(),caso,gerenciada,admin,pg_temp.tf_env());
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar','{}',false)->>'estado'='inicial',
    'vínculo novo da conta gerenciada não restaura texto');
  raise notice 'CADASTRO_RELATO_PORTAL_GERENCIADA_OK';
end $$;

-- Retenção: 30 dias sem uso e vínculo revogado apagam o rascunho; o relato enviado fica.
-- Recusa por privilégio no papel indicado. A troca de papel é desfeita com a subtransação.
create function pg_temp.crp_recusado(papel text, comando text) returns boolean language plpgsql as $$
begin
  execute format('set local role %I', papel);
  execute comando;
  reset role;
  return false;
exception when insufficient_privilege then
  return true;
end $$;

do $$
declare
  caso uuid := '7f300000-0000-4000-8000-000000000001';
  originais bigint := (select count(*) from cadastro.cadastro_relato_portal_original);
  enviados uuid[] := array(select id from cadastro.cadastro_relato_portal_rascunho where recebido_em is not null);
  revogados uuid[] := array(select r.id from cadastro.cadastro_relato_portal_rascunho r
    where r.recebido_em is null and not exists (select 1 from cadastro.acesso_paciente a
      where a.id=r.vinculo_id and a.revogada_em is null));
  vigente uuid := gen_random_uuid();
  apagados integer;
  n integer;
begin
  perform pg_temp.crp_afirmar(cardinality(enviados) >= 2 and cardinality(revogados) >= 2,
    'fixture com enviados e rascunhos de vínculo revogado');
  -- Rascunho vigente da conta gerenciada, no vínculo novo.
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'salvar',jsonb_build_object('id',vigente,
    'versao_esperada',0,'comando_id',gen_random_uuid(),'conteudo',pg_temp.tf_env()),false)#>>'{revisao,id}'
    =vigente::text,'rascunho vigente para o expurgo');
  update cadastro.cadastro_relato_portal_rascunho set usado_em=clock_timestamp()-interval '90 days'
    where id=any(enviados);
  update cadastro.cadastro_relato_portal_rascunho set usado_em=clock_timestamp()-interval '29 days' where id=vigente;

  -- Sem a chave, nada é apagado nem auditado.
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
  apagados := operacao.expurgar_rascunhos_relato_portal();
  perform pg_temp.crp_afirmar(apagados=0
    and (select count(*) from cadastro.cadastro_relato_portal_rascunho where id=any(revogados))=cardinality(revogados)
    and not exists (select 1 from auditoria.evento where acao='cadastro_relato_portal.expurgar'),
    'expurgo desligado não toca em nada');
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';

  -- O papel do expurgo só apaga o que a política admite, mesmo sem filtro, e não lê conteúdo.
  set local role ffcmapp_cadastro_relato_portal_expurgo_owner;
  delete from cadastro.cadastro_relato_portal_rascunho where id=any(enviados) or id=vigente;
  get diagnostics n = row_count;
  reset role;
  perform pg_temp.crp_afirmar(n=0,'política do expurgo preserva enviados e rascunho em uso');
  perform pg_temp.crp_afirmar(pg_temp.crp_recusado('ffcmapp_cadastro_relato_portal_expurgo_owner',
    'select conteudo from cadastro.cadastro_relato_portal_rascunho'),
    'expurgo não lê o envelope');
  perform pg_temp.crp_afirmar(pg_temp.crp_recusado('ffcmapp_cadastro_relato_portal_expurgo_owner',
    'delete from cadastro.cadastro_relato_portal_original'),
    'expurgo não alcança o original');
  perform pg_temp.crp_afirmar(pg_temp.crp_recusado('ffcmapp_cadastro_relato_portal_expurgo_owner',
    'update cadastro.cadastro_relato_portal_rascunho set usado_em=clock_timestamp()'),
    'expurgo não altera rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_recusado('authenticated',
    'select operacao.expurgar_rascunhos_relato_portal()'),
    'autenticado não executa o expurgo');

  apagados := operacao.expurgar_rascunhos_relato_portal();
  perform pg_temp.crp_afirmar(apagados=cardinality(revogados)
    and not exists (select 1 from cadastro.cadastro_relato_portal_rascunho where id=any(revogados)),
    'vínculo revogado apaga o rascunho não enviado');
  perform pg_temp.crp_afirmar((select count(*) from cadastro.cadastro_relato_portal_rascunho
      where id=any(enviados))=cardinality(enviados)
    and (select count(*) from cadastro.cadastro_relato_portal_original)=originais
    and exists (select 1 from cadastro.cadastro_relato_portal_rascunho where id=vigente),
    'enviados, originais e rascunho com 29 dias ficam');

  update cadastro.cadastro_relato_portal_rascunho set usado_em=clock_timestamp()-interval '30 days 1 minute'
    where id=vigente;
  -- Chamada em comando próprio: a conferência precisa de um snapshot posterior ao DELETE.
  apagados := operacao.expurgar_rascunhos_relato_portal();
  perform pg_temp.crp_afirmar(apagados=1
    and not exists (select 1 from cadastro.cadastro_relato_portal_rascunho where id=vigente),
    '30 dias sem uso apagam o rascunho');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M3',caso,'consultar','{}',false)->>'estado'='inicial',
    'dono volta ao estado inicial depois do expurgo');

  perform pg_temp.crp_afirmar((select count(*) from auditoria.evento where acao='cadastro_relato_portal.expurgar'
      and operador_restrito='pg_cron.cadastro_relato_portal_expurgo' and resultado='permitido'
      and ator_usuario_id is null and paciente_id is null and motivo_cifrado is null
      and (objeto_id=any(revogados) or objeto_id=vigente))=cardinality(revogados)+1
    and not exists (select 1 from auditoria.evento e where acao='cadastro_relato_portal.expurgar'
      and to_jsonb(e)::text ~ 'VEVTVEU|ciphertext|\[TESTE\]'),'expurgo auditado só por ID');
  perform pg_temp.crp_afirmar(exists (select 1 from cron.job where jobname='ffcm-cadastro-relato-portal-rascunho'
      and command='select operacao.expurgar_rascunhos_relato_portal()' and active and username='postgres'),
    'job de expurgo agendado pelo migrador');
  raise notice 'CADASTRO_RELATO_PORTAL_RETENCAO_OK';
end $$;
rollback;
