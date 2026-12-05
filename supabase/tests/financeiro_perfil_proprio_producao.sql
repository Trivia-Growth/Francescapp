\set ON_ERROR_STOP on
-- 20261206400000_financeiro_perfil_proprio sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de
-- todas as migrations novas (scripts/local/base-producao.sh ou
-- scripts/testar-financeiro-perfil-proprio-producao-local.sh). Tudo numa transação desfeita no
-- fim: as outras provas *_producao não veem estas fixtures.
--
-- Fase A: perfil `financeiro` sem vínculo opera o financeiro de todos os casos (despesa de P1 e
-- P2, comprovante, valor acordado, catálogo com nomes cifrados e sem dado clínico).
-- Fase B: o mesmo perfil, mesmo com um vínculo forçado em P1, é negado em Diário, Anamnese,
-- Plano, Saúde, Tarefas e Meu turno; a contraprova (profissional vinculado) lê os mesmos.
-- Fase C: profissional sem a marca, família e profissional marcado fora do vínculo negados.
-- Fase D: conversão de conta só pelo Administrador, com vínculo ativo recusado, versão
-- conferida, sessões encerradas e repetição idempotente.
-- Fase E: reversão (drafts) no mesmo banco descartável.
-- Dados fictícios; Vault com chave fictícia; Auth com stand-ins.
\c - supabase_admin
begin;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.fp','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.fp') on conflict do nothing;
-- A trilha familiar do Plano lê o HMAC de e-mail antes de decidir: sem ele a recusa seria 55000
-- (configuração), não a negativa de autorização que esta prova exige.
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');

create function pg_temp.fp_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"fp","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function pg_temp.fp_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function pg_temp.fp_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','fp','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Colaborador Google: conta, identidade, concessão vinculada do mesmo perfil e sessão vigente.
create function pg_temp.fp_ator(id uuid,sid uuid,perfil text,marca boolean) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em,habilitado_financeiro)
  values(c,pg_temp.fp_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.fp_env(),clock_timestamp(),marca);
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
 return c;
end $$;
create function pg_temp.fp_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;
-- Chamada atestada como `authenticated`. Devolve o jsonb, ou {excecao: SQLSTATE} quando a RPC
-- levanta, sempre com o request_id do pedido para conferir a auditoria.
create function pg_temp.fp_rpc(ator uuid,sid uuid,wrapper text,acao text,e jsonb) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform pg_temp.fp_claims(ator,sid);
 t:=pg_temp.fp_assinar(jsonb_build_object('request_id',req)||e,acao);
 begin
  set local role authenticated;
  execute format('select api.%I($1)',wrapper) into r using t;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('fp_req',req);
end $$;
create function pg_temp.fp_ok(r jsonb,rotulo text) returns jsonb language plpgsql as $$
begin
 if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if;
 return r;
end $$;
-- Negado de verdade: a recusa de autorização (42501 ou sem_permissao), nunca dado nem erro de
-- entrada (22023), que tornaria a negativa vazia.
create function pg_temp.fp_negado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r ? 'dados' or r->>'ok' = 'true'
  or (r->>'excecao' = '42501' or r#>>'{erro,codigo}' = 'sem_permissao') is not true then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
end $$;
create function pg_temp.fp_despesa(ator uuid,sid uuid,acao text,paciente uuid) returns jsonb language plpgsql as $$
declare nova uuid:=gen_random_uuid();
begin
 if acao='consultar' then
  return pg_temp.fp_rpc(ator,sid,'financeiro_despesa_privado','api.consultar_despesas',jsonb_build_object('paciente_id',paciente));
 end if;
 return pg_temp.fp_rpc(ator,sid,'financeiro_despesa_privado','api.registrar_despesa',jsonb_build_object(
  'despesa_id',nova,'paciente_id',paciente,'descricao_cifrada',pg_temp.fp_env(),'valor_centavos',1500,
  'data','2026-12-01','responsavel_usuario_id',ator,'autorizacao_cifrada',pg_temp.fp_env(),
  'comprovante',jsonb_build_object('objeto_nome','fp-'||nova,'mime_type','application/pdf','tamanho_bytes',10,'digest',repeat('d',43)),
  'chave_idempotencia','fp-'||nova,'digest_idempotencia',repeat('c',43),'auditoria_id',gen_random_uuid()));
end $$;
create function pg_temp.fp_catalogo(ator uuid,sid uuid,incluir_historico boolean default true)
returns jsonb language sql as $$
 select pg_temp.fp_rpc(ator,sid,'financeiro_catalogo_privado','api.listar_catalogo_financeiro',
   case when incluir_historico then '{"incluir_historico_profissional":true}'::jsonb else '{}'::jsonb end) $$;
create function pg_temp.fp_converter(ator uuid,sid uuid,concessao uuid,versao integer,chave text) returns jsonb language sql as $$
 select pg_temp.fp_rpc(ator,sid,'financeiro_conversao_privado','api.converter_conta_financeiro',jsonb_build_object(
  'concessao_id',concessao,'versao_esperada',versao,'chave_idempotencia',chave,'digest_idempotencia',repeat('k',43),
  'auditoria_id',gen_random_uuid())) $$;
-- Leituras clínicas pelas mesmas funções que a Edge chama.
create function pg_temp.fp_clinicas(ator uuid,sid uuid,paciente uuid) returns jsonb language plpgsql as $$
declare e jsonb:=jsonb_build_object('paciente_id',paciente);
begin
 return jsonb_build_object(
  'diario',pg_temp.fp_rpc(ator,sid,'diario_privado','api.ler_diario',e),
  'anamnese',pg_temp.fp_rpc(ator,sid,'anamnese_privada','api.ler_anamnese',e),
  'plano',pg_temp.fp_rpc(ator,sid,'plano_cuidado_privado','api.ler_plano_cuidado',e||jsonb_build_object('limite',20,'cursor',null)),
  'saude',pg_temp.fp_rpc(ator,sid,'saude_operacao_privada','api.ler_saude',e),
  'tarefas',pg_temp.fp_rpc(ator,sid,'tarefa_cuidado_privado','api.ler_tarefas_cuidado',e),
  'turno',pg_temp.fp_rpc(ator,sid,'turno_privado','api.consultar_turno',e),
  -- Carteira (Pessoas acompanhadas): lista fechada de perfil na RLS e na função.
  'carteira',pg_temp.fp_rpc(ator,sid,'listar_pacientes','api.listar_pacientes',jsonb_build_object('limite',20)),
  -- Operações auxiliares de Meu turno pelo gate comum (catálogo da execução, recibo de exportação).
  'turno_catalogo',pg_temp.fp_rpc(ator,sid,'turno_execucao','api.consultar_catalogo_turno',e),
  'turno_exportacao',pg_temp.fp_rpc(ator,sid,'turno_relatorio','api.consultar_exportacao_turno',
   e||jsonb_build_object('exportacao_id',gen_random_uuid())));
end $$;

-- Atores: administrador A; financeiro F (perfil próprio, sem marca); profissional P (marcado no
-- financeiro, vínculo em P1: a conta a converter); profissional Q (sem marca, vínculo em P1, a
-- contraprova clínica); família G (vínculo em P1). Pacientes P1, P2 e P3.
select pg_temp.fp_ator('51000000-0000-4000-8000-00000000000a','52000000-0000-4000-8000-00000000000a','administrador',false);
select pg_temp.fp_ator('51000000-0000-4000-8000-00000000000f','52000000-0000-4000-8000-00000000000f','financeiro',false);
select set_config('fp.concessao_p',pg_temp.fp_ator('51000000-0000-4000-8000-00000000000b','52000000-0000-4000-8000-00000000000b','profissional',true)::text,true);
select set_config('fp.concessao_q',pg_temp.fp_ator('51000000-0000-4000-8000-00000000000c','52000000-0000-4000-8000-00000000000c','profissional',false)::text,true);
select pg_temp.fp_familia('51000000-0000-4000-8000-000000000006','52000000-0000-4000-8000-000000000006');
select set_config('fp.concessao_a',(select id::text from identidade.concessao_equipe where usuario_id='51000000-0000-4000-8000-00000000000a'),true);
select set_config('fp.concessao_a2',pg_temp.fp_ator('51000000-0000-4000-8000-0000000000a2','52000000-0000-4000-8000-0000000000a2','administrador',false)::text,true);
-- Profissional marcado cuja concessão veio de acesso gerenciado (Google): conversão recusada.
select set_config('fp.concessao_g',pg_temp.fp_ator('51000000-0000-4000-8000-0000000000e1','52000000-0000-4000-8000-0000000000e1','profissional',true)::text,true);
insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,
 concessao_id,subject_google,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values(gen_random_uuid(),'51000000-0000-4000-8000-0000000000e1',pg_temp.fp_env(),pg_temp.fp_env(),pg_temp.fp_env(),'fp-hmac-e1','profissional',
 'google_workspace','ativo',current_setting('fp.concessao_g')::uuid,'g-51000000-0000-4000-8000-0000000000e1',
 '51000000-0000-4000-8000-00000000000a','fp-gerenciada',repeat('g',43));
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('5a000000-0000-4000-8000-000000000001','lote-fp','51000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('5a000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('54000000-0000-4000-8000-000000000001',pg_temp.fp_env(),'51000000-0000-4000-8000-00000000000a'),
 ('54000000-0000-4000-8000-000000000002',pg_temp.fp_env(),'51000000-0000-4000-8000-00000000000a'),
 ('54000000-0000-4000-8000-000000000003',pg_temp.fp_env(),'51000000-0000-4000-8000-00000000000a');
-- O vínculo de F é forçado direto na tabela, com os gatilhos desligados só nesta inserção (o
-- gatilho da migration recusa vínculo de conta Financeiro, provado abaixo): a negativa clínica
-- tem de vir do perfil, não da ausência de vínculo.
set local session_replication_role = replica;
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado) values
 ('55000000-0000-4000-8000-00000000000b','54000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-00000000000b','51000000-0000-4000-8000-00000000000a',pg_temp.fp_env()),
 ('55000000-0000-4000-8000-00000000000c','54000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-00000000000c','51000000-0000-4000-8000-00000000000a',pg_temp.fp_env()),
 ('55000000-0000-4000-8000-00000000000f','54000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-00000000000f','51000000-0000-4000-8000-00000000000a',pg_temp.fp_env()),
 ('55000000-0000-4000-8000-000000000006','54000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000006','51000000-0000-4000-8000-00000000000a',pg_temp.fp_env());
set local session_replication_role = origin;
-- Despesa D2 em P2, gravada pelo administrador (fixture direta).
insert into financeiro.despesa_lancamento(id,despesa_id,versao,paciente_id,descricao_cifrada,valor_centavos,data,responsavel_usuario_id,
 autorizacao_cifrada,comprovante_objeto_nome,comprovante_mime,comprovante_tamanho_bytes,comprovante_digest,autor_usuario_id)
 values('58000000-0000-4000-8000-000000000002','58000000-0000-4000-8000-000000000002',1,'54000000-0000-4000-8000-000000000002',pg_temp.fp_env(),900,
 '2026-12-01','51000000-0000-4000-8000-00000000000a',pg_temp.fp_env(),'fp-d2','application/pdf',10,repeat('d',43),'51000000-0000-4000-8000-00000000000a');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,descricao,exposicao)
 select gen_random_uuid(),'ffcm.turno.ativo','true'::jsonb,'booleano','Turno','Fixture','administracao'
 where not exists(select 1 from identidade.configuracao_sistema where chave='ffcm.turno.ativo');
update identidade.configuracao_sistema set valor='true'::jsonb where chave='ffcm.turno.ativo';

-- FASE A ------------------------------------------------------------------------------------
do $$
declare f uuid:='51000000-0000-4000-8000-00000000000f'; sf uuid:='52000000-0000-4000-8000-00000000000f';
 p uuid:='51000000-0000-4000-8000-00000000000b';
 p1 uuid:='54000000-0000-4000-8000-000000000001'; p2 uuid:='54000000-0000-4000-8000-000000000002'; r jsonb; caso jsonb;
begin
 perform pg_temp.fp_claims(f,sf);
 if identidade.sessao_nativa_leitura()#>>'{usuario,perfil}' is distinct from 'financeiro' then raise exception 'A_SESSAO_SEM_PERFIL'; end if;
 r:=pg_temp.fp_ok(pg_temp.fp_despesa(f,sf,'consultar',p1),'A_DESPESA_P1');
 r:=pg_temp.fp_ok(pg_temp.fp_despesa(f,sf,'consultar',p2),'A_DESPESA_P2');
 if jsonb_array_length(r->'dados')<>1 then raise exception 'A_DESPESA_P2_LINHAS %',r; end if;
 perform pg_temp.fp_ok(pg_temp.fp_despesa(f,sf,'registrar',p2),'A_REGISTRO_P2');
 perform pg_temp.fp_claims(f,sf);
 if operacao.objeto_comprovante_autorizado('financeiro-comprovantes','fp-d2',false) is not true then raise exception 'A_COMPROVANTE'; end if;
 perform pg_temp.fp_ok(pg_temp.fp_rpc(f,sf,'financeiro_valor_privado','api.consultar_valor_acordado',
  jsonb_build_object('profissional_usuario_id',p)),'A_VALOR');
 r:=pg_temp.fp_ok(pg_temp.fp_rpc(f,sf,'financeiro_apuracao_privado','api.consultar_apuracao_repasse',
  jsonb_build_object('profissional_usuario_id',p,'periodo_inicio','2026-11-01','periodo_fim','2026-11-30')),'A_APURACAO');
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fp_req')::uuid and resultado='permitido') then
  raise exception 'A_APURACAO_SEM_AUDITORIA';
 end if;
 r:=pg_temp.fp_ok(pg_temp.fp_catalogo(f,sf),'A_CATALOGO');
 -- Só os casos desta prova: outras provas *_producao do mesmo banco podem ter gravado casos.
 if (select count(*) from jsonb_array_elements(r#>'{dados,casos}') x where x->>'paciente_id' like '54000000-%')<>3 then raise exception 'A_CATALOGO_CASOS %',r; end if;
 for caso in select value from jsonb_array_elements(r#>'{dados,casos}') loop
  if (select array_agg(k order by k) from jsonb_object_keys(caso) k)<>array['nome_cifrado','paciente_id'] then
   raise exception 'A_CATALOGO_CAMPO_ALEM_DO_NOME %',caso;
  end if;
 end loop;
 if (select count(*) from jsonb_array_elements(r#>'{dados,equipe}') x where x->>'usuario_id' like '51000000-%')<>6
  or exists(select 1 from jsonb_array_elements(r#>'{dados,equipe}') x where x->>'perfil' not in ('administrador','profissional','financeiro')) then
  raise exception 'A_CATALOGO_EQUIPE %',r;
 end if;
 if not exists (select 1 from jsonb_array_elements(r#>'{dados,equipe}') x
   where x->>'usuario_id' = f::text and x->>'perfil' = 'financeiro'
     and x->>'ativo' = 'true' and x->>'tem_historico_profissional' = 'false')
  or not exists (select 1 from jsonb_array_elements(r#>'{dados,equipe}') x
   where x->>'usuario_id' = p::text and x->>'perfil' = 'profissional' and x->>'ativo' = 'true')
  or has_function_privilege('authenticated', 'operacao.financeiro_tem_historico_profissional(uuid)', 'EXECUTE')
  or has_function_privilege('anon', 'operacao.financeiro_tem_historico_profissional(uuid)', 'EXECUTE')
  or has_function_privilege('service_role', 'operacao.financeiro_tem_historico_profissional(uuid)', 'EXECUTE') then
  raise exception 'A_CATALOGO_HISTORICO_OU_GRANTS';
 end if;
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fp_req')::uuid and resultado='permitido' and tipo_objeto='catalogo_financeiro') then
  raise exception 'A_CATALOGO_SEM_AUDITORIA';
 end if;
 r:=pg_temp.fp_ok(pg_temp.fp_catalogo(f,sf,false),'A_CATALOGO_LEGADO');
 if exists (select 1 from jsonb_array_elements(r#>'{dados,equipe}') x
   where x ? 'tem_historico_profissional') then
  raise exception 'A_CATALOGO_LEGADO_MUDOU_FORMATO';
 end if;
 raise notice 'FASE_A_FINANCEIRO_TODOS_OS_CASOS_OK';
end $$;

-- FASE B ------------------------------------------------------------------------------------
-- O próprio critério de negativa: entrada inválida (22023) e resposta sem código não contam.
do $$ begin
 begin perform pg_temp.fp_negado('{"excecao":"22023"}'::jsonb,'X'); raise exception 'B_HELPER_ACEITOU_22023';
 exception when raise_exception then if sqlerrm like 'B_HELPER%' then raise; end if; end;
 begin perform pg_temp.fp_negado('{"ok":false}'::jsonb,'X'); raise exception 'B_HELPER_ACEITOU_SEM_CODIGO';
 exception when raise_exception then if sqlerrm like 'B_HELPER%' then raise; end if; end;
end $$;
-- Conta Financeiro não recebe vínculo: nem inserção nova nem reabertura de um revogado.
do $$ begin
 begin
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
   values(gen_random_uuid(),'54000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-00000000000f','51000000-0000-4000-8000-00000000000a',pg_temp.fp_env());
  raise exception 'B_VINCULO_FINANCEIRO_ACEITO';
 exception when insufficient_privilege then null; end;
end $$;
do $$
declare f uuid:='51000000-0000-4000-8000-00000000000f'; sf uuid:='52000000-0000-4000-8000-00000000000f';
 q uuid:='51000000-0000-4000-8000-00000000000c'; sq uuid:='52000000-0000-4000-8000-00000000000c';
 p1 uuid:='54000000-0000-4000-8000-000000000001'; r jsonb; k text;
begin
 r:=pg_temp.fp_clinicas(q,sq,p1);
 for k in select jsonb_object_keys(r) loop
  if r#>>array[k,'ok'] is distinct from 'true' then raise exception 'B_CONTRAPROVA_%: %',upper(k),r->k; end if;
 end loop;
 r:=pg_temp.fp_clinicas(f,sf,p1);
 for k in select jsonb_object_keys(r) loop perform pg_temp.fp_negado(r->k,'B_'||upper(k)); end loop;
 raise notice 'FASE_B_SEM_ACESSO_CLINICO_OK';
end $$;

-- FASE C ------------------------------------------------------------------------------------
do $$
declare q uuid:='51000000-0000-4000-8000-00000000000c'; sq uuid:='52000000-0000-4000-8000-00000000000c';
 g uuid:='51000000-0000-4000-8000-000000000006'; sg uuid:='52000000-0000-4000-8000-000000000006';
 p uuid:='51000000-0000-4000-8000-00000000000b'; sp uuid:='52000000-0000-4000-8000-00000000000b';
 p1 uuid:='54000000-0000-4000-8000-000000000001'; p2 uuid:='54000000-0000-4000-8000-000000000002'; r jsonb;
begin
 perform pg_temp.fp_negado(pg_temp.fp_despesa(q,sq,'consultar',p1),'C_PROFISSIONAL_SEM_MARCA');
 perform pg_temp.fp_negado(pg_temp.fp_catalogo(q,sq),'C_PROFISSIONAL_SEM_MARCA_CATALOGO');
 perform pg_temp.fp_negado(pg_temp.fp_despesa(g,sg,'consultar',p1),'C_FAMILIA_DESPESA');
 perform pg_temp.fp_negado(pg_temp.fp_catalogo(g,sg),'C_FAMILIA_CATALOGO');
 perform pg_temp.fp_negado(pg_temp.fp_converter(g,sg,current_setting('fp.concessao_p')::uuid,0,'fp-g'),'C_FAMILIA_CONVERSAO');
 -- Profissional ainda marcado: a regra de 02/12 continua (vínculo por caso).
 perform pg_temp.fp_ok(pg_temp.fp_despesa(p,sp,'consultar',p1),'C_MARCADO_P1');
 perform pg_temp.fp_negado(pg_temp.fp_despesa(p,sp,'consultar',p2),'C_MARCADO_P2');
 r:=pg_temp.fp_ok(pg_temp.fp_catalogo(p,sp),'C_MARCADO_CATALOGO');
 if jsonb_array_length(r#>'{dados,casos}')<>1 or r#>>'{dados,casos,0,paciente_id}'<>p1::text then raise exception 'C_MARCADO_CASOS %',r; end if;
 if not exists(select 1 from auditoria.evento where ator_usuario_id=q and tipo_objeto='catalogo_financeiro' and resultado='negado') then
  raise exception 'C_NEGATIVA_SEM_AUDITORIA';
 end if;
 raise notice 'FASE_C_NEGATIVAS_OK';
end $$;

-- FASE D ------------------------------------------------------------------------------------
do $$
declare a uuid:='51000000-0000-4000-8000-00000000000a'; sa uuid:='52000000-0000-4000-8000-00000000000a';
 f uuid:='51000000-0000-4000-8000-00000000000f'; sf uuid:='52000000-0000-4000-8000-00000000000f';
 p uuid:='51000000-0000-4000-8000-00000000000b'; sp uuid:='52000000-0000-4000-8000-00000000000b';
 sp2 uuid:='52000000-0000-4000-8000-0000000000b2';
 cp uuid:=current_setting('fp.concessao_p')::uuid; cq uuid:=current_setting('fp.concessao_q')::uuid;
 p1 uuid:='54000000-0000-4000-8000-000000000001'; p2 uuid:='54000000-0000-4000-8000-000000000002'; r jsonb; k text;
begin
 -- Alvo administrador (a própria concessão e a de outro administrador) e conta gerenciada.
 r:=pg_temp.fp_converter(a,sa,current_setting('fp.concessao_a')::uuid,0,'fp-a-propria');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'D_ADMIN_PROPRIA %',r; end if;
 r:=pg_temp.fp_converter(a,sa,current_setting('fp.concessao_a2')::uuid,0,'fp-a-outra');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'D_ADMIN_OUTRO %',r; end if;
 r:=pg_temp.fp_converter(a,sa,current_setting('fp.concessao_g')::uuid,0,'fp-a-gerenciada');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'D_GERENCIADA %',r; end if;
 if (select perfil from public.usuario where id='51000000-0000-4000-8000-0000000000e1')<>'profissional' then
  raise exception 'D_GERENCIADA_ALTERADA';
 end if;
 perform pg_temp.fp_negado(pg_temp.fp_converter(f,sf,cp,0,'fp-f'),'D_FINANCEIRO_NAO_CONVERTE');
 perform pg_temp.fp_negado(pg_temp.fp_converter(p,sp,cp,0,'fp-p'),'D_PROPRIA_CONTA');
 r:=pg_temp.fp_converter(a,sa,cp,0,'fp-a1');
 if r#>>'{erro,codigo}' is distinct from 'vinculo_ativo' then raise exception 'D_VINCULO_ATIVO %',r; end if;
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=a,motivo_revogacao_cifrado=pg_temp.fp_env()
  where id='55000000-0000-4000-8000-00000000000b';
 insert into cadastro.turno(id, paciente_id, profissional_usuario_id, aberto_em, encerrado_em, situacao, parametros)
 values (gen_random_uuid(), p1, p, '2026-11-18T09:00:00Z', '2026-11-18T18:00:00Z', 'encerrado', '{}'::jsonb);
 r:=pg_temp.fp_converter(a,sa,cp,7,'fp-a2');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'D_VERSAO %',r; end if;
 r:=pg_temp.fp_converter(a,sa,cq,0,'fp-a3');
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception 'D_SEM_MARCA %',r; end if;
 r:=pg_temp.fp_ok(pg_temp.fp_converter(a,sa,cp,0,'fp-a4'),'D_CONVERSAO');
 if r#>>'{dados,perfil}'<>'financeiro' or (r->>'repeticao')::boolean then raise exception 'D_RETORNO %',r; end if;
 if (select perfil from public.usuario where id=p)<>'financeiro'
  or (select perfil||habilitado_financeiro::text from identidade.concessao_equipe where id=cp)<>'financeirofalse'
  or (select encerrada_em from identidade.sessao where session_id=sp) is null then
  raise exception 'D_ESTADO_APOS_CONVERSAO';
 end if;
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fp_req')::uuid and resultado='permitido' and acao='api.converter_conta_financeiro') then
  raise exception 'D_SEM_AUDITORIA';
 end if;
 r:=pg_temp.fp_ok(pg_temp.fp_converter(a,sa,cp,0,'fp-a4'),'D_REPETICAO');
 if not (r->>'repeticao')::boolean then raise exception 'D_REPETICAO_NAO_RECONHECIDA %',r; end if;
 -- A sessão antiga deixou de valer; numa sessão nova a conta já opera como Financeiro.
 perform pg_temp.fp_negado(pg_temp.fp_despesa(p,sp,'consultar',p2),'D_SESSAO_ANTIGA');
 -- Nova entrada pela admissão de verdade, não por linha de sessão inserida à mão.
 insert into auth.sessions(id,user_id) values(sp2,p);
 perform pg_temp.fp_claims(p,sp2);
 set local role authenticated;
 r:=api.admitir_sessao_nativa(gen_random_uuid());
 reset role;
 if r#>>'{usuario,perfil}' is distinct from 'financeiro' then raise exception 'D_ADMISSAO %',r; end if;
 -- Reabrir o vínculo revogado da conta convertida é recusado pelo gatilho.
 begin
  update cadastro.acesso_paciente set revogada_em=null,revogado_por_usuario_id=null,motivo_revogacao_cifrado=null
   where id='55000000-0000-4000-8000-00000000000b';
  raise exception 'D_VINCULO_REABERTO';
 exception when insufficient_privilege then null; end;
 perform pg_temp.fp_ok(pg_temp.fp_despesa(p,sp2,'consultar',p2),'D_CONVERTIDO_P2');
 r:=pg_temp.fp_ok(pg_temp.fp_catalogo(f,sf),'D_CATALOGO_HISTORICO');
 if not exists (select 1 from jsonb_array_elements(r#>'{dados,equipe}') x
   where x->>'usuario_id' = p::text and x->>'perfil' = 'financeiro'
     and x->>'tem_historico_profissional' = 'true') then
  raise exception 'D_CATALOGO_PERDEU_TURNO_DO_CONVERTIDO';
 end if;
 update public.usuario set ativo = false where id = p;
 r:=pg_temp.fp_ok(pg_temp.fp_catalogo(f,sf),'D_CATALOGO_INATIVO');
 if not exists (select 1 from jsonb_array_elements(r#>'{dados,equipe}') x
   where x->>'usuario_id' = p::text and x->>'ativo' = 'false'
     and x->>'tem_historico_profissional' = 'true') then
  raise exception 'D_CATALOGO_PERDEU_HISTORICO_DO_INATIVO';
 end if;
 update public.usuario set ativo = true where id = p;
 insert into cadastro.turno(id, paciente_id, profissional_usuario_id, parametros)
 values (gen_random_uuid(), p1, f, '{}'::jsonb);
 r:=pg_temp.fp_ok(pg_temp.fp_catalogo(f,sf),'D_CATALOGO_SEM_TURNO_ENCERRADO');
 if not exists (select 1 from jsonb_array_elements(r#>'{dados,equipe}') x
   where x->>'usuario_id' = f::text and x->>'tem_historico_profissional' = 'false') then
  raise exception 'D_CATALOGO_CONTOU_TURNO_ABERTO';
 end if;
 insert into financeiro.valor_acordado_turno(id, profissional_usuario_id, valor_turno_centavos,
   vigencia, motivo_cifrado, autor_usuario_id)
 values (gen_random_uuid(), f, 10000, daterange('2026-11-01', null), pg_temp.fp_env(), a);
 r:=pg_temp.fp_ok(pg_temp.fp_catalogo(f,sf),'D_CATALOGO_COM_VALOR');
 if not exists (select 1 from jsonb_array_elements(r#>'{dados,equipe}') x
   where x->>'usuario_id' = f::text and x->>'tem_historico_profissional' = 'true') then
  raise exception 'D_CATALOGO_PERDEU_VALOR_REGISTRADO';
 end if;
 r:=pg_temp.fp_clinicas(p,sp2,p1);
 for k in select jsonb_object_keys(r) loop perform pg_temp.fp_negado(r->k,'D_CONVERTIDO_'||upper(k)); end loop;
 raise notice 'FASE_D_CONVERSAO_OK';
end $$;

-- FASE E ------------------------------------------------------------------------------------
-- O catálogo será removido pela reversão do #219. Desfaça antes sua extensão de histórico.
set local role postgres;
\i /repo/supabase/drafts/20261213700000_financeiro_historico_profissional_rollback.sql
reset role;
\i /repo/supabase/drafts/impacto_financeiro_perfil_proprio.sql
-- A reversão do login interno do Financeiro (20261210100000) vem antes: com o caminho interno
-- da audiência presente, a reversão do #219 aborta (âncora divergente), como deve.
\i /repo/supabase/drafts/20261210100000_financeiro_acesso_interno_rollback.sql
\i /repo/supabase/drafts/rollback_financeiro_perfil_proprio.sql
do $$
declare p uuid:='51000000-0000-4000-8000-00000000000b'; f uuid:='51000000-0000-4000-8000-00000000000f';
begin
 if exists(select 1 from public.usuario where perfil='financeiro') or exists(select 1 from identidade.concessao_equipe where perfil='financeiro')
  or (select perfil from public.usuario where id=p)<>'profissional'
  or not (select habilitado_financeiro from identidade.concessao_equipe where usuario_id=f)
  or to_regprocedure('api.financeiro_catalogo_privado(jsonb)') is not null
  or to_regprocedure('api.financeiro_conversao_privado(jsonb)') is not null
  or exists(select 1 from pg_roles where rolname in ('ffcmapp_financeiro_catalogo_owner','ffcmapp_financeiro_conversao_owner'))
  or position('''financeiro''' in (select prosrc from pg_proc where oid='operacao.financeiro_audiencia_privada(uuid,uuid)'::regprocedure))>0
  or position('''financeiro''' in (select prosrc from pg_proc where oid='operacao.financeiro_despesa_privada(jsonb)'::regprocedure))>0
  or position('''financeiro''' in (select prosrc from pg_proc where oid='operacao.criar_concessao_equipe_privado(jsonb)'::regprocedure))>0
  or position('''financeiro''' in (select prosrc from pg_proc where oid='operacao.autorizar_execucao_turno(jsonb,text[])'::regprocedure))>0
  or exists(select 1 from pg_policies where policyname='financeiro_owner_despesa_vinculo' and qual like '%financeiro''%')
  or exists(select 1 from pg_trigger where tgname='acesso_paciente_sem_conta_financeira') then
  raise exception 'E_REVERSAO_INCOMPLETA';
 end if;
 raise notice 'FASE_E_REVERSAO_OK';
end $$;
rollback;
