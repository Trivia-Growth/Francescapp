-- [TESTE] Somente sobre a referência de produção em banco descartável.
\set ON_ERROR_STOP on
\c - supabase_admin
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

create function pg_temp.crp_pedir(perfil text, caso uuid, acao text, extra jsonb default '{}')
returns jsonb language plpgsql as $$
declare transporte jsonb; resposta jsonb;
begin
  perform pg_temp.tf_claims(perfil);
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
  nova_sessao uuid := gen_random_uuid();
  alvo jsonb := jsonb_build_object('id',relato);
  primeiro jsonb := alvo || jsonb_build_object('versao_esperada',0,'comando_id',gen_random_uuid(),'conteudo',pg_temp.tf_env());
  segundo jsonb := alvo || jsonb_build_object('versao_esperada',1,'comando_id',gen_random_uuid(),'conteudo',pg_temp.tf_env());
  resumo jsonb;
  cm jsonb;
  papel text;
begin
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
    and cm->>'versao'='1' and cm->'conteudo'=pg_temp.tf_env(),'CM titular recebe origem, autor e envelope');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('P',caso,'ler_original',alvo)#>>'{erro,codigo}'='sem_permissao',
    'profissional vinculado sem titularidade');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('M',caso,'ler_original',alvo) ? 'erro',
    'conta autora não recebe o envelope original');
  perform pg_temp.crp_afirmar(pg_temp.crp_pedir('C',outro,'ler_original',alvo)#>>'{erro,codigo}'='sem_permissao',
    'CM não lê por outro caso');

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
