\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql

-- A rota de equipe precisa reconhecer a mesma conta interna que já tem sessão válida.
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261126300000_avisos_no_app.sql
\ir ../migrations/20261126300100_grant_avisos_teste.sql
-- Verifica a migration corretiva com o papel de migração sem superusuário.
alter function operacao.avisos_privada(jsonb) owner to acessos_migrador_fixture;
set role acessos_migrador_fixture;
\ir ../migrations/20261212700000_avisos_contas_gerenciadas.sql
reset role;
begin;
do $$
declare
  c record;
  t jsonb;
  r jsonb;
  req uuid;
  sid uuid;
  papel text;
begin
  foreach papel in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(papel, 'identidade.cadastro_gerenciado_proprio(boolean)', 'EXECUTE')
      or has_function_privilege(papel, 'identidade.contexto_acesso_vigente(boolean)', 'EXECUTE')
      or has_function_privilege(papel, 'operacao.avisos_privada(jsonb)', 'EXECUTE') then
      raise exception 'ACESSO_DIRETO_INDEVIDO_A_AVISOS: %', papel;
    end if;
  end loop;
  -- Mesmo responsável nos dois casos. A projeção só pode mostrar o caso com vínculo.
  select usuario_id into strict c
    from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  -- A suíte base revogou os vínculos anteriores. Reabra só o vínculo do caso A.
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id,
    concedido_por_usuario_id, motivo_concessao_cifrado)
  values (gen_random_uuid(), '44000000-0000-4000-8000-000000000001', c.usuario_id,
    '11000000-0000-4000-8000-000000000001', public.acessos_envelope_fixture());
  with auditorias as (
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    select gen_random_uuid(), c.usuario_id, 'api.editar_paciente', 'paciente', caso, 'permitido', gen_random_uuid()
    from unnest(array[
      '44000000-0000-4000-8000-000000000001'::uuid,
      '44000000-0000-4000-8000-000000000002'::uuid
    ]) caso
    returning id, objeto_id
  )
  insert into cadastro.acompanhamento_caso(
    id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id
  )
  select gen_random_uuid(), objeto_id, 1, 'ativo', c.usuario_id, id, c.usuario_id
  from auditorias;
  insert into cadastro.acordo_acompanhamento(
    id, paciente_id, versao, dias_entre_atualizacoes, dias_antecedencia_revisao,
    dias_retorno_encaminhamento, proxima_revisao_em, ator_usuario_id
  )
  select gen_random_uuid(), caso, 1, 30, 7, 30, current_date - 30, c.usuario_id
  from unnest(array[
    '44000000-0000-4000-8000-000000000001'::uuid,
    '44000000-0000-4000-8000-000000000002'::uuid
  ]) caso;
  for c in select * from acessos_contas_fixture where metodo = 'interno' order by funcao loop
    sid := gen_random_uuid();
    insert into auth.sessions values (sid, c.usuario_id, null);
    perform public.acessos_claims_fixture(c.usuario_id, sid, 'password');
    set local role authenticated;
    r := api.admitir_sessao_interna_nativa(gen_random_uuid());
    reset role;
    if r#>>'{usuario,funcao}' is distinct from c.funcao then
      raise exception 'SESSAO_INTERNA_DA_FIXTURE_INVALIDA: %', c.funcao;
    end if;
    req := gen_random_uuid();
    t := public.acessos_assinar_fixture(jsonb_build_object('request_id', req), 'api.listar_avisos');
    set local role authenticated;
    r := api.avisos_privado(t);
    reset role;
    if c.funcao in ('administrador', 'case_manager', 'profissional') then
      if r->>'ok' is distinct from 'true' then
        raise exception 'LISTAR_AVISOS_RECUSADO_A_CONTA_INTERNA: % %', c.funcao, r;
      end if;
      if (c.funcao = 'case_manager' and not exists (
        select 1 from jsonb_array_elements(r#>'{dados,itens}') item
        where item->>'paciente_id' = '44000000-0000-4000-8000-000000000001'
      )) or exists (
        select 1 from jsonb_array_elements(r#>'{dados,itens}') item
        where item->>'paciente_id' = '44000000-0000-4000-8000-000000000002'
      ) then
        raise exception 'AUDIENCIA_AVISOS_DA_CONTA_INTERNA_INCORRETA: % %', c.funcao, r;
      end if;
      if c.funcao = 'administrador' and r#>'{dados,itens}' is distinct from '[]'::jsonb then
        raise exception 'ADMINISTRADORA_SEM_VINCULO_RECEBEU_AVISOS: %', r;
      end if;
    elsif r#>>'{erro,codigo}' is distinct from 'sem_permissao' then
      raise exception 'CONTA_FAMILIAR_LEU_AVISOS_DA_EQUIPE: %', r;
    end if;
    if c.funcao = 'administrador' then
      update public.usuario set ativo = false where id = c.usuario_id;
    else
      update identidade.sessao set encerrada_em = clock_timestamp() where session_id = sid;
    end if;
    t := public.acessos_assinar_fixture(
      jsonb_build_object('request_id', gen_random_uuid()), 'api.listar_avisos'
    );
    set local role authenticated;
    r := api.avisos_privado(t);
    reset role;
    if r#>>'{erro,codigo}' is distinct from 'sem_permissao' then
      raise exception 'CONTA_DESATIVADA_OU_SESSAO_ENCERRADA_LEU_AVISOS: % %', c.funcao, r;
    end if;
  end loop;
end $$;
rollback;
\echo Avisos de contas gerenciadas: admissão e negativas verificadas
