\set ON_ERROR_STOP on
\c - supabase_admin
begin;

-- [TESTE] Base descartável. Auth e Vault locais com identidades e chave fictícias.
insert into identidade.configuracao_auth_nativo(dominio_workspace, google_unico_oauth_confirmado)
values ('vinculo.example.test', true)
on conflict (singleton) do update set
  dominio_workspace = excluded.dominio_workspace,
  google_unico_oauth_confirmado = excluded.google_unico_oauth_confirmado;
select vault.create_secret(encode(decode(repeat('3a', 32), 'hex'), 'base64'),
  'ffcmapp.atestado.prova-vinculo', '[TESTE] aviso');
insert into identidade.referencias_atestado_vault(referencia)
values ('ffcmapp.atestado.prova-vinculo');

create function pg_temp.aviso_envelope() returns jsonb language sql as $$
  select '{"formato":1,"key_id":"teste","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb
$$;

-- Atestado no mesmo formato das provas da base de produção, seguido da RPC sob
-- authenticated. Não executa o projetor como superusuário.
create function pg_temp.aviso_rpc(
  ator uuid, sessao uuid, rpc text, acao text, campos jsonb default '{}'
) returns jsonb language plpgsql as $$
declare
  entrada jsonb := campos || jsonb_build_object('request_id', gen_random_uuid());
  dados jsonb;
  mac text;
  resposta jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ator, 'session_id', sessao,
    'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'oauth')))::text, true);
  dados := jsonb_build_object('key_id', 'prova-vinculo', 'usuario_id', ator, 'session_id', sessao,
    'request_id', entrada->'request_id', 'operacao', acao,
    'emitido_em', clock_timestamp() - interval '1 second',
    'expira_em', clock_timestamp() + interval '20 seconds',
    'digest_entrada', translate(rtrim(encode(extensions.digest(convert_to(entrada::text, 'UTF8'),
      'sha256'), 'base64'), '='), '+/', '-_'));
  mac := translate(rtrim(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:' || dados::text,
    'UTF8'), decode(repeat('3a', 32), 'hex'), 'sha256'), 'base64'), '='), '+/', '-_');
  set local role authenticated;
  execute format('select api.%I($1)', rpc) into resposta using jsonb_build_object(
    'entrada', entrada || jsonb_build_object('atestado', dados || jsonb_build_object('mac', mac)),
    'entrada_canonica', entrada::text, 'dados_canonicos', dados::text);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin uuid := gen_random_uuid();
  prof uuid := gen_random_uuid();
  outro uuid := gen_random_uuid();
  familia uuid := gen_random_uuid();
  financeiro uuid := gen_random_uuid();
  caso uuid := gen_random_uuid();
  acesso uuid := gen_random_uuid();
  reserva uuid := gen_random_uuid();
  sessao_admin uuid := gen_random_uuid();
  sessao_prof uuid := gen_random_uuid();
  sessao_outro uuid := gen_random_uuid();
  sessao_familia uuid := gen_random_uuid();
  sessao_financeiro uuid := gen_random_uuid();
  acesso_familia uuid := gen_random_uuid();
  plano uuid := gen_random_uuid();
  objetivo uuid := gen_random_uuid();
  versao_plano uuid := gen_random_uuid();
  aprovacao uuid := gen_random_uuid();
  envelope jsonb := pg_temp.aviso_envelope();
  chave text := 'vinculo:' || acesso::text;
  ator record;
  papel text;
  comando jsonb;
  resposta jsonb;
  evento uuid := gen_random_uuid();
  i integer;
begin
  for ator in select * from (values
    (admin, sessao_admin, 'administrador'),
    (prof, sessao_prof, 'profissional'),
    (outro, sessao_outro, 'profissional'),
    (familia, sessao_familia, 'familia'),
    (financeiro, sessao_financeiro, 'financeiro')
  ) as fixture(id, sid, perfil) loop
    insert into auth.users(id, email, email_confirmed_at)
      values(ator.id, ator.id::text || '@vinculo.example.test', now());
    insert into auth.sessions(id, user_id) values(ator.sid, ator.id);
    insert into public.usuario(id, perfil) values(ator.id, ator.perfil);
    if ator.perfil <> 'familia' then
      insert into auth.identities(user_id, provider, provider_id, identity_data)
        values(ator.id, 'google', ator.id::text, jsonb_build_object('sub', ator.id,
          'email_verified', true, 'custom_claims', jsonb_build_object('hd', 'vinculo.example.test')));
      insert into identidade.concessao_equipe(id, email_cifrado, email_hmac, perfil, metodo, estado,
        usuario_id, subject_google, motivo_cifrado, criada_em, vinculada_em)
        values(ator.id, envelope, ator.id::text, ator.perfil, 'google_workspace', 'vinculada',
          ator.id, ator.id::text, envelope, now() - interval '1 minute', now());
      insert into identidade.sessao(session_id, usuario_id, concessao_id, concessao_versao_admissao, metodo)
        values(ator.sid, ator.id, ator.id, 1, 'google_workspace');
    end if;
  end loop;

  -- Apenas a fixture de paciente, como nas demais provas do esquema restaurado.
  set local session_replication_role = replica;
  insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id) values(caso, envelope, admin);
  set local session_replication_role = origin;
  -- Outro profissional tem vínculo histórico, sem o evento novo. O vínculo
  -- familiar não libera o sino da equipe. Financeiro tem sua própria sessão.
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id,
    motivo_concessao_cifrado, projetar_aviso_vinculo)
  values (gen_random_uuid(), caso, outro, admin, envelope, false),
    (acesso_familia, caso, familia, admin, envelope, true);

  insert into operacao.barreira_concessao_acesso_profissional(ator_usuario_id, epoca, reserva_atual)
    values(admin, 1, reserva);
  insert into operacao.reserva_concessao_acesso_profissional(
    id, ator_usuario_id, epoca, estado, paciente_reservado_id, acao)
    values(reserva, admin, 1, 'aberta', caso, 'conceder');
  comando := jsonb_build_object('paciente_id', caso, 'acesso_id', acesso, 'usuario_id', prof,
    'reserva_id', reserva, 'geracao_reserva', 1, 'auditoria_id', gen_random_uuid(),
    'chave_idempotencia', 'conceder-prova-3a', 'digest_idempotencia', repeat('c', 43), 'motivo', envelope);
  for i in 1..2 loop
    resposta := pg_temp.aviso_rpc(admin, sessao_admin, 'conceder_acesso_paciente_privado',
      'api.conceder_acesso_paciente', comando);
    if resposta->>'ok' is distinct from 'true'
      or resposta#>>'{dados,id}' is distinct from acesso::text then
      raise exception 'CONCESSAO_OU_REPETICAO_3A: %', resposta;
    end if;
    resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'avisos_privado', 'api.listar_avisos');
    if resposta#>'{dados,itens}' is distinct from '[]'::jsonb
      or resposta#>>'{dados,nao_lidos}' is distinct from '0' then
      raise exception 'CLIENTE_LEGADO_RECEBEU_AVISO_3A: %', resposta;
    end if;
    resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'avisos_privado', 'api.listar_avisos',
      '{"tarefas_disponiveis":true}');
    if resposta->>'ok' is distinct from 'true'
      or resposta#>>'{dados,nao_lidos}' is distinct from '1'
      or jsonb_array_length(resposta#>'{dados,itens}') is distinct from 1
      or not ((resposta#>'{dados,itens,0}') @> jsonb_build_object(
        'tipo', 'vinculo_profissional', 'chave_origem', chave, 'paciente_id', caso,
        'destinatario_usuario_id', prof, 'por_substituicao', false, 'motivo', null::text,
        'destino_vinculo', 'visao')) then
      raise exception 'PROJECAO_UNICA_OU_DESTINATARIO_3A: %', resposta;
    end if;
  end loop;

  -- Mesma forma persistida pelo cadastro guiado: tarefa do caso com versão inicial
  -- e atribuição de repasse. O aviso deve apontar ao fluxo que já lê essa tarefa.
  insert into cadastro.tarefa_cuidado(id, paciente_id) values(caso, caso);
  insert into cadastro.tarefa_cuidado_versao(id, tarefa_id, versao, conteudo_cifrado, criado_por_usuario_id)
    values(gen_random_uuid(), caso, 1, envelope, admin);
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(evento, admin, 'cadastro_guiado.atribuir_tarefa', 'tarefa_cuidado', caso, 'permitido', gen_random_uuid());
  insert into cadastro.tarefa_atribuicao(id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id)
    values(gen_random_uuid(), caso, caso, 1, prof, admin, evento);
  comando := jsonb_build_object('tipo', 'vinculo_profissional', 'chave_origem', chave,
    'paciente_id', caso, 'chave_idempotencia', 'leitura-prova-3a', 'digest_idempotencia', repeat('l', 43),
    'tarefas_disponiveis', true);
  for i in 1..2 loop
    resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'avisos_privado', 'api.marcar_aviso_lido', comando);
    if resposta->>'ok' is distinct from 'true'
      or resposta->>'repeticao' is distinct from (i = 2)::text
      or resposta#>>'{dados,itens,0,destino_vinculo}' is distinct from 'tarefas'
      or resposta#>>'{dados,itens,0,lido}' is distinct from 'true'
      or resposta#>>'{dados,nao_lidos}' is distinct from '0' then
      raise exception 'LEITURA_OU_REPASSE_3A: %', resposta;
    end if;
  end loop;
  if not exists (select 1 from cadastro.tarefa_atribuicao
      where tarefa_id = caso and responsavel_usuario_id = prof and versao = 1)
    or not exists (select 1 from cadastro.tarefa_cuidado_versao where tarefa_id = caso and versao = 1)
    or (select count(*) from cadastro.aviso_leitura where chave_origem = chave) <> 1 then
    raise exception 'REPASSE_ALTERADO_OU_LEITURA_DUPLICADA_3A';
  end if;
  resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'tarefa_cuidado_privado', 'api.ler_tarefas_cuidado',
    jsonb_build_object('paciente_id', caso));
  if resposta->>'ok' is distinct from 'true'
    or not coalesce(resposta->'dados' @> jsonb_build_array(jsonb_build_object('tarefa_id', caso)), false) then
    raise exception 'REPASSE_INACESSIVEL_NO_DESTINO_3A: %', resposta;
  end if;

  resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'avisos_privado', 'api.listar_avisos',
    '{"tarefas_disponiveis":false}');
  if resposta#>>'{dados,itens,0,destino_vinculo}' is distinct from 'visao' then
    raise exception 'DESTINO_SEM_TAREFAS_ATIVAS_3A: %', resposta;
  end if;

  for ator in select * from (values (outro, sessao_outro), (familia, sessao_familia),
    (financeiro, sessao_financeiro)) as fixture(id, sid) loop
    resposta := pg_temp.aviso_rpc(ator.id, ator.sid, 'avisos_privado', 'api.listar_avisos',
      '{"tarefas_disponiveis":true}');
    if (case when ator.id = outro then resposta#>'{dados,itens}' is distinct from '[]'::jsonb
      else resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' end) then
      raise exception 'LISTAGEM_AUDIENCIA_INDEVIDA_3A: %', resposta;
    end if;
    resposta := pg_temp.aviso_rpc(ator.id, ator.sid, 'avisos_privado', 'api.marcar_aviso_lido', comando);
    if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then
      raise exception 'LEITURA_AUDIENCIA_INDEVIDA_3A: %', resposta;
    end if;
  end loop;

  -- Na referência composta, exercita o outro tipo na própria API e prova
  -- que a restrição estendida mantém as duas audiências independentes.
  if to_regclass('cadastro.primeiro_plano_familiar') is not null then
    insert into identidade.configuracao_sistema(id, chave, valor, tipo, rotulo, exposicao)
    select gen_random_uuid(), cfg.chave, 'true'::jsonb, 'booleano', '[TESTE] Prova Plano e 3A', 'servidor'
    from unnest(array['ffcm.plano.ativo', 'ffcm.portal_familia.ativo']) as cfg(chave)
    on conflict on constraint configuracao_sistema_chave_key do update set valor = excluded.valor;
    insert into cadastro.objetivo_cuidado(id, paciente_id) values(objetivo, caso);
    insert into cadastro.objetivo_cuidado_versao(
      id, objetivo_id, versao, conteudo_cifrado, criado_por_usuario_id, visibilidade)
      values(versao_plano, objetivo, 1, envelope, admin, 'publica');
    insert into cadastro.objetivo_cuidado_aprovacao(id, registro_id, aprovador_usuario_id)
      values(aprovacao, versao_plano, admin);
    insert into cadastro.primeiro_plano_familiar(
      id, paciente_id, preparado_por, aprovacao_id, registro_publicado_id, publicado_por, publicado_em)
      values(plano, caso, admin, aprovacao, versao_plano, admin, clock_timestamp());
    insert into cadastro.primeiro_plano_destinatario(primeiro_plano_id, acesso_id)
      values(plano, acesso_familia);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', familia, 'session_id', sessao_familia,
      'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password')))::text, true);
    set local role authenticated;
    resposta := api.admitir_sessao_familiar_nativa(gen_random_uuid());
    if resposta#>>'{usuario,id}' is distinct from familia::text then
      raise exception 'FAMILIA_NAO_ADMITIDA_3A: %', resposta;
    end if;
    resposta := api.avisos_familia(sessao_familia, gen_random_uuid(), caso,
      null, null, null, null, null, null, true);
    if not coalesce(resposta->'itens' @> jsonb_build_array(jsonb_build_object(
      'tipo', 'plano_compartilhado', 'origem_id', plano, 'lido', false)), false) then
      raise exception 'PLANO_NAO_PROJETADO_3A: %', resposta;
    end if;
    resposta := api.avisos_familia(sessao_familia, gen_random_uuid(), caso,
      'plano_compartilhado', plano, 1, null, null, null, true);
    if not coalesce(resposta->'itens' @> jsonb_build_array(jsonb_build_object(
      'tipo', 'plano_compartilhado', 'origem_id', plano, 'lido', true)), false) then
      raise exception 'PLANO_NAO_MARCADO_3A: %', resposta;
    end if;
    resposta := api.avisos_familia(sessao_familia, gen_random_uuid(), caso,
      'vinculo_profissional', acesso, 1, null, null, null, true);
    if resposta#>>'{erro,codigo}' is distinct from 'entrada_invalida' then
      raise exception 'FAMILIA_MARCOU_VINCULO_DA_EQUIPE_3A: %', resposta;
    end if;
    reset role;
    resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'avisos_privado', 'api.listar_avisos',
      '{"tarefas_disponiveis":true}');
    if exists (select 1 from jsonb_array_elements(resposta#>'{dados,itens}') item
        where item->>'tipo' = 'plano_compartilhado') then
      raise exception 'PLANO_FAMILIAR_SAIU_NO_SINO_DE_EQUIPE_3A: %', resposta;
    end if;
  end if;

  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope, versao = versao + 1 where id = acesso;
  resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'avisos_privado', 'api.listar_avisos',
    '{"tarefas_disponiveis":true}');
  if resposta#>'{dados,itens}' is distinct from '[]'::jsonb then
    raise exception 'REVOGADO_APARECEU_3A: %', resposta;
  end if;
  resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'avisos_privado', 'api.marcar_aviso_lido',
    comando || '{"chave_idempotencia":"leitura-apos-revogacao"}'::jsonb);
  if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'LEITURA_REVOGADA_3A: %', resposta;
  end if;
  resposta := pg_temp.aviso_rpc(prof, sessao_prof, 'tarefa_cuidado_privado', 'api.ler_tarefas_cuidado',
    jsonb_build_object('paciente_id', caso));
  if resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' then
    raise exception 'TAREFAS_APOS_REVOGACAO_3A: %', resposta;
  end if;

  foreach papel in array array['anon', 'authenticated', 'service_role'] loop
    if has_column_privilege(papel, 'cadastro.acesso_paciente', 'projetar_aviso_vinculo', 'insert,update')
      or has_function_privilege(papel, 'cadastro.avisos_pessoa(uuid)', 'execute') then
      raise exception 'PRIVILEGIO_DIRETO_INDEVIDO_3A: %', papel;
    end if;
  end loop;
end $$;

rollback;
do $$ begin raise notice 'AVISO_VINCULO_PROFISSIONAL_OK'; end $$;
