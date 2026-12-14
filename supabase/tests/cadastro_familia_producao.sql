-- [TESTE] 2C-1 (jornada #59): a família corrige o nome de preferência; a equipe vê e desfaz.
-- Roda no ensaio sobre o esquema de produção (`verificar:base-producao`, glob *_producao.sql),
-- depois da migration 20261219980000. Só dados e envelopes fictícios; tudo em rollback.
-- Contas da fixture da ficha: A (Administradora), C (CM titular), P (profissional com vínculo),
-- S (profissional sem vínculo), F (financeiro), M (família, sessão dedicada) no caso 1; o caso 2
-- não tem vínculo de ninguém. Acrescenta M2 (outra família dedicada) e M3 (família com conta
-- gerenciada) no caso 1.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

insert into tf_ator values
 ('M2','7f000000-0000-4000-8000-0000000000e2','7f100000-0000-4000-8000-0000000000e2','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo='M2';
insert into auth.sessions(id,user_id) select sid,id from tf_ator where rotulo='M2';
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo='M2';
insert into identidade.sessao(session_id,usuario_id,metodo) select sid,id,'familia' from tf_ator where rotulo='M2';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',id,
    '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo='M2';

insert into tf_ator values
 ('M3','7f000000-0000-4000-8000-0000000000e4','7f100000-0000-4000-8000-0000000000e4','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo='M3';
insert into auth.sessions(id,user_id) select sid,id from tf_ator where rotulo='M3';
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo='M3';
insert into auth.identities(provider_id,user_id,identity_data,provider)
  select 'g-'||id,id,jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,
    'custom_claims',jsonb_build_object('hd','example.test')),'google' from tf_ator where rotulo='M3';
insert into identidade.sessao(session_id,usuario_id,metodo) select sid,id,'google_workspace' from tf_ator where rotulo='M3';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',id,
    '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo='M3';
select set_config('request.jwt.claims',jsonb_build_object('sub',id,'role','authenticated','session_id',sid,
  'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true) from tf_ator where rotulo='M3';
insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,
    email_hmac,funcao,metodo,estado,subject_google,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  select gen_random_uuid(),id,pg_temp.tf_env(),pg_temp.tf_env(),pg_temp.tf_env(),
    identidade.email_google_hmac_nativo(),'familia','google_workspace','ativo','g-'||id,
    '7f000000-0000-4000-8000-00000000000a','fixture-cf-m3',repeat('a',43)
  from tf_ator where rotulo='M3';

-- M4: família com sessão dedicada vinculada só ao caso 2 (outro caso).
insert into tf_ator values
 ('M4','7f000000-0000-4000-8000-0000000000e5','7f100000-0000-4000-8000-0000000000e5','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo='M4';
insert into auth.sessions(id,user_id) select sid,id from tf_ator where rotulo='M4';
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo='M4';
insert into identidade.sessao(session_id,usuario_id,metodo) select sid,id,'familia' from tf_ator where rotulo='M4';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),'7f300000-0000-4000-8000-000000000002',id,
    '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo='M4';

create function pg_temp.cf_afirmar(condicao boolean, mensagem text) returns void language plpgsql as $$
begin
  if condicao is distinct from true then raise exception 'CADASTRO_FAMILIA: %', mensagem; end if;
end $$;

-- Envelope fictício distinguível pelo ciphertext (base64url).
create function pg_temp.cf_env(marca text) returns jsonb language sql as $$
  select pg_temp.tf_env() || jsonb_build_object('ciphertext', marca) $$;

-- Pedido à RPC como a Edge faria: claims do ator, atestado e papel authenticated.
create function pg_temp.cf_pedir(rot text, caso uuid, acao text, extra jsonb default '{}')
returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
  if rot = 'M3' then
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a.id,'role','authenticated','session_id',a.sid,
      'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true) from tf_ator a where a.rotulo='M3';
  else
    perform pg_temp.tf_claims(rot);
  end if;
  set local role authenticated;
  resposta := api.cadastro_familia(pg_temp.tf_assinar(
    jsonb_build_object('request_id',gen_random_uuid(),'paciente_id',caso,'acao',acao) || extra,
    'cadastro_familia.' || acao));
  reset role;
  return resposta;
end $$;

-- Recusa de quem não tem a alçada: `sem_permissao`, ou `nao_autenticado` quando o tipo de sessão
-- nem é admitido pela rota (família na rota da equipe, financeiro). Nos dois casos, nada é lido.
create function pg_temp.cf_recusado(r jsonb) returns boolean language sql as $$
  select coalesce(r#>>'{erro,codigo}' in ('sem_permissao', 'nao_autenticado'), false) $$;

create function pg_temp.cf_avisos(rot text, extra jsonb default '{}') returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
  perform pg_temp.tf_claims(rot);
  set local role authenticated;
  resposta := api.avisos_privado(pg_temp.tf_assinar(jsonb_build_object('request_id',gen_random_uuid()) || extra,
    case when extra ? 'tipo' then 'api.marcar_aviso_lido' else 'api.listar_avisos' end));
  reset role;
  return resposta;
end $$;

do $$
declare
  caso uuid := '7f300000-0000-4000-8000-000000000001';
  outro uuid := '7f300000-0000-4000-8000-000000000002';
  a1 uuid := gen_random_uuid();
  a3 uuid := gen_random_uuid();
  rev uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();
  c3 uuid := gen_random_uuid();
  cr uuid := gen_random_uuid();
  r jsonb;
  vinculo_m uuid;
  rot text;
  n integer;
begin
  -- Nasce desligada: nada é alcançável, nada é gravado.
  perform pg_temp.cf_afirmar(exists (select 1 from identidade.configuracao_sistema
    where chave='ffcm.portal_familia.edicao_cadastro_ativa' and valor='false'::jsonb), 'chave nasce desligada');
  r := pg_temp.cf_pedir('M', caso, 'consultar');
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'desligada responde nao_encontrado: ' || r::text);
  r := pg_temp.cf_pedir('C', caso, 'historico');
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'equipe também desligada: ' || r::text);
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.portal_familia.edicao_cadastro_ativa';

  -- Família dedicada: consulta e primeira alteração a partir do vazio.
  r := pg_temp.cf_pedir('M', caso, 'consultar');
  perform pg_temp.cf_afirmar(r->>'paciente_id' = caso::text and r->>'versao' = '1'
    and r->'nome_preferencia' = 'null'::jsonb and r->'ultima_alteracao' = 'null'::jsonb, 'consulta inicial: ' || r::text);
  r := pg_temp.cf_pedir('M', caso, 'alterar', jsonb_build_object('id',a1,'comando_id',c1,'campo','nome_preferencia',
    'versao_esperada',1,'valor',pg_temp.cf_env('Q0FE'),'valor_novo',pg_temp.cf_env('SElTVA'),'valor_anterior',null));
  perform pg_temp.cf_afirmar(r#>>'{alteracao,id}' = a1::text and r#>>'{alteracao,repeticao}' = 'false'
    and r->>'versao' = '2' and r#>>'{ultima_alteracao,por_voce}' = 'true', 'primeira alteração: ' || r::text);
  select a.id into vinculo_m from cadastro.acesso_paciente a join tf_ator t on t.id=a.usuario_id
    where t.rotulo='M' and a.paciente_id=caso;
  perform pg_temp.cf_afirmar(exists (select 1 from cadastro.paciente p where p.id=caso and p.versao=2
      and p.nome_preferencia_cifrado = pg_temp.cf_env('Q0FE'))
    and exists (select 1 from cadastro.alteracao_cadastro_familia x where x.id=a1 and x.tipo='familia'
      and x.vinculo_id=vinculo_m and x.valor_anterior is null and x.envelope_cadastro = pg_temp.cf_env('Q0FE')
      and x.versao_resultado=2), 'cadastro e histórico gravados');
  -- O nome civil e o nascimento não foram tocados.
  perform pg_temp.cf_afirmar(exists (select 1 from cadastro.paciente p where p.id=caso
    and p.nome_cifrado = pg_temp.tf_env() and p.data_nascimento_cifrada is null), 'identificação intacta');

  -- Replay do mesmo comando (resposta perdida): mesmo recibo, nada novo.
  r := pg_temp.cf_pedir('M', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',c1,
    'campo','nome_preferencia','versao_esperada',1,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),
    'valor_anterior',null));
  perform pg_temp.cf_afirmar(r#>>'{alteracao,id}' = a1::text and r#>>'{alteracao,repeticao}' = 'true'
    and r->>'versao' = '2', 'replay devolve o mesmo recibo: ' || r::text);
  perform pg_temp.cf_afirmar((select count(*) from cadastro.alteracao_cadastro_familia where paciente_id=caso) = 1,
    'replay não duplica');

  -- Outra família com a versão superada; anterior inconsistente; chaves proibidas.
  r := pg_temp.cf_pedir('M2', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'campo','nome_preferencia','versao_esperada',1,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),
    'valor_anterior',null));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'versão superada: ' || r::text);
  r := pg_temp.cf_pedir('M2', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'campo','nome_preferencia','versao_esperada',2,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),
    'valor_anterior',null));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'anterior vazio com valor vigente: ' || r::text);
  r := pg_temp.cf_pedir('M2', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'campo','nome_preferencia','versao_esperada',2,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),
    'valor_anterior',pg_temp.cf_env('QQ'),'nome',pg_temp.cf_env('QQ')));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'chave nome recusada: ' || r::text);
  r := pg_temp.cf_pedir('M2', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'campo','nome','versao_esperada',2,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),
    'valor_anterior',pg_temp.cf_env('QQ')));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'campo nome recusado: ' || r::text);
  r := pg_temp.cf_pedir('M2', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'campo','nome_preferencia','versao_esperada',2,'valor',null,'valor_novo',null,'valor_anterior',pg_temp.cf_env('QQ')));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'família não apaga o nome: ' || r::text);
  r := pg_temp.cf_pedir('M2', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'campo','nome_preferencia','versao_esperada',2,'valor','{"formato":1}'::jsonb,'valor_novo',pg_temp.cf_env('QQ'),
    'valor_anterior',pg_temp.cf_env('QQ')));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'envelope malformado: ' || r::text);
  perform pg_temp.cf_afirmar((select versao from cadastro.paciente where id=caso) = 2, 'recusas não gravam');

  -- Quem não é família vinculada ao caso não usa a ação da família.
  foreach rot in array array['P','C','A','F','S'] loop
    r := pg_temp.cf_pedir(rot, caso, 'consultar');
    perform pg_temp.cf_afirmar(pg_temp.cf_recusado(r), 'perfil ' || rot || ' na ação da família: ' || r::text);
  end loop;
  r := pg_temp.cf_pedir('M', outro, 'consultar');
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'sem_permissao', 'família em outro caso: ' || r::text);
  -- Revisão do #368: ninguém além da família vinculada a ESTE caso altera, nem com pedido completo.
  foreach rot in array array['P','C','A','F','S','M4'] loop
    r := pg_temp.cf_pedir(rot, caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
      'campo','nome_preferencia','versao_esperada',2,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),
      'valor_anterior',pg_temp.cf_env('QQ')));
    perform pg_temp.cf_afirmar(pg_temp.cf_recusado(r), 'alterar por ' || rot || ': ' || r::text);
  end loop;
  perform pg_temp.cf_afirmar((select versao from cadastro.paciente where id=caso) = 2
    and (select count(*) from cadastro.alteracao_cadastro_familia where paciente_id=caso) = 1, 'recusas de perfil não gravam');
  -- Portal desligado também fecha a família.
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.portal_familia.ativo';
  r := pg_temp.cf_pedir('M', caso, 'consultar');
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'Portal desligado: ' || r::text);
  update identidade.configuracao_sistema set valor='true' where chave='ffcm.portal_familia.ativo';

  -- Família com conta gerenciada: mesma regra.
  r := pg_temp.cf_pedir('M3', caso, 'alterar', jsonb_build_object('id',a3,'comando_id',c3,'campo','nome_preferencia',
    'versao_esperada',2,'valor',pg_temp.cf_env('R0VS'),'valor_novo',pg_temp.cf_env('R0VS'),
    'valor_anterior',pg_temp.cf_env('QU5U')));
  perform pg_temp.cf_afirmar(r#>>'{alteracao,id}' = a3::text and r->>'versao' = '3'
    and r#>>'{ultima_alteracao,por_voce}' = 'true', 'conta gerenciada altera: ' || r::text);
  r := pg_temp.cf_pedir('M', caso, 'consultar');
  perform pg_temp.cf_afirmar(r#>>'{ultima_alteracao,por_voce}' = 'false' and r#>>'{ultima_alteracao,tipo}' = 'familia',
    'outra pessoa da família aparece como tal: ' || r::text);

  -- Aviso ao CM titular, sem conteúdo; só na projeção versionada; não a quem não lidera.
  r := pg_temp.cf_avisos('C', '{"tarefas_disponiveis":true}');
  perform pg_temp.cf_afirmar(r->>'ok' = 'true' and (select count(*) from jsonb_array_elements(r#>'{dados,itens}') i
      where i->>'tipo' = 'cadastro_familia' and i->>'paciente_id' = caso::text and i->'motivo' = 'null'::jsonb
        and i->>'destinatario_usuario_id' = (select id::text from tf_ator where rotulo='C')) = 2,
    'aviso projetado ao titular: ' || r::text);
  perform pg_temp.cf_afirmar(position('Q0FE' in r::text) = 0 and position('R0VS' in r::text) = 0, 'aviso sem envelope');
  r := pg_temp.cf_avisos('C');
  perform pg_temp.cf_afirmar(r->>'ok' = 'true' and not exists (select 1 from jsonb_array_elements(r#>'{dados,itens}') i
    where i->>'tipo' = 'cadastro_familia'), 'cliente legado não recebe o tipo novo: ' || r::text);
  r := pg_temp.cf_avisos('P', '{"tarefas_disponiveis":true}');
  perform pg_temp.cf_afirmar(not exists (select 1 from jsonb_array_elements(coalesce(r#>'{dados,itens}','[]')) i
    where i->>'tipo' = 'cadastro_familia'), 'profissional que não lidera não recebe: ' || r::text);
  r := pg_temp.cf_avisos('C', jsonb_build_object('tarefas_disponiveis',true,'tipo','cadastro_familia',
    'chave_origem','cadastro_familia:' || a1,'paciente_id',caso,'chave_idempotencia','cf-leitura',
    'digest_idempotencia',repeat('c',43)));
  perform pg_temp.cf_afirmar(r->>'ok' = 'true' and exists (select 1 from cadastro.aviso_leitura
    where tipo='cadastro_familia' and chave_origem='cadastro_familia:' || a1), 'titular marca como lido: ' || r::text);

  -- Histórico: quem gere o caso lê; os outros não.
  r := pg_temp.cf_pedir('C', caso, 'historico');
  perform pg_temp.cf_afirmar(jsonb_array_length(r->'itens') = 2 and r#>>'{itens,0,id}' = a3::text
    and r#>>'{itens,0,pode_desfazer}' = 'true' and r#>>'{itens,1,pode_desfazer}' = 'false'
    and r#>'{itens,1,valor_anterior}' = 'null'::jsonb, 'histórico do titular: ' || r::text);
  r := pg_temp.cf_pedir('A', caso, 'historico');
  perform pg_temp.cf_afirmar(jsonb_array_length(r->'itens') = 2, 'Administradora lê sem vínculo: ' || r::text);
  foreach rot in array array['P','S','F','M','M3'] loop
    r := pg_temp.cf_pedir(rot, caso, 'historico');
    perform pg_temp.cf_afirmar(pg_temp.cf_recusado(r), 'histórico por ' || rot || ': ' || r::text);
  end loop;

  -- Desfazer: negativos, conflito do item superado, positivo, replay e segunda tentativa.
  foreach rot in array array['P','S','F','M','M3'] loop
    r := pg_temp.cf_pedir(rot, caso, 'desfazer', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
      'alteracao_id',a3,'valor',pg_temp.cf_env('QU5U'),'valor_novo',pg_temp.cf_env('QU5U'),'valor_anterior',pg_temp.cf_env('R0VS')));
    perform pg_temp.cf_afirmar(pg_temp.cf_recusado(r), 'desfazer por ' || rot || ': ' || r::text);
  end loop;
  r := pg_temp.cf_pedir('C', caso, 'desfazer', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'alteracao_id',a1,'valor',null,'valor_novo',null,'valor_anterior',pg_temp.cf_env('Q0FE')));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'item superado não desfaz: ' || r::text);
  r := pg_temp.cf_pedir('C', caso, 'desfazer', jsonb_build_object('id',rev,'comando_id',cr,
    'alteracao_id',a3,'valor',pg_temp.cf_env('Q0FE'),'valor_novo',pg_temp.cf_env('QU5U'),'valor_anterior',pg_temp.cf_env('R0VS')));
  perform pg_temp.cf_afirmar(r#>>'{alteracao,id}' = rev::text and r#>>'{itens,0,tipo}' = 'reversao'
    and r#>>'{itens,1,desfeita}' = 'true', 'titular desfaz: ' || r::text);
  perform pg_temp.cf_afirmar(exists (select 1 from cadastro.paciente p where p.id=caso and p.versao=4
      and p.nome_preferencia_cifrado = pg_temp.cf_env('Q0FE'))
    and exists (select 1 from cadastro.alteracao_cadastro_familia x where x.id=rev and x.tipo='reversao'
      and x.revertida_id=a3 and x.vinculo_id is null), 'reversão gravada sem apagar nada');
  r := pg_temp.cf_pedir('C', caso, 'desfazer', jsonb_build_object('id',gen_random_uuid(),'comando_id',cr,
    'alteracao_id',a3,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),'valor_anterior',pg_temp.cf_env('QQ')));
  perform pg_temp.cf_afirmar(r#>>'{alteracao,id}' = rev::text and r#>>'{alteracao,repeticao}' = 'true', 'replay do desfazer: ' || r::text);
  r := pg_temp.cf_pedir('A', caso, 'desfazer', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'alteracao_id',a3,'valor',pg_temp.cf_env('QU5U'),'valor_novo',pg_temp.cf_env('QU5U'),'valor_anterior',pg_temp.cf_env('Q0FE')));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'segunda reversão recusada: ' || r::text);
  -- O valor voltou ao que a1 gravou: a Administradora (sem vínculo) desfaz a1 e restaura o vazio.
  r := pg_temp.cf_pedir('A', caso, 'desfazer', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'alteracao_id',a1,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),'valor_anterior',pg_temp.cf_env('Q0FE')));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'vazio antes exige vazio restaurado: ' || r::text);
  r := pg_temp.cf_pedir('A', caso, 'desfazer', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'alteracao_id',a1,'valor',null,'valor_novo',null,'valor_anterior',pg_temp.cf_env('Q0FE')));
  perform pg_temp.cf_afirmar(r ? 'itens' and exists (select 1 from cadastro.paciente where id=caso and versao=5
    and nome_preferencia_cifrado is null), 'Administradora desfaz e restaura o vazio: ' || r::text);
  r := pg_temp.cf_pedir('M', caso, 'consultar');
  perform pg_temp.cf_afirmar(r#>>'{ultima_alteracao,tipo}' = 'reversao' and r->'nome_preferencia' = 'null'::jsonb,
    'família vê a restauração da equipe: ' || r::text);

  -- Vínculo revogado: a mesma conta perde a ação.
  update cadastro.acesso_paciente a set revogada_em = clock_timestamp(),
      revogado_por_usuario_id = (select id from tf_ator where rotulo = 'A'), motivo_revogacao_cifrado = pg_temp.tf_env()
    from tf_ator t
    where t.id = a.usuario_id and t.rotulo = 'M2' and a.paciente_id = caso;
  r := pg_temp.cf_pedir('M2', caso, 'consultar');
  -- A sessão familiar dedicada sem vínculo vigente deixa de ser admitida: recusa sem dado.
  perform pg_temp.cf_afirmar(pg_temp.cf_recusado(r) and not (r ? 'nome_preferencia'), 'vínculo revogado: ' || r::text);

  -- Limite de 10 alterações por conta em 24 h (a família já fez 1).
  for n in 1..9 loop
    insert into cadastro.alteracao_cadastro_familia(id,paciente_id,campo,tipo,autor_id,vinculo_id,comando_id,
        versao_resultado,valor_novo,envelope_cadastro)
      values (gen_random_uuid(),caso,'nome_preferencia','familia',(select id from tf_ator where rotulo='M'),vinculo_m,
        gen_random_uuid(),100+n,pg_temp.cf_env('QQ'),pg_temp.cf_env('QQ'));
  end loop;
  r := pg_temp.cf_pedir('M', caso, 'alterar', jsonb_build_object('id',gen_random_uuid(),'comando_id',gen_random_uuid(),
    'campo','nome_preferencia','versao_esperada',5,'valor',pg_temp.cf_env('QQ'),'valor_novo',pg_temp.cf_env('QQ'),
    'valor_anterior',null));
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'limite_excedido', 'limite diário: ' || r::text);

  -- Conta desativada e sessão encerrada: recusa sem dado (revisão do #368).
  update public.usuario set ativo = false where id = (select id from tf_ator where rotulo = 'M3');
  r := pg_temp.cf_pedir('M3', caso, 'consultar');
  perform pg_temp.cf_afirmar(pg_temp.cf_recusado(r) and not (r ? 'nome_preferencia'), 'conta desativada: ' || r::text);
  update identidade.sessao set encerrada_em = clock_timestamp() where session_id = (select sid from tf_ator where rotulo = 'M');
  r := pg_temp.cf_pedir('M', caso, 'consultar');
  perform pg_temp.cf_afirmar(pg_temp.cf_recusado(r) and not (r ? 'nome_preferencia'), 'sessão encerrada: ' || r::text);
  -- Equipe com a chave desligada: histórico e Desfazer também fecham (por isso, nunca desligar
  -- depois de ativar; para parar a família, desliga-se a entrada da Edge).
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.portal_familia.edicao_cadastro_ativa';
  r := pg_temp.cf_pedir('C', caso, 'historico');
  perform pg_temp.cf_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'chave desligada fecha a equipe: ' || r::text);

  -- Auditoria: um evento por pedido, sem conteúdo; a alteração aparece pelo ID.
  perform pg_temp.cf_afirmar(exists (select 1 from auditoria.evento where acao='cadastro_familia.alterar'
      and objeto_id=a1 and paciente_id=caso and resultado='permitido')
    and exists (select 1 from auditoria.evento where acao='cadastro_familia.desfazer' and objeto_id=rev and resultado='permitido')
    and exists (select 1 from auditoria.evento where acao='cadastro_familia.historico' and resultado='negado'
      and paciente_id is null and objeto_id is null)
    and not exists (select 1 from auditoria.evento where acao like 'cadastro_familia.%' and motivo_cifrado is not null),
    'auditoria sem conteúdo');
end $$;

-- Imutabilidade e acesso direto.
do $$
begin
  begin
    update cadastro.alteracao_cadastro_familia set valor_novo = null;
    raise exception 'CADASTRO_FAMILIA: UPDATE no histórico deveria falhar';
  exception when raise_exception then
    if sqlerrm like 'CADASTRO_FAMILIA:%' then raise; end if;
  end;
  begin
    delete from cadastro.alteracao_cadastro_familia;
    raise exception 'CADASTRO_FAMILIA: DELETE no histórico deveria falhar';
  exception when raise_exception then
    if sqlerrm like 'CADASTRO_FAMILIA:%' then raise; end if;
  end;
end $$;
do $$
begin
  perform pg_temp.tf_claims('M');
  set local role authenticated;
  begin
    perform 1 from cadastro.alteracao_cadastro_familia;
    raise exception 'CADASTRO_FAMILIA: authenticated leu o histórico direto';
  exception when insufficient_privilege then null;
  end;
  reset role;
  if has_table_privilege('authenticated', 'cadastro.alteracao_cadastro_familia', 'SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon', 'api.cadastro_familia(jsonb)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'api.cadastro_familia(jsonb)', 'EXECUTE')
    or has_column_privilege('ffcmapp_cadastro_familia_owner', 'cadastro.paciente', 'nome_cifrado', 'UPDATE')
    or has_column_privilege('ffcmapp_cadastro_familia_owner', 'cadastro.paciente', 'data_nascimento_cifrada', 'UPDATE') then
    raise exception 'CADASTRO_FAMILIA: grants fora do mínimo';
  end if;
end $$;

rollback;
do $$ begin raise notice 'CADASTRO_FAMILIA_OK'; end $$;
