\set ON_ERROR_STOP on
-- 20261219200000_nome_equipe sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de todas as migrations
-- novas (scripts/testar-nome-equipe-producao-local.sh). Transação desfeita no fim. Dados
-- fictícios [TESTE]; Vault com chave fictícia; Auth com stand-ins. Auxiliares `rv_*` copiados de
-- supabase/tests/varias_sessoes_producao.sql.
--
-- Fase 1: compatibilidade — sem `com_nome` as três listas respondem como antes (nenhuma chave
--   `nome`), para a Edge publicada continuar válida entre a migration e a Edge nova.
-- Fase 2: com `com_nome` a Administradora recebe o nome cifrado: da concessão, senão do acesso
--   gerenciado (com o operacao_id do AAD), senão nulo. Pedido malformado é recusado.
-- Fase 3: convite grava o nome; convite sem nome segue válido; envelope malformado é recusado.
-- Fase 4: correção pela Administradora: grava, audita, repete idempotente, recusa versão velha e
--   chave reaproveitada; a concessão passa a valer sobre o acesso gerenciado.
-- Fase 5: negativas — Profissional, Financeiro e Família não listam com nome nem corrigem; nome
--   inalterado e recusa auditada.
-- Fase 6: acesso direto — ninguém fora dos donos lê a coluna; `authenticated` não executa as
--   funções internas; dono novo sem login nem BYPASSRLS; SECURITY e search_path fixos.
\c - supabase_admin
begin;
alter table auth.users add column if not exists banned_until timestamptz;
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('44',32),'hex'),'base64'),'ffcmapp.atestado.rv','fixture') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.rv') on conflict do nothing;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');

create function pg_temp.rv_env() returns jsonb language sql as $$ select '{"formato":1,"key_id":"rv","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;
-- Envelope fictício distinguível pelo ciphertext (o banco não decifra; só guarda e devolve).
create function pg_temp.nm_env(marca text) returns jsonb language sql as $$
 select jsonb_build_object('formato',1,'key_id','rv','nonce','bbbbbbbbbbbbbbbb','ciphertext',marca,'tag','bbbbbbbbbbbbbbbbbbbbbb') $$;
create function pg_temp.rv_claims(ator uuid,sid uuid,metodo text) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',ator,'role','authenticated','session_id',sid,
  'amr',jsonb_build_array(jsonb_build_object('method',metodo)))::text,true)::void $$;
create function pg_temp.rv_assinar(e jsonb,acao text,chave text default repeat('44',32)) returns jsonb language plpgsql as $$
declare entrada text:=e::text;d jsonb;texto text;mac text;begin
 d:=jsonb_build_object('key_id','rv','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id','operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds','digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(chave,'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;
-- Conta de equipe com concessão Google vinculada e sessão admitida.
create function pg_temp.rv_ator(id uuid,sid uuid,perfil text) returns uuid language plpgsql as $$
#variable_conflict use_variable
declare c uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sid,id);
 insert into public.usuario(id,perfil) values(id,perfil);
 insert into auth.identities(provider_id,user_id,identity_data,provider) values('g-'||id,id,
  jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,'custom_claims',jsonb_build_object('hd','example.test')),'google');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,vinculada_em)
  values(c,pg_temp.rv_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.rv_env(),clock_timestamp());
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo) values(sid,id,c,1,'google_workspace');
 return c;
end $$;
-- Chamada atestada como `authenticated`; {excecao: SQLSTATE} quando a RPC levanta.
create function pg_temp.rv_rpc(ator uuid,sid uuid,wrapper text,acao text,e jsonb) returns jsonb language plpgsql as $$
declare t jsonb; r jsonb; req uuid:=coalesce((e->>'request_id')::uuid,gen_random_uuid());
begin
 perform pg_temp.rv_claims(ator,sid,'oauth');
 t:=pg_temp.rv_assinar(jsonb_build_object('request_id',req)||e,acao);
 begin
  set local role authenticated;
  execute format('select api.%I($1)',wrapper) into r using t;
  reset role;
 exception when others then
  reset role;
  r:=jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 return coalesce(r,'{}'::jsonb)||jsonb_build_object('rv_req',req);
end $$;
create function pg_temp.rv_ok(r jsonb,rotulo text) returns jsonb language plpgsql as $$
begin if r->>'ok' is distinct from 'true' then raise exception '%_POSITIVA %',rotulo,r; end if; return r; end $$;
create function pg_temp.rv_codigo(r jsonb,codigo text,rotulo text) returns void language plpgsql as $$
begin
 if r ? 'dados' or r->>'ok' = 'true' or r#>>'{erro,codigo}' is distinct from codigo then raise exception '%_NEGATIVA %',rotulo,r; end if;
end $$;
create function pg_temp.nm_excecao(r jsonb,estado text,rotulo text) returns void language plpgsql as $$
begin if r->>'excecao' is distinct from estado or r ? 'dados' then raise exception '%_EXCECAO_ESPERADA % %',rotulo,estado,r; end if; end $$;
create function pg_temp.rv_auditoria(uuid,text,text) returns boolean language sql as $$
 select exists(select 1 from auditoria.evento e where e.request_id=$1 and e.acao=$2 and e.resultado=$3) $$;

-- As três listas, pela mesma ação que a Edge usa. `extra` acrescenta (ou não) o pedido de nome.
create function pg_temp.nm_listar(ator uuid,sid uuid,lista text,extra jsonb default '{}') returns jsonb language sql as $$
 select case lista
  when 'equipe' then pg_temp.rv_rpc(ator,sid,'listar_concessoes_equipe_privado','api.listar_concessoes_equipe',jsonb_build_object('limite',100)||extra)
  when 'crise' then pg_temp.rv_rpc(ator,sid,'habilitacao_plano_crise_privado','api.listar_habilitacao_plano_crise',extra)
  else pg_temp.rv_rpc(ator,sid,'financeiro_concessao_privado','api.listar_concessao_financeira',extra) end $$;
create function pg_temp.nm_itens(r jsonb,lista text) returns jsonb language sql as $$
 select case lista when 'equipe' then r#>'{dados,itens}' else r->'dados' end $$;
create function pg_temp.nm_item(r jsonb,lista text,concessao uuid) returns jsonb language sql as $$
 select i from jsonb_array_elements(pg_temp.nm_itens(r,lista)) i where i->>'concessao_id'=concessao::text $$;
create function pg_temp.nm_gravar(ator uuid,sid uuid,alvo uuid,nome jsonb,versao integer,chave text,digest text default repeat('d',43)) returns jsonb language sql as $$
 select pg_temp.rv_rpc(ator,sid,'nome_concessao_equipe_privado','api.gravar_nome_concessao_equipe',
  jsonb_build_object('concessao_id',alvo,'nome',nome,'versao_esperada',versao,'chave_idempotencia',chave,
   'digest_idempotencia',digest,'auditoria_id',gen_random_uuid())) $$;

-- Atores [TESTE]: A Administradora (Google); P Profissional; F Financeiro; M Família.
-- Alvos: X convite pendente sem nome; I profissional com acesso gerenciado (nome no acesso).
do $$
declare a uuid:='3a100000-0000-4000-8000-00000000000a'; i uuid:='3a100000-0000-4000-8000-0000000000e1';
 x uuid:='3a300000-0000-4000-8000-0000000000c1'; ci uuid; m uuid:='3a100000-0000-4000-8000-0000000000f1';
begin
 perform pg_temp.rv_ator(a,'3a200000-0000-4000-8000-00000000000a','administrador');
 perform pg_temp.rv_ator('3a100000-0000-4000-8000-0000000000b1','3a200000-0000-4000-8000-0000000000b1','profissional');
 perform pg_temp.rv_ator('3a100000-0000-4000-8000-0000000000d1','3a200000-0000-4000-8000-0000000000d1','financeiro');
 ci:=pg_temp.rv_ator(i,'3a200000-0000-4000-8000-0000000000e1','profissional');
 insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,
  funcao,metodo,estado,subject_google,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values('3a400000-0000-4000-8000-0000000000e1',i,pg_temp.nm_env('NomeAcesso'),pg_temp.rv_env(),pg_temp.rv_env(),repeat('h',43),
  'profissional','google_workspace','ativo','g-'||i,ci,a,'fixture-nome-equipe',repeat('v',43));
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,criado_por_usuario_id,motivo_cifrado)
  values(x,pg_temp.rv_env(),repeat('x',43),'profissional','google_workspace','pendente',a,pg_temp.rv_env());
 -- Família: conta Auth com sessão, sem concessão de equipe.
 insert into auth.users(id,email,email_confirmed_at,aud,role) values(m,m::text||'@example.test',clock_timestamp(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values('3a200000-0000-4000-8000-0000000000f1',m);
 insert into public.usuario(id,perfil) values(m,'familia');
end $$;
create function pg_temp.nm_a() returns uuid language sql as $$ select '3a100000-0000-4000-8000-00000000000a'::uuid $$;
create function pg_temp.nm_sa() returns uuid language sql as $$ select '3a200000-0000-4000-8000-00000000000a'::uuid $$;
create function pg_temp.nm_x() returns uuid language sql as $$ select '3a300000-0000-4000-8000-0000000000c1'::uuid $$;
create function pg_temp.nm_ci() returns uuid language sql as $$
 select concessao_id from identidade.acesso_gerenciado where operacao_id='3a400000-0000-4000-8000-0000000000e1' $$;

-- Fase 1 -------------------------------------------------------------------------------------
do $$
declare lista text; r jsonb;
begin
 foreach lista in array array['equipe','crise','financeiro'] loop
  r:=pg_temp.rv_ok(pg_temp.nm_listar(pg_temp.nm_a(),pg_temp.nm_sa(),lista),'1_'||lista);
  if jsonb_array_length(pg_temp.nm_itens(r,lista))<5 then raise exception '1_POUCOS_ITENS % %',lista,r; end if;
  if exists(select 1 from jsonb_array_elements(pg_temp.nm_itens(r,lista)) i where i ? 'nome') then
   raise exception '1_NOME_SEM_PEDIDO % %',lista,r;
  end if;
 end loop;
 raise notice 'NM_FASE_1_COMPATIVEL_OK';
end $$;

-- Fase 2 -------------------------------------------------------------------------------------
do $$
declare lista text; r jsonb; item jsonb;
begin
 foreach lista in array array['equipe','crise','financeiro'] loop
  r:=pg_temp.rv_ok(pg_temp.nm_listar(pg_temp.nm_a(),pg_temp.nm_sa(),lista,'{"com_nome":true}'),'2_'||lista);
  if exists(select 1 from jsonb_array_elements(pg_temp.nm_itens(r,lista)) i where not i ? 'nome') then
   raise exception '2_ITEM_SEM_CHAVE_NOME % %',lista,r;
  end if;
  item:=pg_temp.nm_item(r,lista,pg_temp.nm_ci());
  if item->'nome' is distinct from jsonb_build_object('origem','acesso','operacao_id','3a400000-0000-4000-8000-0000000000e1','cifra',pg_temp.nm_env('NomeAcesso')) then
   raise exception '2_NOME_DO_ACESSO % %',lista,item;
  end if;
  item:=pg_temp.nm_item(r,lista,pg_temp.nm_x());
  if item->'nome' is distinct from 'null'::jsonb then raise exception '2_SEM_NOME_NULO % %',lista,item; end if;
  -- Pedido malformado: só `true` vale.
  r:=pg_temp.nm_listar(pg_temp.nm_a(),pg_temp.nm_sa(),lista,'{"com_nome":false}');
  if r ? 'dados' or r->>'excecao' is null then raise exception '2_COM_NOME_FALSO % %',lista,r; end if;
 end loop;
 -- Gravar a marca não aceita o pedido de nome.
 r:=pg_temp.rv_rpc(pg_temp.nm_a(),pg_temp.nm_sa(),'habilitacao_plano_crise_privado','api.gravar_habilitacao_plano_crise',
  jsonb_build_object('concessao_id',pg_temp.nm_x(),'habilitado',false,'versao_esperada',0,'chave_idempotencia','nm-crise',
   'digest_idempotencia',repeat('c',43),'auditoria_id',gen_random_uuid(),'com_nome',true));
 perform pg_temp.nm_excecao(r,'22023','2_GRAVAR_CRISE_COM_NOME');
 raise notice 'NM_FASE_2_LISTAS_COM_NOME_OK';
end $$;

-- Fase 3 -------------------------------------------------------------------------------------
create function pg_temp.nm_convite(id uuid,reserva uuid,extra jsonb) returns jsonb language plpgsql as $$
#variable_conflict use_variable
declare a uuid:=pg_temp.nm_a(); digest text:=rpad(replace(id::text,'-',''),43,'z');
begin
 insert into operacao.barreira_concessao_equipe(ator_usuario_id,epoca,reserva_atual) values(a,1,reserva)
  on conflict (ator_usuario_id) do update set epoca=1,reserva_atual=reserva,resultado_pendente=null;
 insert into operacao.reserva_concessao_equipe(id,ator_usuario_id,epoca,estado) values(reserva,a,1,'aberta');
 return pg_temp.rv_rpc(a,pg_temp.nm_sa(),'criar_concessao_equipe_privado','api.criar_concessao_equipe',jsonb_build_object(
  'concessao_id',id,'email',pg_temp.rv_env(),'email_hmac',rpad(replace(id::text,'-',''),43,'e'),'perfil','profissional',
  'metodo','google_workspace','auditoria_id',gen_random_uuid(),'chave_idempotencia','nm-convite-'||id,'digest_idempotencia',digest,
  'motivo',pg_temp.rv_env(),'versao_idempotencia','v1',
  'candidatos_idempotencia',jsonb_build_object('v1',jsonb_build_object('concessao_id',id,'digest_idempotencia',digest)),
  'reserva_id',reserva,'geracao_reserva',1)||extra);
end $$;
do $$
declare r jsonb; com uuid:='3a300000-0000-4000-8000-0000000000c2'; sem uuid:='3a300000-0000-4000-8000-0000000000c3';
 ruim uuid:='3a300000-0000-4000-8000-0000000000c4';
begin
 r:=pg_temp.rv_ok(pg_temp.nm_convite(com,'3a500000-0000-4000-8000-000000000001',jsonb_build_object('nome',pg_temp.nm_env('NomeConvite'))),'3_CONVITE_COM_NOME');
 if r->'dados' ? 'nome' then raise exception '3_RESPOSTA_MUDOU %',r; end if;
 if (select nome_cifrado from identidade.concessao_equipe where id=com) is distinct from pg_temp.nm_env('NomeConvite') then
  raise exception '3_NOME_NAO_GRAVADO';
 end if;
 r:=pg_temp.rv_ok(pg_temp.nm_convite(sem,'3a500000-0000-4000-8000-000000000002','{}'),'3_CONVITE_SEM_NOME');
 if (select nome_cifrado from identidade.concessao_equipe where id=sem) is not null then raise exception '3_SEM_NOME_GRAVOU'; end if;
 r:=pg_temp.nm_convite(ruim,'3a500000-0000-4000-8000-000000000003',jsonb_build_object('nome',pg_temp.nm_env('Nome')-'tag'));
 perform pg_temp.nm_excecao(r,'22023','3_ENVELOPE_SEM_TAG');
 r:=pg_temp.nm_convite(ruim,'3a500000-0000-4000-8000-000000000004','{"nome":"Ana"}');
 perform pg_temp.nm_excecao(r,'22023','3_NOME_EM_CLARO');
 if exists(select 1 from identidade.concessao_equipe where id=ruim) then raise exception '3_CONVITE_RUIM_GRAVOU'; end if;
 r:=pg_temp.rv_ok(pg_temp.nm_listar(pg_temp.nm_a(),pg_temp.nm_sa(),'equipe','{"com_nome":true}'),'3_LISTA');
 if pg_temp.nm_item(r,'equipe',com)->'nome' is distinct from jsonb_build_object('origem','concessao','cifra',pg_temp.nm_env('NomeConvite')) then
  raise exception '3_LISTA_NOME_CONVITE %',r;
 end if;
 raise notice 'NM_FASE_3_CONVITE_OK';
end $$;

-- Fase 4 -------------------------------------------------------------------------------------
do $$
declare r jsonb; x uuid:=pg_temp.nm_x(); lista text;
begin
 r:=pg_temp.rv_ok(pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),x,pg_temp.nm_env('NomeX'),0,'nm-x-1'),'4_GRAVAR');
 if r->'dados' is distinct from jsonb_build_object('concessao_id',x,'nome',pg_temp.nm_env('NomeX'),'versao',1) then raise exception '4_RESPOSTA %',r; end if;
 if not pg_temp.rv_auditoria((r->>'rv_req')::uuid,'api.gravar_nome_concessao_equipe','permitido') then raise exception '4_AUDITORIA_PERMITIDO'; end if;
 if exists(select 1 from auditoria.evento e where e.request_id=(r->>'rv_req')::uuid and e.objeto_id is distinct from x) then raise exception '4_AUDITORIA_OBJETO'; end if;
 -- Repetição idempotente: mesma chave e mesmo digest devolvem o mesmo resultado, sem nova versão.
 r:=pg_temp.rv_ok(pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),x,pg_temp.nm_env('NomeX'),0,'nm-x-1'),'4_REPETIR');
 if (r#>>'{dados,versao}')::int<>1 then raise exception '4_REPETICAO_VERSAO %',r; end if;
 -- Mesma chave com outro conteúdo.
 r:=pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),x,pg_temp.nm_env('Outro'),0,'nm-x-1',repeat('o',43));
 perform pg_temp.rv_codigo(r,'conflito_idempotencia','4_CHAVE_REAPROVEITADA');
 -- Versão velha (outra Administradora já corrigiu).
 r:=pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),x,pg_temp.nm_env('Outro'),0,'nm-x-2');
 perform pg_temp.rv_codigo(r,'conflito','4_VERSAO_VELHA');
 if not pg_temp.rv_auditoria((r->>'rv_req')::uuid,'api.gravar_nome_concessao_equipe','negado') then raise exception '4_AUDITORIA_NEGADO'; end if;
 r:=pg_temp.rv_ok(pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),x,pg_temp.nm_env('NomeX2'),1,'nm-x-3'),'4_CORRIGIR');
 -- Envelope malformado, nome em claro, alvo inexistente.
 perform pg_temp.nm_excecao(pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),x,pg_temp.nm_env('Y')-'tag',2,'nm-x-4'),'23514','4_SEM_TAG');
 perform pg_temp.nm_excecao(pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),x,'"Ana"',2,'nm-x-5'),'22023','4_EM_CLARO');
 perform pg_temp.rv_codigo(pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),gen_random_uuid(),pg_temp.nm_env('Z'),0,'nm-x-6'),'conflito','4_ALVO_INEXISTENTE');
 -- Atestado de outra ação não grava.
 perform pg_temp.nm_excecao(pg_temp.rv_rpc(pg_temp.nm_a(),pg_temp.nm_sa(),'nome_concessao_equipe_privado','api.listar_concessoes_equipe',
  jsonb_build_object('concessao_id',x,'nome',pg_temp.nm_env('W'),'versao_esperada',2,'chave_idempotencia','nm-x-7',
   'digest_idempotencia',repeat('d',43),'auditoria_id',gen_random_uuid())),'42501','4_OUTRA_ACAO');
 if (select nome_cifrado from identidade.concessao_equipe where id=x) is distinct from pg_temp.nm_env('NomeX2')
  or (select nome_versao from identidade.concessao_equipe where id=x)<>2 then raise exception '4_ESTADO_FINAL'; end if;
 -- Corrigir quem tem nome no acesso: a concessão passa a valer nas três listas.
 perform pg_temp.rv_ok(pg_temp.nm_gravar(pg_temp.nm_a(),pg_temp.nm_sa(),pg_temp.nm_ci(),pg_temp.nm_env('NomeCorrigido'),0,'nm-i-1'),'4_CORRIGIR_ACESSO');
 foreach lista in array array['equipe','crise','financeiro'] loop
  r:=pg_temp.rv_ok(pg_temp.nm_listar(pg_temp.nm_a(),pg_temp.nm_sa(),lista,'{"com_nome":true}'),'4_'||lista);
  if pg_temp.nm_item(r,lista,pg_temp.nm_ci())->'nome' is distinct from jsonb_build_object('origem','concessao','cifra',pg_temp.nm_env('NomeCorrigido'))
   or pg_temp.nm_item(r,lista,x)->'nome' is distinct from jsonb_build_object('origem','concessao','cifra',pg_temp.nm_env('NomeX2')) then
   raise exception '4_PRECEDENCIA % %',lista,r;
  end if;
 end loop;
 -- A correção não mexe em versão da concessão (sessões admitidas continuam válidas) nem no acesso.
 if (select versao from identidade.concessao_equipe where id=pg_temp.nm_ci())<>1
  or (select nome_cifrado from identidade.acesso_gerenciado where operacao_id='3a400000-0000-4000-8000-0000000000e1') is distinct from pg_temp.nm_env('NomeAcesso') then
  raise exception '4_EFEITO_COLATERAL';
 end if;
 raise notice 'NM_FASE_4_CORRECAO_OK';
end $$;

-- Fase 5 -------------------------------------------------------------------------------------
do $$
declare r jsonb; lista text; ator uuid; sid uuid; x uuid:=pg_temp.nm_x(); n integer:=0;
begin
 for ator,sid in values
  ('3a100000-0000-4000-8000-0000000000b1'::uuid,'3a200000-0000-4000-8000-0000000000b1'::uuid),
  ('3a100000-0000-4000-8000-0000000000d1','3a200000-0000-4000-8000-0000000000d1'),
  ('3a100000-0000-4000-8000-0000000000f1','3a200000-0000-4000-8000-0000000000f1') loop
  n:=n+1;
  foreach lista in array array['equipe','crise','financeiro'] loop
   r:=pg_temp.nm_listar(ator,sid,lista,'{"com_nome":true}');
   if r ? 'dados' or r->>'ok'='true' then raise exception '5_LISTA_% % %',n,lista,r; end if;
  end loop;
  r:=pg_temp.nm_gravar(ator,sid,x,pg_temp.nm_env('Intruso'),2,'nm-intruso-'||n);
  perform pg_temp.rv_codigo(r,'sem_permissao','5_GRAVAR_'||n);
  if not pg_temp.rv_auditoria((r->>'rv_req')::uuid,'api.gravar_nome_concessao_equipe','negado') then raise exception '5_AUDITORIA_%',n; end if;
 end loop;
 if (select nome_cifrado from identidade.concessao_equipe where id=x) is distinct from pg_temp.nm_env('NomeX2') then raise exception '5_NOME_MUDOU'; end if;
 -- Profissional também não corrige o próprio nome por aqui (só a Administradora).
 perform pg_temp.rv_codigo(pg_temp.nm_gravar('3a100000-0000-4000-8000-0000000000b1','3a200000-0000-4000-8000-0000000000b1',
  (select id from identidade.concessao_equipe where usuario_id='3a100000-0000-4000-8000-0000000000b1'),pg_temp.nm_env('Proprio'),0,'nm-proprio'),
  'sem_permissao','5_PROPRIO');
 raise notice 'NM_FASE_5_NEGATIVAS_OK';
end $$;

-- Fase 6 -------------------------------------------------------------------------------------
do $$
declare leitores text[]; esperado text[]:=array['ffcmapp_financeiro_concessao_owner','ffcmapp_habilitacao_crise_owner',
 'ffcmapp_listar_equipe_owner','ffcmapp_nome_equipe_owner'];
begin
 -- Nenhum leitor novo: quem lê o nome já lia o e-mail cifrado da mesma linha (inclusive os papéis
 -- globais de leitura da plataforma), exceto o dono da correção, que não lê o e-mail.
 select array_agg(r.rolname order by r.rolname) into leitores from pg_roles r
  where not r.rolsuper and r.rolname not in ('postgres','supabase_admin')
   and has_column_privilege(r.oid,'identidade.concessao_equipe','nome_cifrado','select')
   and not has_column_privilege(r.oid,'identidade.concessao_equipe','email_cifrado','select');
 if leitores is distinct from array['ffcmapp_nome_equipe_owner'] then raise exception '6_LEITORES_NOVOS %',leitores; end if;
 if exists(select 1 from unnest(esperado) e where not has_column_privilege(e,'identidade.concessao_equipe','nome_cifrado','select')) then
  raise exception '6_DONOS_SEM_LEITURA';
 end if;
 -- Quem lê o e-mail por outro caminho não ganha o nome: API, Família, Financeiro e o catálogo dele.
 if exists(select 1 from unnest(array['authenticated','anon','service_role','ffcmapp_financeiro_catalogo_owner',
   'ffcmapp_financeiro_conversao_owner','ffcmapp_criar_equipe_owner','ffcmapp_acessos_owner']) p
   where has_column_privilege(p,'identidade.concessao_equipe','nome_cifrado','select')) then
  raise exception '6_LEITOR_INDEVIDO';
 end if;
 select array_agg(r.rolname order by r.rolname) into leitores from pg_roles r
  where not r.rolsuper and r.rolname not in ('postgres','supabase_admin')
   and has_column_privilege(r.oid,'identidade.concessao_equipe','nome_cifrado','update')
   and not has_column_privilege(r.oid,'identidade.concessao_equipe','email_cifrado','update');
 if leitores is distinct from array['ffcmapp_nome_equipe_owner'] then raise exception '6_ESCRITORES_NOME %',leitores; end if;
 if exists(select 1 from unnest(array['authenticated','anon','service_role','ffcmapp_listar_equipe_owner',
   'ffcmapp_habilitacao_crise_owner','ffcmapp_financeiro_concessao_owner','ffcmapp_criar_equipe_owner']) p
   where has_column_privilege(p,'identidade.concessao_equipe','nome_cifrado','update')) then
  raise exception '6_ESCRITOR_INDEVIDO';
 end if;
 if has_function_privilege('authenticated','operacao.gravar_nome_concessao_equipe_privada(jsonb)','execute')
  or has_function_privilege('authenticated','identidade.nome_equipe_cifrado(uuid,jsonb)','execute')
  or has_function_privilege('anon','api.nome_concessao_equipe_privado(jsonb)','execute')
  or has_function_privilege('service_role','api.nome_concessao_equipe_privado(jsonb)','execute')
  or not has_function_privilege('authenticated','api.nome_concessao_equipe_privado(jsonb)','execute') then
  raise exception '6_EXECUCAO';
 end if;
 if exists(select 1 from pg_roles where rolname='ffcmapp_nome_equipe_owner' and (rolcanlogin or rolbypassrls or rolsuper or rolinherit))
  -- A participação automática do criador (ADMIN, sem herança nem SET) existe em todo dono;
  -- o que não pode sobrar é herança ou SET do migrador.
  or pg_has_role('postgres','ffcmapp_nome_equipe_owner','USAGE')
  or pg_has_role('postgres','ffcmapp_nome_equipe_owner','SET') then
  raise exception '6_DONO';
 end if;
 if (select not prosecdef or proconfig is distinct from array['search_path=""','row_security=on'] from pg_proc where oid='api.nome_concessao_equipe_privado(jsonb)'::regprocedure)
  or (select prosecdef or proconfig is distinct from array['search_path=""'] from pg_proc where oid='operacao.gravar_nome_concessao_equipe_privada(jsonb)'::regprocedure)
  or (select prosecdef or proconfig is distinct from array['search_path=""'] from pg_proc where oid='identidade.nome_equipe_cifrado(uuid,jsonb)'::regprocedure) then
  raise exception '6_FUNCOES';
 end if;
 -- `authenticated` não lê a coluna nem o acesso gerenciado diretamente.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.nm_a(),'role','authenticated','session_id',pg_temp.nm_sa())::text,true);
 set local role authenticated;
 begin
  perform nome_cifrado from identidade.concessao_equipe limit 1;
  reset role; raise exception '6_LEITURA_DIRETA';
 exception when insufficient_privilege then reset role;
 end;
 set local role authenticated;
 begin
  perform nome_cifrado from identidade.acesso_gerenciado limit 1;
  reset role; raise exception '6_LEITURA_ACESSO';
 exception when insufficient_privilege then reset role;
 end;
 raise notice 'NM_FASE_6_ACESSO_DIRETO_OK';
end $$;
rollback;
