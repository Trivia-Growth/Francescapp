-- Execute após as fixtures de sessão, barreiras e Vault no banco isolado.
-- Claims e atestado são de teste. As RPCs rodam como authenticated, como no PostgREST.
begin;
do $$
declare
  caso record;
  ator uuid;
  sessao uuid;
  req uuid;
  entrada jsonb;
  dados jsonb;
  texto text;
  mac text;
  chave bytea;
  transporte jsonb;
  resposta jsonb;
  papel text;
  n integer;
  reconhecida text;
  escritos integer;
begin
  select decode(decrypted_secret, 'base64') into strict chave
    from vault.decrypted_secrets where name = 'ffcmapp.atestado.fixture-v1';
  for caso in select * from (values
    ('acesso_barreira_composicao', 'api.consultar_barreira_concessao_acesso_profissional', 1, 2),
    ('contato_barreira_composicao', 'api.consultar_barreira_criacao_contato', 1, 2),
    ('equipe_barreira_composicao', 'api.consultar_barreira_concessao_equipe', 1, 2),
    ('tarefa_barreira_composicao', 'api.consultar_barreira_tarefa_cuidado', 2, 1)
  ) casos(rpc, acao, permitido, negado)
  loop
    foreach papel in array array['anon', 'service_role'] loop
      if has_function_privilege(papel, format('api.%I(jsonb)', caso.rpc), 'EXECUTE') then
        raise exception 'Papel % tem EXECUTE em %', papel, caso.rpc;
      end if;
    end loop;
    for n in select unnest(array[caso.permitido, caso.negado]) loop
      ator := ('10000000-0000-4000-8000-00000000000' || n)::uuid;
      sessao := ('20000000-0000-4000-8000-00000000000' || n)::uuid;
      req := gen_random_uuid();
      entrada := jsonb_build_object('request_id', req, 'operacao', caso.acao);
      dados := jsonb_build_object(
        'key_id', 'fixture-v1', 'usuario_id', ator, 'session_id', sessao,
        'request_id', req, 'operacao', caso.acao, 'emitido_em', clock_timestamp() - interval '1 second',
        'expira_em', clock_timestamp() + interval '20 seconds', 'digest_entrada',
        translate(rtrim(encode(extensions.digest(convert_to(entrada::text, 'UTF8'), 'sha256'), 'base64'), '='), '+/', '-_')
      );
      texto := dados::text;
      mac := translate(rtrim(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:' || texto, 'UTF8'), chave, 'sha256'), 'base64'), '='), '+/', '-_');
      transporte := jsonb_build_object('entrada', entrada || jsonb_build_object('atestado', dados || jsonb_build_object('mac', mac)),
        'entrada_canonica', entrada::text, 'dados_canonicos', texto);
      perform set_config('request.jwt.claims', jsonb_build_object(
        'role', 'authenticated', 'sub', ator, 'session_id', sessao,
        'amr', jsonb_build_array(jsonb_build_object('method', 'oauth'))
      )::text, true);
      perform set_config('role', 'authenticated', true);
      execute format('select api.%I($1)', caso.rpc) into resposta using transporte;
      perform set_config('role', 'none', true);
      if n = caso.permitido then
        if resposta->>'ok' is distinct from 'true' then
          raise exception 'Credencial válida recusada em %', caso.rpc;
        end if;
      elsif resposta#>>'{erro,codigo}' is distinct from 'sem_permissao' or resposta ? 'dados' then
        raise exception 'Perfil indevido recebeu resposta autorizada em %', caso.rpc;
      end if;
    end loop;
  end loop;
  -- O Edge completou a época 1 e a Netlify a época 2 com IDs próprios. Estado e trilha
  -- devem demonstrar escritas independentes, inclusive o reconhecimento do resultado.
  for caso in select * from (values
    ('concessao_acesso_profissional', 1, 1), ('criacao_contato', 1, 2),
    ('concessao_equipe', 1, 3), ('tarefa_cuidado', 2, 4)
  ) casos(sufixo, pessoa, ordem)
  loop
    ator := ('10000000-0000-4000-8000-00000000000' || caso.pessoa)::uuid;
    for n in 1..2 loop
      execute format('select count(*) from operacao.%I where id = $1 and ator_usuario_id = $2 and epoca = $3 and estado = $4',
        'reserva_' || caso.sufixo) into escritos using
        ('7' || n || '000000-0000-4000-8000-00000000000' || caso.ordem)::uuid, ator, n, 'cancelada';
      if escritos <> 1 then raise exception 'Reserva HTTP ausente em %, época %', caso.sufixo, n; end if;
      execute format('select count(*) from operacao.%I where id = $1 and reserva_id = $2 and ator_usuario_id = $3 and epoca = $4 and resultado = $5',
        'recibo_barreira_' || caso.sufixo) into escritos using
        ('8' || n || '000000-0000-4000-8000-00000000000' || caso.ordem)::uuid,
        ('7' || n || '000000-0000-4000-8000-00000000000' || caso.ordem)::uuid, ator, n, 'cancelada';
      if escritos <> 1 then raise exception 'Recibo HTTP ausente em %, época %', caso.sufixo, n; end if;
    end loop;
    execute format('select count(*) from operacao.%I where ator_usuario_id = $1 and epoca = 3 and reserva_atual is null and resultado_pendente is null',
      'barreira_' || caso.sufixo) into escritos using ator;
    if escritos <> 1 then raise exception 'Reconhecimento HTTP não liberou a barreira %', caso.sufixo; end if;
    execute format('select count(*) from operacao.%I where ator_usuario_id = $1', 'reserva_' || caso.sufixo)
      into escritos using ator;
    if escritos <> 2 then raise exception 'Reservas inesperadas em %', caso.sufixo; end if;
    execute format('select count(*) from operacao.%I where ator_usuario_id = $1', 'recibo_barreira_' || caso.sufixo)
      into escritos using ator;
    if escritos <> 2 then raise exception 'Recibos inesperados em %', caso.sufixo; end if;
  end loop;

  -- Cada comando autorizado foi executado duas vezes por plataforma na matriz HTTP.
  for reconhecida in select unnest(array[
    'api.reservar_concessao_acesso_profissional', 'api.encerrar_concessao_acesso_profissional',
    'api.reconhecer_barreira_concessao_acesso_profissional',
    'api.reservar_criacao_contato', 'api.encerrar_criacao_contato',
    'api.reconhecer_barreira_criacao_contato',
    'api.reservar_concessao_equipe', 'api.encerrar_concessao_equipe',
    'api.reconhecer_barreira_concessao_equipe',
    'api.reservar_tarefa_cuidado', 'api.encerrar_tarefa_cuidado', 'api.reconhecer_barreira_tarefa_cuidado'
  ]) loop
    if (select count(distinct request_id) from auditoria.evento where acao = reconhecida and resultado = 'permitido') <> 4 then
      raise exception 'Execução HTTP autorizada sem trilha nos dois lados em %', reconhecida;
    end if;
  end loop;
end $$;
rollback;
