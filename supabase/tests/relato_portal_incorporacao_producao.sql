-- [TESTE] 2B (jornada #59): o CM titular, ou a Administradora, incorpora o relato do Portal à
-- Anamnese. Roda no ensaio sobre o esquema de produção (`verificar:base-producao`), depois da
-- migration 20261219990000. Só dados e envelopes fictícios; tudo em rollback.
-- Contas da fixture da ficha: A (Administradora, sem vínculo), C (CM titular), P (profissional com
-- vínculo, não titular), S (profissional sem vínculo), F (financeiro), M (família) no caso 1.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

create function pg_temp.ri_afirmar(condicao boolean, mensagem text) returns void language plpgsql as $$
begin
  if condicao is distinct from true then raise exception 'RELATO_PORTAL_CM: %', mensagem; end if;
end $$;

create function pg_temp.ri_recusado(r jsonb) returns boolean language sql as $$
  select coalesce(r#>>'{erro,codigo}' in ('sem_permissao', 'nao_autenticado'), false) $$;

-- Pedido à RPC como a Edge faria. Em `incorporar`, a gravação da Anamnese vai atestada pelo mesmo
-- ator, como `operarAnamneseNativa` a monta (registro novo, AAD da versão seguinte, chave estável).
create function pg_temp.ri_pedir(rot text, caso uuid, acao text, extra jsonb default '{}',
  anamnese_caso uuid default null, versao_esperada integer default null)
returns jsonb language plpgsql as $$
declare resposta jsonb; registro uuid := gen_random_uuid(); alvo uuid := coalesce(anamnese_caso, caso);
begin
  perform pg_temp.tf_claims(rot);
  if versao_esperada is not null then
    extra := extra || jsonb_build_object('anamnese', pg_temp.tf_assinar(jsonb_build_object(
      'request_id', gen_random_uuid(), 'paciente_id', alvo, 'registro_id', registro,
      'versao_esperada', versao_esperada,
      'conteudo', pg_temp.tf_env(),
      'aad', jsonb_build_object('tabela', 'cadastro.anamnese_versao', 'paciente_id', alvo::text,
        'registro_id', registro::text, 'versao', versao_esperada + 1, 'campo', 'conteudo', 'formato', 1),
      'chave_idempotencia', 'relato-portal-' || coalesce(extra->>'id', '') || '-' || versao_esperada,
      'digest_idempotencia', repeat('d', 43)), 'api.gravar_anamnese'));
  end if;
  set local role authenticated;
  resposta := api.relato_portal_cm(pg_temp.tf_assinar(
    jsonb_build_object('request_id', gen_random_uuid(), 'paciente_id', caso, 'acao', acao) || extra,
    'relato_portal_cm.' || acao));
  reset role;
  return resposta;
end $$;

do $$
declare
  caso uuid := '7f300000-0000-4000-8000-000000000001';
  outro uuid := '7f300000-0000-4000-8000-000000000002';
  familia uuid := (select id from tf_ator where rotulo = 'M');
  vinculo_m uuid;
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  r3 uuid := gen_random_uuid();
  r4 uuid := gen_random_uuid();
  r jsonb;
  rot text;
begin
  select a.id into vinculo_m from cadastro.acesso_paciente a where a.usuario_id = familia and a.paciente_id = caso;
  insert into cadastro.cadastro_relato_portal_original(id, paciente_id, autor_id, vinculo_id, rascunho_versao, recebido_em, conteudo)
    values (r1, caso, familia, vinculo_m, 1, clock_timestamp() - interval '3 hours', pg_temp.tf_env()),
      (r2, caso, familia, vinculo_m, 2, clock_timestamp() - interval '2 hours', pg_temp.tf_env()),
      (r4, caso, familia, vinculo_m, 1, clock_timestamp() - interval '1 hour', pg_temp.tf_env()),
      (r3, outro, familia, vinculo_m, 1, clock_timestamp() - interval '1 hour', pg_temp.tf_env());

  -- Anamnese desligada: nada é alcançável.
  insert into identidade.configuracao_sistema(id, chave, valor, tipo, rotulo, exposicao)
    values (gen_random_uuid(), 'ffcm.anamnese.ativa', 'false', 'booleano', '[TESTE] Anamnese', 'servidor')
    on conflict (chave) do update set valor = 'false';
  r := pg_temp.ri_pedir('C', caso, 'listar');
  perform pg_temp.ri_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'Anamnese desligada: ' || r::text);
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.anamnese.ativa';

  -- Lista sem conteúdo; leitura com o envelope, pelo CM titular.
  r := pg_temp.ri_pedir('C', caso, 'listar');
  perform pg_temp.ri_afirmar(jsonb_array_length(r->'itens') = 3 and r#>>'{itens,0,id}' = r4::text
    and position('ciphertext' in r::text) = 0
    and r#>'{itens,0,incorporacao}' = 'null'::jsonb, 'lista do titular: ' || r::text);
  r := pg_temp.ri_pedir('C', caso, 'ler', jsonb_build_object('id', r1));
  perform pg_temp.ri_afirmar(r->>'id' = r1::text and r ? 'conteudo' and r->'incorporacao' = 'null'::jsonb
    and r->>'vinculo_id' = vinculo_m::text, 'leitura do titular: ' || r::text);
  r := pg_temp.ri_pedir('C', caso, 'ler', jsonb_build_object('id', r3));
  perform pg_temp.ri_afirmar(r#>>'{erro,codigo}' = 'nao_encontrado', 'relato de outro caso pelo ID: ' || r::text);
  r := pg_temp.ri_pedir('C', outro, 'ler', jsonb_build_object('id', r3));
  perform pg_temp.ri_afirmar(pg_temp.ri_recusado(r), 'titular fora do próprio caso: ' || r::text);

  -- Quem não gere o caso não lista, não lê e não incorpora.
  foreach rot in array array['P', 'S', 'F', 'M'] loop
    r := pg_temp.ri_pedir(rot, caso, 'listar');
    perform pg_temp.ri_afirmar(pg_temp.ri_recusado(r), 'listar por ' || rot || ': ' || r::text);
    r := pg_temp.ri_pedir(rot, caso, 'ler', jsonb_build_object('id', r1));
    perform pg_temp.ri_afirmar(pg_temp.ri_recusado(r), 'ler por ' || rot || ': ' || r::text);
  end loop;
  r := pg_temp.ri_pedir('P', caso, 'incorporar', jsonb_build_object('id', r4), null, 0);
  perform pg_temp.ri_afirmar(pg_temp.ri_recusado(r), 'incorporar pelo profissional não titular: ' || r::text);

  -- Gravação da Anamnese de outro caso no transporte: recusada antes de tudo.
  r := pg_temp.ri_pedir('C', caso, 'incorporar', jsonb_build_object('id', r1), outro, 0);
  perform pg_temp.ri_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'Anamnese de outro caso: ' || r::text);
  -- Chave a mais no pedido (texto, autoria): recusada.
  r := pg_temp.ri_pedir('C', caso, 'ler', jsonb_build_object('id', r1, 'texto', 'x'));
  perform pg_temp.ri_afirmar(r#>>'{erro,codigo}' = 'entrada_invalida', 'chave a mais: ' || r::text);

  -- Titular incorpora: marca e versão nova juntas, auditadas sem conteúdo.
  r := pg_temp.ri_pedir('C', caso, 'incorporar', jsonb_build_object('id', r1), null, 0);
  perform pg_temp.ri_afirmar(r->>'ok' = 'true' and r#>>'{dados,versao}' = '1', 'titular incorpora: ' || r::text);
  perform pg_temp.ri_afirmar(exists (select 1 from cadastro.relato_portal_incorporacao i
      where i.relato_id = r1 and i.anamnese_versao = 1 and i.incorporado_por = (select id from tf_ator where rotulo = 'C'))
    and (select count(*) from cadastro.anamnese_versao v where v.paciente_id = caso) = 1
    and exists (select 1 from auditoria.evento e where e.acao = 'relato_portal_cm.incorporar'
      and e.objeto_id = r1 and e.paciente_id = caso and e.resultado = 'permitido' and e.motivo_cifrado is null),
    'marca, versão e auditoria');

  -- O mesmo relato de novo (retry depois do commit): nenhuma versão nova.
  r := pg_temp.ri_pedir('C', caso, 'incorporar', jsonb_build_object('id', r1), null, 1);
  perform pg_temp.ri_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'já incorporado: ' || r::text);
  perform pg_temp.ri_afirmar((select count(*) from cadastro.anamnese_versao v where v.paciente_id = caso) = 1
    and (select count(*) from cadastro.relato_portal_incorporacao) = 1, 'retry não duplica');

  -- Anamnese mudou no meio (versão esperada superada): a marca também sai.
  r := pg_temp.ri_pedir('C', caso, 'incorporar', jsonb_build_object('id', r2), null, 0);
  perform pg_temp.ri_afirmar(r#>>'{erro,codigo}' = 'conflito_versao', 'versão superada: ' || r::text);
  perform pg_temp.ri_afirmar(not exists (select 1 from cadastro.relato_portal_incorporacao where relato_id = r2)
    and (select count(*) from cadastro.anamnese_versao v where v.paciente_id = caso) = 1, 'conflito sem marca');

  -- D2B-2: a autora perde o vínculo e o relato enviado continua incorporável.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(),
      revogado_por_usuario_id = (select id from tf_ator where rotulo = 'A'), motivo_revogacao_cifrado = pg_temp.tf_env()
    where id = vinculo_m;
  -- A Administradora, sem vínculo, incorpora; o evento sai marcado como acesso administrativo.
  r := pg_temp.ri_pedir('A', caso, 'incorporar', jsonb_build_object('id', r2), null, 1);
  perform pg_temp.ri_afirmar(r->>'ok' = 'true' and r#>>'{dados,versao}' = '2', 'Administradora incorpora: ' || r::text);
  perform pg_temp.ri_afirmar(exists (select 1 from auditoria.evento e where e.acao = 'relato_portal_cm.incorporar'
      and e.objeto_id = r2 and e.resultado = 'permitido' and e.acesso_administrativo), 'marca administrativa');

  r := pg_temp.ri_pedir('C', caso, 'listar');
  perform pg_temp.ri_afirmar(r#>>'{itens,1,incorporacao,anamnese_versao}' = '2'
    and r#>>'{itens,2,incorporacao,anamnese_versao}' = '1', 'lista marca o que já está na Anamnese: ' || r::text);

  -- Troca de titular: o ex-CM perde a alçada mesmo com vínculo; o novo titular ganha.
  set local session_replication_role = replica;
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), caso, 2, 'ativo', (select id from tf_ator where rotulo = 'P'), gen_random_uuid(),
      (select id from tf_ator where rotulo = 'A'));
  set local session_replication_role = origin;
  r := pg_temp.ri_pedir('C', caso, 'ler', jsonb_build_object('id', r1));
  perform pg_temp.ri_afirmar(pg_temp.ri_recusado(r), 'ex-CM: ' || r::text);
  r := pg_temp.ri_pedir('P', caso, 'ler', jsonb_build_object('id', r1));
  perform pg_temp.ri_afirmar(r->>'id' = r1::text and r#>>'{incorporacao,anamnese_versao}' = '1', 'novo titular: ' || r::text);
end $$;

-- O original e a marca são imutáveis; a aplicação não lê a marca direto.
do $$
begin
  begin
    update cadastro.cadastro_relato_portal_original set rascunho_versao = rascunho_versao;
    raise exception 'RELATO_PORTAL_CM: UPDATE no original deveria falhar';
  exception when raise_exception then
    if sqlerrm like 'RELATO_PORTAL_CM:%' then raise; end if;
  end;
  begin
    delete from cadastro.cadastro_relato_portal_original;
    raise exception 'RELATO_PORTAL_CM: DELETE no original deveria falhar';
  exception when raise_exception then
    if sqlerrm like 'RELATO_PORTAL_CM:%' then raise; end if;
  end;
  begin
    delete from cadastro.relato_portal_incorporacao;
    raise exception 'RELATO_PORTAL_CM: DELETE na incorporação deveria falhar';
  exception when raise_exception then
    if sqlerrm like 'RELATO_PORTAL_CM:%' then raise; end if;
  end;
  if has_table_privilege('authenticated', 'cadastro.relato_portal_incorporacao', 'SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon', 'api.relato_portal_cm(jsonb)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'api.relato_portal_cm(jsonb)', 'EXECUTE') then
    raise exception 'RELATO_PORTAL_CM: grants fora do mínimo';
  end if;
end $$;

rollback;
do $$ begin raise notice 'RELATO_PORTAL_CM_OK'; end $$;
