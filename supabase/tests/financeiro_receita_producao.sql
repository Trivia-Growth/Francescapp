\set ON_ERROR_STOP on
-- 20261208800000_financeiro_receita_familia (J12a, FR-110) sobre o ESQUEMA DE PRODUÇÃO restaurado,
-- depois de todas as migrations novas (scripts/testar-financeiro-receita-producao-local.sh). Tudo
-- numa transação desfeita no fim.
--
-- Fase A: o Financeiro (perfil próprio) registra contrato, mensalidade, avulso sugerido a partir
-- de turno encerrado e recebimento; regras de negócio recusadas; extrato do mês com total
-- cobrado, recebido e turnos sem cobrança.
-- Fase B: a Administradora retifica; a retificação preserva o histórico com autor; nada se
-- apaga nem se reescreve.
-- Fase C: profissional (mesmo marcado no financeiro), CM responsável e família negados pela RPC
-- (com auditoria) e pela leitura direta das tabelas.
-- Fase D: o papel dono não tem privilégio clínico nem lê o conteúdo do turno.
-- Dados fictícios; Vault com chave fictícia; Auth com stand-ins.
\c - supabase_admin
begin;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('42',32),'hex'),'base64'),'ffcmapp.atestado.fr','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.fr') on conflict do nothing;
-- A trilha familiar do Plano lê o HMAC de e-mail antes de decidir: sem ele a recusa seria 55000
-- (configuração), não a negativa de autorização que esta prova exige.
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');

create function pg_temp.fr_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"fr","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
create function pg_temp.fr_claims(ator uuid,sid uuid) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',
  case when (select u.perfil from public.usuario u where u.id=ator)='familia' then 'password' else 'oauth' end)))::text,true)::void $$;
create function pg_temp.fr_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','fr','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Mesmo atestado, com janela escolhida: assinatura válida, só o prazo vencido.
create function pg_temp.fr_assinar_em(e jsonb,acao text,inicio timestamptz,fim timestamptz) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','fr','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',inicio,'expira_em',fim,'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('42',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Colaborador Google: conta, identidade, concessão vinculada do mesmo perfil e sessão vigente.
create function pg_temp.fr_ator(id uuid,sid uuid,perfil text,marca boolean) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em,habilitado_financeiro)
  values(c,pg_temp.fr_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.fr_env(),clock_timestamp(),marca);
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
 return c;
end $$;
create function pg_temp.fr_familia(id uuid,sid uuid) returns void language plpgsql as $$
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,'familia');
 insert into identidade.sessao(session_id,usuario_id,metodo) values(sid,id,'familia');
end $$;
-- Chamada atestada como `authenticated`. Devolve o jsonb, ou {excecao: SQLSTATE} quando a RPC
-- levanta, sempre com o request_id do pedido para conferir a auditoria.
create function pg_temp.fr_rpc(ator uuid,sid uuid,wrapper text,acao text,e jsonb) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=gen_random_uuid();
begin
 perform pg_temp.fr_claims(ator,sid);
 t:=pg_temp.fr_assinar(jsonb_build_object('request_id',req)||e,acao);
 begin
  set local role authenticated;
  execute format('select api.%I($1)',wrapper) into r using t;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('fr_req',req);
end $$;
create function pg_temp.fr_ok(r jsonb,rotulo text) returns jsonb language plpgsql as $$
begin
 if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if;
 return r;
end $$;
-- Negado de verdade: a recusa de autorização (42501 ou sem_permissao), nunca dado nem erro de
-- entrada (22023), que tornaria a negativa vazia.
create function pg_temp.fr_negado(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r ? 'dados' or r->>'ok' = 'true'
  or (r->>'excecao' = '42501' or r#>>'{erro,codigo}' = 'sem_permissao') is not true then
  raise exception '%_NEGATIVA %',rotulo,r;
 end if;
end $$;
-- Chamada da RPC da J12a. `e` recebe chave, digest e auditoria quando é escrita.
create function pg_temp.fr_receita(ator uuid,sid uuid,acao text,e jsonb) returns jsonb language plpgsql as $$
begin
 if acao not in ('api.consultar_receita_caso','api.consultar_extrato_receita','api.sugerir_avulsos') then
  e:=jsonb_build_object('chave_idempotencia','fr-'||gen_random_uuid(),'digest_idempotencia',repeat('c',43),
   'auditoria_id',gen_random_uuid())||e;
 end if;
 return pg_temp.fr_rpc(ator,sid,'financeiro_receita_privado',acao,e);
end $$;
create function pg_temp.fr_conflito(r jsonb,rotulo text) returns void language plpgsql as $$
begin
 if r#>>'{erro,codigo}' is distinct from 'conflito' then raise exception '%_CONFLITO %',rotulo,r; end if;
end $$;

-- Atores: Administradora A; Financeiro F (perfil próprio); profissional P marcado no financeiro
-- e vinculado a P1; profissional Q sem marca, vinculado; CM C (responsável vigente de P1,
-- vinculado); família G vinculada a P1. Casos P1 e P2.
select pg_temp.fr_ator('61000000-0000-4000-8000-00000000000a','62000000-0000-4000-8000-00000000000a','administrador',false);
select pg_temp.fr_ator('61000000-0000-4000-8000-00000000000f','62000000-0000-4000-8000-00000000000f','financeiro',false);
select pg_temp.fr_ator('61000000-0000-4000-8000-00000000000b','62000000-0000-4000-8000-00000000000b','profissional',true);
select pg_temp.fr_ator('61000000-0000-4000-8000-00000000000c','62000000-0000-4000-8000-00000000000c','profissional',false);
select pg_temp.fr_ator('61000000-0000-4000-8000-00000000000d','62000000-0000-4000-8000-00000000000d','profissional',false);
select pg_temp.fr_familia('61000000-0000-4000-8000-000000000006','62000000-0000-4000-8000-000000000006');
insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values('6b000000-0000-4000-8000-000000000001','lote-fr','61000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('6b000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('64000000-0000-4000-8000-000000000001',pg_temp.fr_env(),'61000000-0000-4000-8000-00000000000a'),
 ('64000000-0000-4000-8000-000000000002',pg_temp.fr_env(),'61000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(),'64000000-0000-4000-8000-000000000001',u::uuid,'61000000-0000-4000-8000-00000000000a',pg_temp.fr_env()
 from unnest(array['61000000-0000-4000-8000-00000000000b','61000000-0000-4000-8000-00000000000c',
  '61000000-0000-4000-8000-00000000000d','61000000-0000-4000-8000-000000000006']) u;
with evento as (insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values(gen_random_uuid(),'61000000-0000-4000-8000-00000000000a','fixture','acompanhamento_caso','64000000-0000-4000-8000-000000000001','permitido',gen_random_uuid()) returning id)
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 select gen_random_uuid(),'64000000-0000-4000-8000-000000000001',coalesce((select max(versao) from cadastro.acompanhamento_caso where paciente_id='64000000-0000-4000-8000-000000000001'),0)+1,
  'ativo','61000000-0000-4000-8000-00000000000d',evento.id,'61000000-0000-4000-8000-00000000000a' from evento;
-- Turnos encerrados em novembro: T1 e T2 em P1, T3 em P2; T4 de P1 ainda aberto.
insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,encerrado_em,situacao,parametros) values
 ('67000000-0000-4000-8000-000000000001','64000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-00000000000c','2026-11-10 07:00-03','2026-11-10 19:00-03','encerrado','{}'),
 ('67000000-0000-4000-8000-000000000002','64000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-00000000000c','2026-11-20 07:00-03','2026-11-20 19:00-03','encerrado','{}'),
 ('67000000-0000-4000-8000-000000000003','64000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-00000000000c','2026-11-21 07:00-03','2026-11-21 19:00-03','encerrado','{}');
insert into cadastro.turno(id,paciente_id,profissional_usuario_id,aberto_em,parametros) values
 ('67000000-0000-4000-8000-000000000004','64000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-00000000000c','2026-11-30 07:00-03','{}');

-- FASE A: o Financeiro registra contrato, mensalidade, avulso sugerido e recebimento ----------
do $$
declare f uuid:='61000000-0000-4000-8000-00000000000f'; sf uuid:='62000000-0000-4000-8000-00000000000f';
 p1 uuid:='64000000-0000-4000-8000-000000000001'; p2 uuid:='64000000-0000-4000-8000-000000000002';
 k1 uuid:='68000000-0000-4000-8000-000000000001'; r jsonb; s jsonb; caso jsonb; chave text;
begin
 r:=pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.registrar_contrato_familia',jsonb_build_object('contrato_id',k1,'paciente_id',p1,
  'valor_mensal_centavos',300000,'valor_turno_avulso_centavos',25000,'vigencia_inicio','2026-10-01','vigencia_fim',null,'dia_vencimento',10)),'A_CONTRATO');
 if r#>>'{dados,autor_usuario_id}'<>f::text or (r#>>'{dados,versao}')::int<>1 then raise exception 'A_CONTRATO_LINHA %',r; end if;
 -- Contrato sobreposto no mesmo caso: recusado.
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_contrato_familia',jsonb_build_object('contrato_id',gen_random_uuid(),'paciente_id',p1,
  'valor_mensal_centavos',100,'valor_turno_avulso_centavos',null,'vigencia_inicio','2026-11-01','vigencia_fim','2026-11-30','dia_vencimento',5)),'A_SOBREPOSTO');
 -- Sugestão: T1 e T2 (encerrados em P1); T3 é de outro caso e T4 está aberto.
 s:=pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.sugerir_avulsos',jsonb_build_object('paciente_id',p1,'competencia','2026-11-01')),'A_SUGESTAO');
 if jsonb_array_length(s->'dados')<>2 or s#>>'{dados,0,turno_id}'<>'67000000-0000-4000-8000-000000000001'
  or (select array_agg(k order by k) from jsonb_object_keys(s#>'{dados,0}') k)<>array['aberto_em','cobranca_id','encerrado_em','periodo','turno_id'] then
  raise exception 'A_SUGESTAO_CONTEUDO %',s;
 end if;
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id','69000000-0000-4000-8000-000000000001',
  'paciente_id',p1,'competencia','2026-11-01','tipo','mensalidade','contrato_id',k1,'valor_centavos',300000,'vencimento','2026-11-10')),'A_MENSALIDADE');
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id',p1,'competencia','2026-11-01','tipo','mensalidade','contrato_id',k1,'valor_centavos',300000,'vencimento','2026-11-10')),'A_MENSALIDADE_DUPLA');
 -- Mensalidade de contrato fora da vigência e de outro caso: recusadas.
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id',p1,'competencia','2026-09-01','tipo','mensalidade','contrato_id',k1,'valor_centavos',300000,'vencimento','2026-09-10')),'A_FORA_VIGENCIA');
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id',p2,'competencia','2026-11-01','tipo','mensalidade','contrato_id',k1,'valor_centavos',300000,'vencimento','2026-11-10')),'A_CONTRATO_OUTRO_CASO');
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id','69000000-0000-4000-8000-000000000002',
  'paciente_id',p1,'competencia','2026-11-01','tipo','avulso','origem_tipo','turno','origem_id','67000000-0000-4000-8000-000000000001',
  'descricao_cifrada',pg_temp.fr_env(),'valor_centavos',25000,'vencimento','2026-12-10')),'A_AVULSO');
 -- O mesmo turno não vira dois avulsos; turno de outro caso ou aberto não vira avulso.
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id',p1,'competencia','2026-11-01','tipo','avulso','origem_tipo','turno','origem_id','67000000-0000-4000-8000-000000000001',
  'valor_centavos',25000,'vencimento','2026-12-10')),'A_AVULSO_DUPLO');
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id',p1,'competencia','2026-11-01','tipo','avulso','origem_tipo','turno','origem_id','67000000-0000-4000-8000-000000000003',
  'valor_centavos',25000,'vencimento','2026-12-10')),'A_AVULSO_OUTRO_CASO');
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id',p1,'competencia','2026-11-01','tipo','avulso','origem_tipo','turno','origem_id','67000000-0000-4000-8000-000000000004',
  'valor_centavos',25000,'vencimento','2026-12-10')),'A_AVULSO_ABERTO');
 -- Recebimento idempotente: a mesma chave devolve a mesma linha, sem segunda gravação.
 chave:='fr-receb-1';
 r:=pg_temp.fr_ok(pg_temp.fr_rpc(f,sf,'financeiro_receita_privado','api.registrar_recebimento',jsonb_build_object('recebimento_id','6a000000-0000-4000-8000-000000000001',
  'paciente_id',p1,'cobranca_id','69000000-0000-4000-8000-000000000001','valor_centavos',200000,'data','2026-11-12','forma','pix',
  'referencia_cifrada',pg_temp.fr_env(),'chave_idempotencia',chave,'digest_idempotencia',repeat('r',43),'auditoria_id',gen_random_uuid())),'A_RECEBIMENTO');
 r:=pg_temp.fr_ok(pg_temp.fr_rpc(f,sf,'financeiro_receita_privado','api.registrar_recebimento',jsonb_build_object('recebimento_id','6a000000-0000-4000-8000-000000000001',
  'paciente_id',p1,'cobranca_id','69000000-0000-4000-8000-000000000001','valor_centavos',200000,'data','2026-11-12','forma','pix',
  'referencia_cifrada',pg_temp.fr_env(),'chave_idempotencia',chave,'digest_idempotencia',repeat('r',43),'auditoria_id',gen_random_uuid())),'A_RECEBIMENTO_REPETIDO');
 if r->>'repeticao'<>'true' or (select count(*) from financeiro.recebimento where recebimento_id='6a000000-0000-4000-8000-000000000001')<>1 then
  raise exception 'A_IDEMPOTENCIA %',r;
 end if;
 -- Recebimento apontando cobrança de outro caso: recusado.
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_recebimento',jsonb_build_object('recebimento_id',gen_random_uuid(),
  'paciente_id',p2,'cobranca_id','69000000-0000-4000-8000-000000000001','valor_centavos',100,'data','2026-11-12','forma','pix')),'A_RECEBIMENTO_OUTRO_CASO');
 -- Extrato de novembro: P1 cobrado 3.250,00, recebido 2.000,00, um turno (T2) sem cobrança.
 r:=pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.consultar_extrato_receita',jsonb_build_object('competencia','2026-11-01')),'A_EXTRATO');
 select x into caso from jsonb_array_elements(r#>'{dados,casos}') x where x->>'paciente_id'=p1::text;
 if (caso->>'cobrado_centavos')::bigint<>325000 or (caso->>'recebido_centavos')::bigint<>200000
  or (caso->>'turnos_sem_cobranca')::int<>1 or caso->>'mensalidade_lancada'<>'true'
  or caso#>>'{contrato,contrato_id}'<>k1::text then
  raise exception 'A_EXTRATO_P1 %',caso;
 end if;
 select x into caso from jsonb_array_elements(r#>'{dados,casos}') x where x->>'paciente_id'=p2::text;
 if caso is null or caso->'contrato'<>'null'::jsonb or (caso->>'turnos_sem_cobranca')::int<>1 then raise exception 'A_EXTRATO_P2 %',caso; end if;
 if not exists(select 1 from auditoria.evento where request_id=(r->>'fr_req')::uuid and resultado='permitido' and tipo_objeto='receita_financeira') then
  raise exception 'A_EXTRATO_SEM_AUDITORIA';
 end if;
 raise notice 'FASE_A_FINANCEIRO_REGISTRA_OK';
end $$;

-- A J12b reutiliza os atores, os vínculos e os lançamentos da fase A.
select to_regprocedure('api.financeiro_nota_fiscal_privado(jsonb)') is not null as provar_notas_fiscais \gset
\if :provar_notas_fiscais
\ir financeiro_notas_fiscais_producao.sql
\endif

-- FASE B: retificação preserva o histórico; Administradora lê e escreve -----------------------
do $$
declare a uuid:='61000000-0000-4000-8000-00000000000a'; sa uuid:='62000000-0000-4000-8000-00000000000a';
 f uuid:='61000000-0000-4000-8000-00000000000f'; sf uuid:='62000000-0000-4000-8000-00000000000f';
 p1 uuid:='64000000-0000-4000-8000-000000000001'; r jsonb; caso jsonb;
begin
 -- Administradora corrige o recebimento (2.000,00 → 2.500,00) e cancela o avulso.
 r:=pg_temp.fr_ok(pg_temp.fr_receita(a,sa,'api.retificar_recebimento',jsonb_build_object('recebimento_id','6a000000-0000-4000-8000-000000000001',
  'retificacao_id','6a000000-0000-4000-8000-0000000000f1','cobranca_id','69000000-0000-4000-8000-000000000001','valor_centavos',250000,
  'data','2026-11-12','forma','pix','referencia_cifrada',null,'cancelado',false,'motivo_retificacao_cifrado',pg_temp.fr_env())),'B_RETIFICA_RECEBIMENTO');
 if (r#>>'{dados,versao}')::int<>2 or r#>>'{dados,autor_usuario_id}'<>a::text then raise exception 'B_VERSAO %',r; end if;
 perform pg_temp.fr_ok(pg_temp.fr_receita(a,sa,'api.retificar_cobranca',jsonb_build_object('cobranca_id','69000000-0000-4000-8000-000000000002',
  'retificacao_id','69000000-0000-4000-8000-0000000000f2','descricao_cifrada',null,'valor_centavos',25000,'vencimento','2026-12-10',
  'cancelada',true,'motivo_retificacao_cifrado',pg_temp.fr_env())),'B_CANCELA_AVULSO');
 -- Retificação sem motivo é entrada inválida; de lançamento inexistente é conflito.
 r:=pg_temp.fr_receita(a,sa,'api.retificar_cobranca',jsonb_build_object('cobranca_id','69000000-0000-4000-8000-000000000002',
  'retificacao_id',gen_random_uuid(),'valor_centavos',1,'vencimento','2026-12-10','cancelada',false));
 if r->>'excecao' is distinct from '22023' then raise exception 'B_SEM_MOTIVO %',r; end if;
 perform pg_temp.fr_conflito(pg_temp.fr_receita(a,sa,'api.retificar_contrato_familia',jsonb_build_object('contrato_id',gen_random_uuid(),
  'retificacao_id',gen_random_uuid(),'valor_mensal_centavos',1,'valor_turno_avulso_centavos',null,'vigencia_inicio','2026-01-01',
  'vigencia_fim',null,'dia_vencimento',1,'motivo_retificacao_cifrado',pg_temp.fr_env())),'B_RETIFICA_INEXISTENTE');
 -- Histórico: as duas versões do recebimento continuam, com autor de cada uma.
 r:=pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.consultar_receita_caso',jsonb_build_object('paciente_id',p1)),'B_CASO');
 if (select count(*) from jsonb_array_elements(r#>'{dados,recebimentos}') x where x->>'recebimento_id'='6a000000-0000-4000-8000-000000000001')<>2
  or (select count(*) from jsonb_array_elements(r#>'{dados,cobrancas}'))<>3
  or (select count(distinct x->>'autor_usuario_id') from jsonb_array_elements(r#>'{dados,recebimentos}') x)<>2 then
  raise exception 'B_HISTORICO %',r;
 end if;
 r:=pg_temp.fr_ok(pg_temp.fr_receita(a,sa,'api.consultar_extrato_receita',jsonb_build_object('competencia','2026-11-01')),'B_EXTRATO');
 select x into caso from jsonb_array_elements(r#>'{dados,casos}') x where x->>'paciente_id'=p1::text;
 -- Avulso cancelado sai do cobrado; o turno dele continua decidido (não volta à sugestão).
 if (caso->>'cobrado_centavos')::bigint<>300000 or (caso->>'recebido_centavos')::bigint<>250000 or (caso->>'turnos_sem_cobranca')::int<>1 then
  raise exception 'B_EXTRATO_P1 %',caso;
 end if;
 -- Nada se apaga nem se reescreve, nem pelo dono do banco.
 begin update financeiro.recebimento set valor_centavos=1; raise exception 'B_UPDATE_ACEITO';
 exception when feature_not_supported then null; end;
 begin delete from financeiro.cobranca; raise exception 'B_DELETE_ACEITO';
 exception when feature_not_supported then null; end;
 raise notice 'FASE_B_RETIFICACAO_HISTORICO_OK';
end $$;

-- FASE C: profissional (mesmo marcado), CM e família negados, pela RPC e direto -------------
do $$
declare p1 uuid:='64000000-0000-4000-8000-000000000001'; ator record; acao text; r jsonb; n integer:=0;
begin
 for ator in select * from (values
  ('61000000-0000-4000-8000-00000000000b'::uuid,'62000000-0000-4000-8000-00000000000b'::uuid,'PROFISSIONAL_MARCADO'),
  ('61000000-0000-4000-8000-00000000000c'::uuid,'62000000-0000-4000-8000-00000000000c'::uuid,'PROFISSIONAL'),
  ('61000000-0000-4000-8000-00000000000d'::uuid,'62000000-0000-4000-8000-00000000000d'::uuid,'CM'),
  ('61000000-0000-4000-8000-000000000006'::uuid,'62000000-0000-4000-8000-000000000006'::uuid,'FAMILIA')) v(id,sid,rotulo) loop
  perform pg_temp.fr_negado(pg_temp.fr_receita(ator.id,ator.sid,'api.consultar_receita_caso',jsonb_build_object('paciente_id',p1)),'C_'||ator.rotulo||'_CASO');
  perform pg_temp.fr_negado(pg_temp.fr_receita(ator.id,ator.sid,'api.consultar_extrato_receita',jsonb_build_object('competencia','2026-11-01')),'C_'||ator.rotulo||'_EXTRATO');
  perform pg_temp.fr_negado(pg_temp.fr_receita(ator.id,ator.sid,'api.sugerir_avulsos',jsonb_build_object('paciente_id',p1,'competencia','2026-11-01')),'C_'||ator.rotulo||'_SUGESTAO');
  perform pg_temp.fr_negado(pg_temp.fr_receita(ator.id,ator.sid,'api.registrar_recebimento',jsonb_build_object('recebimento_id',gen_random_uuid(),
   'paciente_id',p1,'cobranca_id',null,'valor_centavos',100,'data','2026-11-12','forma','pix')),'C_'||ator.rotulo||'_RECEBIMENTO');
  perform pg_temp.fr_negado(pg_temp.fr_receita(ator.id,ator.sid,'api.registrar_contrato_familia',jsonb_build_object('contrato_id',gen_random_uuid(),'paciente_id',p1,
   'valor_mensal_centavos',100,'vigencia_inicio','2027-01-01','dia_vencimento',5)),'C_'||ator.rotulo||'_CONTRATO');
  if (select count(*) from auditoria.evento where ator_usuario_id=ator.id and resultado='negado'
   and tipo_objeto in ('receita_financeira','contrato_familia','recebimento'))<>5 then
   raise exception 'C_%_SEM_AUDITORIA',ator.rotulo;
  end if;
  -- Acesso direto às tabelas (PostgREST como authenticated): sem privilégio.
  perform pg_temp.fr_claims(ator.id,ator.sid);
  for acao in select unnest(array['financeiro.contrato_familia','financeiro.cobranca','financeiro.recebimento']) loop
   begin
    set local role authenticated;
    execute format('select count(*) from %s',acao);
    reset role;
    raise exception 'C_%_LEITURA_DIRETA %',ator.rotulo,acao;
   exception when insufficient_privilege then reset role; n:=n+1;
   end;
  end loop;
 end loop;
 if n<>12 then raise exception 'C_DIRETO_CONTAGEM %',n; end if;
 -- Nenhuma gravação negada deixou linha.
 if exists(select 1 from financeiro.contrato_familia where vigencia_inicio='2027-01-01')
  or exists(select 1 from financeiro.recebimento where valor_centavos=100) then raise exception 'C_NEGADO_GRAVOU'; end if;
 raise notice 'FASE_C_NEGATIVAS_OK';
end $$;

-- FASE C2: atestado vencido, conta inativa, sessão revogada e marca do profissional ----------
do $$
declare f uuid:='61000000-0000-4000-8000-00000000000f'; sf uuid:='62000000-0000-4000-8000-00000000000f';
 a uuid:='61000000-0000-4000-8000-00000000000a'; sa uuid:='62000000-0000-4000-8000-00000000000a';
 p uuid:='61000000-0000-4000-8000-00000000000b'; sp uuid:='62000000-0000-4000-8000-00000000000b';
 p1 uuid:='64000000-0000-4000-8000-000000000001'; e jsonb; t jsonb; r jsonb;
begin
 -- O profissional marcado passa na audiência financeira: a negativa da fase C é do perfil.
 perform pg_temp.fr_claims(p,sp);
 if operacao.financeiro_audiencia_privada(p,sp) is not true then raise exception 'C2_MARCADO_SEM_AUDIENCIA'; end if;
 -- Atestado vencido (emitido e expirado no passado): recusado antes de qualquer leitura.
 perform pg_temp.fr_claims(f,sf);
 e:=jsonb_build_object('request_id',gen_random_uuid(),'paciente_id',p1);
 t:=pg_temp.fr_assinar_em(e,'api.consultar_receita_caso',clock_timestamp()-interval '25 seconds',clock_timestamp()-interval '5 seconds');
 begin
  set local role authenticated; r:=api.financeiro_receita_privado(t); reset role;
 exception when others then reset role; r:=jsonb_build_object('excecao',sqlstate); end;
 perform pg_temp.fr_negado(r,'C2_ATESTADO_VENCIDO');
 -- Conta do Financeiro desativada: negada; reativada: volta a ler.
 update public.usuario set ativo=false where id=f;
 perform pg_temp.fr_negado(pg_temp.fr_receita(f,sf,'api.consultar_receita_caso',jsonb_build_object('paciente_id',p1)),'C2_FINANCEIRO_INATIVO');
 update public.usuario set ativo=true where id=f;
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.consultar_receita_caso',jsonb_build_object('paciente_id',p1)),'C2_FINANCEIRO_REATIVADO');
 -- Sessão da Administradora revogada: negada, inclusive para gravar.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id=f,motivo_revogacao_cifrado=pg_temp.fr_env() where session_id=sa;
 perform pg_temp.fr_negado(pg_temp.fr_receita(a,sa,'api.consultar_extrato_receita',jsonb_build_object('competencia','2026-11-01')),'C2_SESSAO_REVOGADA');
 perform pg_temp.fr_negado(pg_temp.fr_receita(a,sa,'api.registrar_recebimento',jsonb_build_object('recebimento_id',gen_random_uuid(),
  'paciente_id',p1,'cobranca_id',null,'valor_centavos',777,'data','2026-11-12','forma','pix')),'C2_SESSAO_REVOGADA_ESCRITA');
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null where session_id=sa;
 -- Administradora desativada: negada.
 update public.usuario set ativo=false where id=a;
 perform pg_temp.fr_negado(pg_temp.fr_receita(a,sa,'api.consultar_receita_caso',jsonb_build_object('paciente_id',p1)),'C2_ADMIN_INATIVA');
 update public.usuario set ativo=true where id=a;
 if exists(select 1 from financeiro.recebimento where valor_centavos=777) then raise exception 'C2_NEGADO_GRAVOU'; end if;
 raise notice 'FASE_C2_REVOGACAO_OK';
end $$;

-- FASE C3: regras de mês e de vigência ------------------------------------------------------
do $$
declare f uuid:='61000000-0000-4000-8000-00000000000f'; sf uuid:='62000000-0000-4000-8000-00000000000f';
 p1 uuid:='64000000-0000-4000-8000-000000000001'; k1 uuid:='68000000-0000-4000-8000-000000000001'; r jsonb;
begin
 -- T2 encerrou em novembro: não vira avulso de dezembro.
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id',p1,'competencia','2026-12-01','tipo','avulso','origem_tipo','turno','origem_id','67000000-0000-4000-8000-000000000002',
  'valor_centavos',25000,'vencimento','2026-12-10')),'C3_AVULSO_OUTRO_MES');
 -- A mensalidade de novembro existe: a vigência não pode passar a começar em dezembro.
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.retificar_contrato_familia',jsonb_build_object('contrato_id',k1,
  'retificacao_id',gen_random_uuid(),'valor_mensal_centavos',300000,'valor_turno_avulso_centavos',25000,'vigencia_inicio','2026-12-01',
  'vigencia_fim',null,'dia_vencimento',10,'motivo_retificacao_cifrado',pg_temp.fr_env())),'C3_VIGENCIA_DEIXA_MENSALIDADE');
 -- Reajuste: encerrar em novembro e registrar outro contrato a partir de dezembro.
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.retificar_contrato_familia',jsonb_build_object('contrato_id',k1,
  'retificacao_id',gen_random_uuid(),'valor_mensal_centavos',300000,'valor_turno_avulso_centavos',25000,'vigencia_inicio','2026-10-01',
  'vigencia_fim','2026-11-30','dia_vencimento',10,'motivo_retificacao_cifrado',pg_temp.fr_env())),'C3_ENCERRA');
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.registrar_contrato_familia',jsonb_build_object('contrato_id',gen_random_uuid(),'paciente_id',p1,
  'valor_mensal_centavos',330000,'valor_turno_avulso_centavos',27000,'vigencia_inicio','2026-12-01','vigencia_fim',null,'dia_vencimento',10)),'C3_REAJUSTE');
 -- Dois contratos no mesmo mês (P2: um termina em 15/01, outro começa em 16/01): só UMA
 -- mensalidade de janeiro, nem pelo segundo contrato, nem em corrida (índice único por caso e mês).
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.registrar_contrato_familia',jsonb_build_object('contrato_id','68000000-0000-4000-8000-0000000000b1',
  'paciente_id','64000000-0000-4000-8000-000000000002','valor_mensal_centavos',200000,'valor_turno_avulso_centavos',null,
  'vigencia_inicio','2027-01-01','vigencia_fim','2027-01-15','dia_vencimento',5)),'C3_CONTRATO_X');
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.registrar_contrato_familia',jsonb_build_object('contrato_id','68000000-0000-4000-8000-0000000000b2',
  'paciente_id','64000000-0000-4000-8000-000000000002','valor_mensal_centavos',260000,'valor_turno_avulso_centavos',null,
  'vigencia_inicio','2027-01-16','vigencia_fim',null,'dia_vencimento',20)),'C3_CONTRATO_Y');
 perform pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id','64000000-0000-4000-8000-000000000002','competencia','2027-01-01','tipo','mensalidade',
  'contrato_id','68000000-0000-4000-8000-0000000000b1','valor_centavos',200000,'vencimento','2027-01-05')),'C3_MENSALIDADE_X');
 perform pg_temp.fr_conflito(pg_temp.fr_receita(f,sf,'api.registrar_cobranca',jsonb_build_object('cobranca_id',gen_random_uuid(),
  'paciente_id','64000000-0000-4000-8000-000000000002','competencia','2027-01-01','tipo','mensalidade',
  'contrato_id','68000000-0000-4000-8000-0000000000b2','valor_centavos',260000,'vencimento','2027-01-20')),'C3_MENSALIDADE_DUPLA_OUTRO_CONTRATO');
 if (select count(*) from financeiro.cobranca where paciente_id='64000000-0000-4000-8000-000000000002'
   and competencia='2027-01-01' and tipo='mensalidade')<>1 then raise exception 'C3_MENSALIDADE_DUPLA_GRAVADA'; end if;
 -- O índice segura também a escrita direta do dono, sem passar pela RPC.
 begin
  insert into financeiro.cobranca(id,cobranca_id,versao,paciente_id,competencia,tipo,contrato_id,valor_centavos,vencimento,autor_usuario_id)
   values(gen_random_uuid(),gen_random_uuid(),1,'64000000-0000-4000-8000-000000000002','2027-01-01','mensalidade',
    '68000000-0000-4000-8000-0000000000b2',260000,'2027-01-20',f);
  raise exception 'C3_INDICE_ACEITOU_DUPLA';
 exception when unique_violation then null; end;
 -- O extrato de janeiro dá a mensalidade como lançada para o caso (o botão não reaparece).
 r:=pg_temp.fr_ok(pg_temp.fr_receita(f,sf,'api.consultar_extrato_receita',jsonb_build_object('competencia','2027-01-01')),'C3_EXTRATO_JANEIRO');
 if (select x->>'mensalidade_lancada' from jsonb_array_elements(r#>'{dados,casos}') x
   where x->>'paciente_id'='64000000-0000-4000-8000-000000000002') is distinct from 'true' then
  raise exception 'C3_EXTRATO_JANEIRO %',r;
 end if;
 raise notice 'FASE_C3_REGRAS_OK';
end $$;

-- FASE D: o papel dono não lê tabela clínica nem conteúdo do turno ---------------------------
do $$ begin
 if has_table_privilege('ffcmapp_financeiro_receita_owner','cadastro.diario_registro_versao','select') is not false
  or has_column_privilege('ffcmapp_financeiro_receita_owner','cadastro.turno','parametros','select')
  or has_column_privilege('ffcmapp_financeiro_receita_owner','cadastro.turno','profissional_usuario_id','select')
  or has_table_privilege('ffcmapp_financeiro_receita_owner','cadastro.acesso_paciente','select')
  or has_function_privilege('authenticated','api.financeiro_receita_privado(jsonb)','execute') is not true
  or has_function_privilege('anon','api.financeiro_receita_privado(jsonb)','execute')
  or has_table_privilege('authenticated','financeiro.recebimento','select') then
  raise exception 'D_PRIVILEGIOS %',(select array_agg(privilege_type) from information_schema.role_table_grants where grantee='ffcmapp_financeiro_receita_owner');
 end if;
 raise notice 'FASE_D_PRIVILEGIOS_OK';
end $$;
rollback;
