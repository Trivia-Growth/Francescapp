-- [TESTE] Somente sobre a referência de produção em banco descartável.
\set ON_ERROR_STOP on
\c - supabase_admin
select cadastro_relato_portal_bancada.exigir_clone();
begin;
\ir tela_ficha_fixture.sql

insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
  values(gen_random_uuid(),'ffcm.anamnese.ativa','true','booleano','[TESTE] Anamnese','servidor')
  on conflict (chave) do update set valor='true';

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
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'consultar')->'conteudo'=pg_temp.tf_env(),
    'retomada do envelope em outra sessão da mesma conta');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'salvar',segundo)#>>'{revisao,versao}'='2',
    'revisão atual avança uma vez');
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

  cm := pg_temp.crp_pedir('C',caso,'ler_original',alvo);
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
rollback;
