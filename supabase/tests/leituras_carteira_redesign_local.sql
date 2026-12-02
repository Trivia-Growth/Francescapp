-- Reutiliza a fixture de acessos gerenciados. Auth e Vault fictícios, com as
-- RPCs, RLS, grants, vínculos, versões e auditoria reais do banco local.
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261202100000_leituras_carteira_redesign.sql

begin;
set local time zone 'Asia/Tokyo';

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sessao_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  tecnico uuid := gen_random_uuid();
  sessao_tecnica uuid := gen_random_uuid();
  concessao_tecnica uuid := gen_random_uuid();
  inicio date := date_trunc('week', now() at time zone 'America/Sao_Paulo')::date;
  limite_inicial timestamptz := inicio::timestamp at time zone 'America/Sao_Paulo';
  limite_final timestamptz := (inicio + 7)::timestamp at time zone 'America/Sao_Paulo';
  envelope jsonb := public.acessos_envelope_fixture();
  cadastros_existentes bigint;
  total_existente bigint;
  pendencias_existentes bigint;
  conta record;
  sessao uuid;
  req uuid;
  alvo uuid;
  resumo jsonb;
  pagina jsonb;
  resposta jsonb;
  transporte jsonb;
  chave text;
  papel text;
begin
  select count(*), count(*) filter (where criado_em >= limite_inicial and criado_em < limite_final)
    into total_existente, cadastros_existentes from cadastro.paciente;
  select count(*) into pendencias_existentes from cadastro.paciente p where p.id <> caso_a
    and exists (select 1 from jsonb_array_elements(cadastro.sinal_operacional_caso(p.id)->'pendencias') i
      where i->>'estado' <> 'resolvida');

  insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id, criado_em)
    select gen_random_uuid(), envelope, admin, limite_inicial - interval '1 millisecond'
      from generate_series(1, 52)
    union all
    select gen_random_uuid(), envelope, admin, data
      from unnest(array[limite_inicial, limite_final - interval '1 millisecond', limite_final]) data;

  for alvo in select unnest(array[caso_a, caso_b]) loop
    req := gen_random_uuid();
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (req, admin, 'api.editar_paciente', 'paciente', alvo, 'permitido', gen_random_uuid());
    insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, auditoria_id, ator_usuario_id)
      values (gen_random_uuid(), alvo, 1, 'ativo', req, admin);
    if alvo = caso_b then
      req := gen_random_uuid();
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values (req, admin, 'api.editar_paciente', 'paciente', alvo, 'permitido', gen_random_uuid());
      insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, auditoria_id, ator_usuario_id)
        values (gen_random_uuid(), alvo, 2, 'pausado', req, admin);
    end if;
  end loop;
  insert into cadastro.acordo_acompanhamento(id, paciente_id, versao,
    dias_antecedencia_revisao, dias_retorno_encaminhamento, proxima_revisao_em, ator_usuario_id)
    values (gen_random_uuid(), caso_a, 1, 14, 30, current_date - 1, admin);

  -- A tem dois retornos vigentes. B já concluiu seu primeiro encaminhamento
  -- e tem um segundo pendente, que o profissional vinculado a A não pode contar.
  for alvo in select unnest(array[caso_a, caso_a, caso_b]) loop
    req := gen_random_uuid();
    insert into cadastro.encaminhamento(id, paciente_id) values (req, alvo);
    insert into cadastro.encaminhamento_versao(id, encaminhamento_id, versao,
      etapa, conteudo_cifrado, criado_por_usuario_id)
      values (gen_random_uuid(), req, 1, 'retorno_pendente', envelope, admin);
  end loop;
  req := gen_random_uuid();
  insert into cadastro.encaminhamento(id, paciente_id) values (req, caso_b);
  insert into cadastro.encaminhamento_versao(id, encaminhamento_id, versao, versao_esperada,
    etapa, conteudo_cifrado, criado_por_usuario_id) values
    (gen_random_uuid(), req, 1, null, 'retorno_pendente', envelope, admin),
    (gen_random_uuid(), req, 2, 1, 'concluido', envelope, admin);
  -- Em um terceiro caso há apenas uma etapa pendente histórica.
  select id into alvo from cadastro.paciente where id not in (caso_a, caso_b) limit 1;
  req := gen_random_uuid();
  insert into cadastro.encaminhamento(id, paciente_id) values (req, alvo);
  insert into cadastro.encaminhamento_versao(id, encaminhamento_id, versao, versao_esperada,
    etapa, conteudo_cifrado, criado_por_usuario_id) values
    (gen_random_uuid(), req, 1, null, 'retorno_pendente', envelope, admin),
    (gen_random_uuid(), req, 2, 1, 'concluido', envelope, admin);

  perform public.acessos_claims_fixture(admin, sessao_admin, 'oauth');
  transporte := public.acessos_assinar_fixture(
    jsonb_build_object('request_id', gen_random_uuid(), 'limite', 1), 'api.listar_pacientes');
  set local role authenticated;
  pagina := api.listar_pacientes(transporte);
  resumo := api.consultar_resumo_carteira(sessao_admin, gen_random_uuid());
  resposta := api.confirmar_vinculo_paciente(sessao_admin, gen_random_uuid(), caso_b);
  reset role;
  if jsonb_array_length(pagina#>'{dados,itens}') is distinct from 1
    or pagina#>>'{dados,proximo_cursor}' is null
    or resumo is distinct from jsonb_build_object(
      'escopo', 'carteira_autorizada', 'total_casos', total_existente + 55,
      'casos_com_pendencia_aberta', pendencias_existentes + 1,
      'cadastros_na_semana', cadastros_existentes + 2,
      'semana', jsonb_build_object('inicio', inicio, 'fim_exclusivo', inicio+7, 'fuso', 'America/Sao_Paulo'),
      'casos_aguardando_retorno', 2, 'casos_ativos', 1, 'distribuicao_por_situacao', jsonb_build_array(
        jsonb_build_object('situacao', 'a_completar', 'quantidade', total_existente + 53),
        jsonb_build_object('situacao', 'ativo', 'quantidade', 1),
        jsonb_build_object('situacao', 'pausado', 'quantidade', 1)
      ))
    or resposta is distinct from jsonb_build_object('paciente_id', caso_b)
  then raise exception 'ADMIN_OU_PAGINACAO: % %', resumo, resposta; end if;

  -- As contas gerenciadas da prova precedente têm sessão encerrada. Admitir
  -- outro SID da mesma conta exercita ambos os métodos vigentes.
  for conta in select * from acessos_contas_fixture loop
    sessao := gen_random_uuid();
    insert into auth.sessions values (sessao, conta.usuario_id, null);
    perform public.acessos_claims_fixture(conta.usuario_id, sessao,
      case conta.metodo when 'interno' then 'password' else 'oauth' end);
    set local role authenticated;
    resposta := case conta.metodo when 'interno' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from conta.usuario_id::text
      then raise exception 'SESSAO_FIXTURE_NEGADA: % %', conta.funcao, conta.metodo; end if;

    if conta.funcao <> 'administrador' then
      insert into cadastro.acesso_paciente(id, paciente_id, usuario_id,
        concedido_por_usuario_id, motivo_concessao_cifrado)
        values (gen_random_uuid(), caso_a, conta.usuario_id, admin, envelope);
    end if;
    set local role authenticated;
    if conta.funcao = 'familia' then
      begin
        perform api.consultar_resumo_carteira(sessao, gen_random_uuid());
        raise exception 'FAMILIA_LEU_RESUMO';
      exception when insufficient_privilege then if sqlerrm <> 'SEM_PERMISSAO' then raise; end if; end;
      begin
        perform api.confirmar_vinculo_paciente(sessao, gen_random_uuid(), caso_a);
        raise exception 'FAMILIA_USOU_PROVA_DE_EQUIPE';
      exception when insufficient_privilege then if sqlerrm <> 'SEM_PERMISSAO' then raise; end if; end;
      reset role;
      continue;
    end if;
    resumo := api.consultar_resumo_carteira(sessao, gen_random_uuid());
    if conta.funcao = 'administrador' then
      if (resumo->>'total_casos')::bigint is distinct from total_existente + 55
        or resumo->>'casos_ativos' is distinct from '1'
        or resumo->>'casos_aguardando_retorno' is distinct from '2'
      then raise exception 'ADMIN_GERENCIADO: %', resumo; end if;
      reset role;
      continue;
    end if;
    if resumo->>'total_casos' is distinct from '1'
      or resumo->>'casos_com_pendencia_aberta' is distinct from '1'
      or resumo->>'casos_aguardando_retorno' is distinct from '1'
      or resumo->'casos_ativos' is distinct from 'null'::jsonb
      or resumo->'distribuicao_por_situacao' is distinct from 'null'::jsonb
    then raise exception 'RESUMO_DE_OUTRO_CASO_OU_ADMIN: % % %', conta.funcao, conta.metodo, resumo; end if;

    req := gen_random_uuid();
    resposta := api.confirmar_vinculo_paciente(sessao, req, caso_a);
    if resposta is distinct from jsonb_build_object('paciente_id', caso_a)
      or api.confirmar_vinculo_paciente(sessao, gen_random_uuid(), caso_b) is not null
      or api.confirmar_vinculo_paciente(sessao, gen_random_uuid(), gen_random_uuid()) is not null
    then raise exception 'PROVA_DE_VINCULO_INCORRETA'; end if;
    reset role;
    if (select array_agg(acao order by acao) from auditoria.evento where request_id = req)
      is distinct from array['api.confirmar_vinculo_paciente', 'consultar_sessao_gerenciada']::text[]
      then raise exception 'PROVA_LEU_SECAO_OU_SEM_AUDITORIA'; end if;
    update cadastro.acesso_paciente
      set revogada_em=clock_timestamp(), revogado_por_usuario_id=admin, motivo_revogacao_cifrado=envelope
      where usuario_id=conta.usuario_id and paciente_id=caso_a and revogada_em is null;
    set local role authenticated;
    resumo := api.consultar_resumo_carteira(sessao, gen_random_uuid());
    foreach chave in array array['total_casos','casos_com_pendencia_aberta','casos_aguardando_retorno','cadastros_na_semana'] loop
      if resumo->>chave is distinct from '0' then raise exception 'ZERO_NAO_CONFIRMADO: %', resumo; end if;
    end loop;
    if api.confirmar_vinculo_paciente(sessao, gen_random_uuid(), caso_a) is not null
      then raise exception 'VINCULO_REVOGADO'; end if;
    reset role;
    update auth.sessions set not_after=clock_timestamp()-interval '1 second' where id=sessao;
    set local role authenticated;
    begin
      perform api.confirmar_vinculo_paciente(sessao, gen_random_uuid(), caso_a);
      raise exception 'SESSAO_EXPIRADA_ACEITA';
    exception when invalid_authorization_specification then null; end;
    reset role;
  end loop;

  insert into auth.users(id,email) values (tecnico,'tecnico-resumo@example.test');
  insert into auth.sessions values (sessao_tecnica,tecnico,null);
  insert into public.usuario(id,perfil) values (tecnico,'profissional');
  insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,
    motivo_cifrado,vinculada_em) values (concessao_tecnica,envelope,public.acessos_hmac_fixture('tecnico-resumo@example.test'),
      'profissional','tecnica','vinculada',tecnico,envelope,clock_timestamp());
  insert into identidade.excecao_tecnica(usuario_id,concessao_id,motivo_cifrado)
    values (tecnico,concessao_tecnica,envelope);
  insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
    values (sessao_tecnica,tecnico,concessao_tecnica,1,'tecnica');
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values (gen_random_uuid(),caso_a,tecnico,admin,envelope);
  perform public.acessos_claims_fixture(tecnico,sessao_tecnica,'password');
  set local role authenticated;
  resumo := api.consultar_resumo_carteira(sessao_tecnica, gen_random_uuid());
  if resumo->>'total_casos' is distinct from '1'
    or resumo->'casos_aguardando_retorno' is distinct from 'null'::jsonb
    or api.confirmar_vinculo_paciente(sessao_tecnica, gen_random_uuid(), caso_a)
      is distinct from jsonb_build_object('paciente_id',caso_a)
    then raise exception 'SESSAO_TECNICA_OU_FONTE_INDISPONIVEL: %', resumo; end if;
  begin
    perform api.consultar_resumo_carteira(sessao_admin, gen_random_uuid());
    raise exception 'X_SESSAO_ALHEIO_ACEITO';
  exception when invalid_authorization_specification then null; end;
  reset role;

  foreach papel in array array['anon','service_role'] loop
    if has_function_privilege(papel,'api.consultar_resumo_carteira(uuid,uuid)','execute')
      or has_function_privilege(papel,'api.confirmar_vinculo_paciente(uuid,uuid,uuid)','execute')
      then raise exception 'ACESSO_DIRETO_PRIVILEGIADO: %', papel; end if;
  end loop;
  if has_function_privilege('authenticated','identidade.perfil_leitura_carteira(uuid,uuid)','execute')
    or has_column_privilege('authenticated','cadastro.paciente','id','select')
    or has_column_privilege('ffcmapp_carteira_owner','cadastro.encaminhamento_versao','conteudo_cifrado','select')
    then raise exception 'ESCOPO_DE_GRANTS_AMPLIADO'; end if;
end $$;
rollback;
