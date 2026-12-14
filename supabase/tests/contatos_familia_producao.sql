-- [TESTE] 2C-2 (jornada #59): a família mantém os próprios contatos; a equipe vê e desfaz.
-- Roda no ensaio sobre o esquema de produção depois da migration 20261220100000. Só dados e
-- envelopes fictícios; tudo em rollback. Contas da fixture da ficha: A, C (CM titular), P, S, F e
-- M (família, sessão dedicada) no caso 1. Acrescenta M2 (outra família do caso 1) e M4 (família só
-- do caso 2).
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

insert into tf_ator values
 ('M2','7f000000-0000-4000-8000-0000000000e2','7f100000-0000-4000-8000-0000000000e2','familia'),
 ('M4','7f000000-0000-4000-8000-0000000000e5','7f100000-0000-4000-8000-0000000000e5','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo in ('M2','M4');
insert into auth.sessions(id,user_id) select sid,id from tf_ator where rotulo in ('M2','M4');
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo in ('M2','M4');
insert into identidade.sessao(session_id,usuario_id,metodo) select sid,id,'familia' from tf_ator where rotulo in ('M2','M4');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),
    case when rotulo = 'M2' then '7f300000-0000-4000-8000-000000000001'::uuid else '7f300000-0000-4000-8000-000000000002'::uuid end,
    id,'7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo in ('M2','M4');

create or replace function pg_temp.ct_afirmar(condicao boolean, mensagem text) returns void language plpgsql as $$
begin
  if condicao is distinct from true then raise exception 'CONTATOS_FAMILIA: %', mensagem; end if;
end $$;
create or replace function pg_temp.ct_env(marca text) returns jsonb language sql as $$
  select pg_temp.tf_env() || jsonb_build_object('ciphertext', marca) $$;
create or replace function pg_temp.ct_recusado(r jsonb) returns boolean language sql as $$
  select coalesce(r#>>'{erro,codigo}' in ('sem_permissao', 'nao_autenticado'), false) $$;
create or replace function pg_temp.ct_pedir(rot text, caso uuid, acao text, extra jsonb default '{}')
returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
  perform pg_temp.tf_claims(rot);
  set local role authenticated;
  resposta := api.contato_familia(pg_temp.tf_assinar(
    jsonb_build_object('request_id', gen_random_uuid(), 'paciente_id', caso, 'acao', acao) || extra,
    'contato_familia.' || acao));
  reset role;
  return resposta;
end $$;
create or replace function pg_temp.ct_incluir(rot text, caso uuid, contato uuid, comando uuid, tipo text, marca text)
returns jsonb language sql as $$
  select pg_temp.ct_pedir(rot, caso, 'incluir', jsonb_build_object('id', gen_random_uuid(), 'comando_id', comando,
    'contato_id', contato, 'contato_tipo', tipo, 'valor', pg_temp.ct_env(marca), 'valor_novo', pg_temp.ct_env(marca))) $$;

do $$
declare
  caso uuid := '7f300000-0000-4000-8000-000000000001';
  outro uuid := '7f300000-0000-4000-8000-000000000002';
  familia uuid := (select id from tf_ator where rotulo = 'M');
  k1 uuid := gen_random_uuid();
  k2 uuid := gen_random_uuid();
  equipe uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();
  inclusao uuid;
  correcao uuid;
  r jsonb;
  rot text;
  n integer;
begin
  -- Contato cadastrado pela equipe: a família nunca o vê nem o altera.
  insert into cadastro.contato_paciente(id, paciente_id, tipo, valor_cifrado) values (equipe, caso, 'telefone', pg_temp.ct_env('RVFV'));

  -- Nasce desligada: só a família é fechada.
  r := pg_temp.ct_pedir('M', caso, 'consultar');
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'desligada fecha a família: ' || r::text);
  r := pg_temp.ct_pedir('C', caso, 'historico');
  perform pg_temp.ct_afirmar(r ? 'itens', 'desligada mantém o histórico da equipe: ' || r::text);
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.portal_familia.contatos_familia_ativa';

  r := pg_temp.ct_pedir('M', caso, 'consultar');
  perform pg_temp.ct_afirmar(r->'contatos' = '[]'::jsonb, 'família não vê o contato da equipe: ' || r::text);

  -- Inclusão, replay e correção.
  r := pg_temp.ct_incluir('M', caso, k1, c1, 'telefone', 'VEVM');
  perform pg_temp.ct_afirmar(r#>>'{alteracao,contato_id}' = k1::text and r#>>'{alteracao,repeticao}' = 'false'
    and jsonb_array_length(r->'contatos') = 1 and r#>>'{contatos,0,versao}' = '1', 'inclusão: ' || r::text);
  inclusao := (r#>>'{alteracao,id}')::uuid;
  perform pg_temp.ct_afirmar(exists (select 1 from cadastro.contato_paciente c where c.id = k1 and c.familia_usuario_id = familia
    and c.valor_cifrado = pg_temp.ct_env('VEVM')), 'contato gravado com dono');
  r := pg_temp.ct_incluir('M', caso, gen_random_uuid(), c1, 'telefone', 'QQ');
  perform pg_temp.ct_afirmar(r#>>'{alteracao,id}' = inclusao::text and r#>>'{alteracao,repeticao}' = 'true'
    and jsonb_array_length(r->'contatos') = 1, 'replay da inclusão: ' || r::text);
  r := pg_temp.ct_pedir('M', caso, 'corrigir', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'contato_id', k1, 'versao_esperada', 1, 'valor', pg_temp.ct_env('Tk9W'), 'valor_novo', pg_temp.ct_env('Tk9W'),
    'valor_anterior', pg_temp.ct_env('VEVM')));
  perform pg_temp.ct_afirmar(r#>>'{contatos,0,versao}' = '2', 'correção: ' || r::text);
  correcao := (r#>>'{alteracao,id}')::uuid;
  r := pg_temp.ct_pedir('M', caso, 'corrigir', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'contato_id', k1, 'versao_esperada', 1, 'valor', pg_temp.ct_env('QQ'), 'valor_novo', pg_temp.ct_env('QQ'),
    'valor_anterior', pg_temp.ct_env('QQ')));
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'versão superada: ' || r::text);

  -- A família não alcança contato da equipe nem de outra conta; chaves e valores fora da regra.
  r := pg_temp.ct_pedir('M', caso, 'corrigir', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'contato_id', equipe, 'versao_esperada', 1, 'valor', pg_temp.ct_env('QQ'), 'valor_novo', pg_temp.ct_env('QQ'),
    'valor_anterior', pg_temp.ct_env('QQ')));
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'contato da equipe: ' || r::text);
  r := pg_temp.ct_pedir('M2', caso, 'consultar');
  perform pg_temp.ct_afirmar(r->'contatos' = '[]'::jsonb, 'outra conta não vê os contatos de M: ' || r::text);
  r := pg_temp.ct_pedir('M2', caso, 'corrigir', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'contato_id', k1, 'versao_esperada', 2, 'valor', pg_temp.ct_env('QQ'), 'valor_novo', pg_temp.ct_env('QQ'),
    'valor_anterior', pg_temp.ct_env('QQ')));
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'outra conta corrigindo: ' || r::text);
  r := pg_temp.ct_pedir('M', caso, 'incluir', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'contato_id', gen_random_uuid(), 'contato_tipo', 'endereco', 'valor', pg_temp.ct_env('QQ'), 'valor_novo', pg_temp.ct_env('QQ')));
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'tipo fora da regra: ' || r::text);
  r := pg_temp.ct_pedir('M', caso, 'incluir', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'contato_id', gen_random_uuid(), 'contato_tipo', 'email', 'valor', pg_temp.ct_env('QQ'), 'valor_novo', pg_temp.ct_env('QQ'),
    'familia_usuario_id', familia));
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'chave a mais: ' || r::text);
  perform pg_temp.ct_afirmar(exists (select 1 from cadastro.contato_paciente where id = equipe and versao = 1
    and valor_cifrado = pg_temp.ct_env('RVFV')), 'contato da equipe intacto');

  -- Perfis da equipe e família de outro caso na ação da família.
  foreach rot in array array['P','C','A','F','S','M4'] loop
    r := pg_temp.ct_incluir(rot, caso, gen_random_uuid(), gen_random_uuid(), 'email', 'QQ');
    perform pg_temp.ct_afirmar(pg_temp.ct_recusado(r), 'incluir por ' || rot || ': ' || r::text);
  end loop;
  r := pg_temp.ct_pedir('M', outro, 'consultar');
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'sem_permissao', 'família em outro caso: ' || r::text);

  -- Aviso ao titular, sem conteúdo.
  perform pg_temp.tf_claims('C');
  set local role authenticated;
  r := api.avisos_privado(pg_temp.tf_assinar(jsonb_build_object('request_id', gen_random_uuid(), 'tarefas_disponiveis', true),
    'api.listar_avisos'));
  reset role;
  perform pg_temp.ct_afirmar((select count(*) from jsonb_array_elements(r#>'{dados,itens}') item
      where item->>'tipo' = 'cadastro_familia' and item->>'chave_origem' like 'contato_familia:%') = 2
    and position('Tk9W' in r::text) = 0, 'aviso ao titular: ' || r::text);

  -- Histórico: quem gere o caso lê; os outros não.
  r := pg_temp.ct_pedir('C', caso, 'historico');
  perform pg_temp.ct_afirmar(jsonb_array_length(r->'itens') = 2 and r#>>'{itens,0,id}' = correcao::text
    and r#>>'{itens,0,pode_desfazer}' = 'true' and r#>>'{itens,1,pode_desfazer}' = 'false', 'histórico: ' || r::text);
  foreach rot in array array['P','S','F','M','M2'] loop
    r := pg_temp.ct_pedir(rot, caso, 'historico');
    perform pg_temp.ct_afirmar(pg_temp.ct_recusado(r), 'histórico por ' || rot || ': ' || r::text);
    r := pg_temp.ct_pedir(rot, caso, 'desfazer', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
      'alteracao_id', correcao, 'valor', pg_temp.ct_env('VEVM'), 'valor_novo', pg_temp.ct_env('VEVM'),
      'valor_anterior', pg_temp.ct_env('Tk9W')));
    perform pg_temp.ct_afirmar(pg_temp.ct_recusado(r), 'desfazer por ' || rot || ': ' || r::text);
  end loop;

  -- Desfazer: a inclusão superada não; a correção volta; depois a inclusão retira o contato.
  r := pg_temp.ct_pedir('C', caso, 'desfazer', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'alteracao_id', inclusao, 'valor', null, 'valor_novo', null, 'valor_anterior', pg_temp.ct_env('Tk9W')));
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'inclusão superada: ' || r::text);
  r := pg_temp.ct_pedir('C', caso, 'desfazer', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'alteracao_id', correcao, 'valor', pg_temp.ct_env('VEVM'), 'valor_novo', pg_temp.ct_env('VEVM'),
    'valor_anterior', pg_temp.ct_env('Tk9W')));
  perform pg_temp.ct_afirmar(r#>>'{itens,0,tipo}' = 'reversao' and exists (select 1 from cadastro.contato_paciente
    where id = k1 and versao = 3 and valor_cifrado = pg_temp.ct_env('VEVM')), 'correção desfeita: ' || r::text);
  -- Administradora, sem vínculo, retira a inclusão (o contato volta ao envelope da inclusão).
  r := pg_temp.ct_pedir('A', caso, 'desfazer', jsonb_build_object('id', gen_random_uuid(), 'comando_id', gen_random_uuid(),
    'alteracao_id', inclusao, 'valor', null, 'valor_novo', null, 'valor_anterior', pg_temp.ct_env('VEVM')));
  perform pg_temp.ct_afirmar(r ? 'itens' and not exists (select 1 from cadastro.contato_paciente where id = k1),
    'inclusão desfeita retira o contato: ' || r::text);
  perform pg_temp.ct_afirmar((select count(*) from cadastro.alteracao_contato_familia where paciente_id = caso) = 4,
    'histórico preservado');

  -- Limite de contatos próprios (4) e de alterações (10 em 24 h).
  for n in 1..4 loop
    r := pg_temp.ct_incluir('M2', caso, gen_random_uuid(), gen_random_uuid(), 'email', 'QQ');
    perform pg_temp.ct_afirmar(r ? 'contatos', 'inclusão ' || n || ': ' || r::text);
  end loop;
  r := pg_temp.ct_incluir('M2', caso, gen_random_uuid(), gen_random_uuid(), 'email', 'QQ');
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'limite_excedido', 'quinto contato: ' || r::text);

  -- Chave desligada depois de usada: a família fecha, a equipe continua vendo e desfazendo.
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.portal_familia.contatos_familia_ativa';
  r := pg_temp.ct_pedir('M2', caso, 'consultar');
  perform pg_temp.ct_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'família fechada: ' || r::text);
  r := pg_temp.ct_pedir('C', caso, 'historico');
  perform pg_temp.ct_afirmar(jsonb_array_length(r->'itens') = 8, 'equipe continua com o histórico: ' || r::text);

  -- Vínculo revogado, conta desativada e sessão encerrada: recusa sem dado.
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.portal_familia.contatos_familia_ativa';
  update cadastro.acesso_paciente a set revogada_em = clock_timestamp(),
      revogado_por_usuario_id = (select id from tf_ator where rotulo = 'A'), motivo_revogacao_cifrado = pg_temp.tf_env()
    from tf_ator t where t.id = a.usuario_id and t.rotulo = 'M2' and a.paciente_id = caso;
  r := pg_temp.ct_pedir('M2', caso, 'consultar');
  perform pg_temp.ct_afirmar(pg_temp.ct_recusado(r) and not (r ? 'contatos'), 'vínculo revogado: ' || r::text);
  update identidade.sessao set encerrada_em = clock_timestamp() where session_id = (select sid from tf_ator where rotulo = 'M');
  r := pg_temp.ct_pedir('M', caso, 'consultar');
  perform pg_temp.ct_afirmar(pg_temp.ct_recusado(r) and not (r ? 'contatos'), 'sessão encerrada: ' || r::text);
  update public.usuario set ativo = false where id = (select id from tf_ator where rotulo = 'M4');
  r := pg_temp.ct_pedir('M4', outro, 'consultar');
  perform pg_temp.ct_afirmar(pg_temp.ct_recusado(r) and not (r ? 'contatos'), 'conta desativada: ' || r::text);

  perform pg_temp.ct_afirmar(exists (select 1 from auditoria.evento where acao = 'contato_familia.incluir'
      and objeto_id = inclusao and paciente_id = caso and resultado = 'permitido')
    and not exists (select 1 from auditoria.evento where acao like 'contato_familia.%' and motivo_cifrado is not null),
    'auditoria sem conteúdo');
end $$;

do $$
begin
  begin
    update cadastro.alteracao_contato_familia set valor_novo = valor_novo;
    raise exception 'CONTATOS_FAMILIA: UPDATE no histórico deveria falhar';
  exception when raise_exception then
    if sqlerrm like 'CONTATOS_FAMILIA:%' then raise; end if;
  end;
  if has_table_privilege('authenticated', 'cadastro.alteracao_contato_familia', 'SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon', 'api.contato_familia(jsonb)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'api.contato_familia(jsonb)', 'EXECUTE') then
    raise exception 'CONTATOS_FAMILIA: grants fora do mínimo';
  end if;
end $$;

rollback;
do $$ begin raise notice 'CONTATOS_FAMILIA_OK'; end $$;
