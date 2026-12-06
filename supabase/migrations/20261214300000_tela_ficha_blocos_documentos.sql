-- bff-ficha (Edge): o pedido de blocos aceita `documentos`. A primeira dobra traz os documentos
-- sem conferir o compartilhamento no Google Drive (`carregando`); a Edge confere sob demanda
-- pedindo `documentos` aqui, com a mesma regra, projeção e evento (`api.ler_documentos`) da
-- primeira dobra e da rota de documentos. O cabeçalho passa a levar a versão do cadastro, e
-- `desligados` cobre todos os interruptores que as rotas por bloco decidem na Edge (achado da
-- prova ponta a ponta: retrato e relatos seguem `ffcm.pacientes.ativo`, a situação segue
-- `ffcm.cadastro.edicao_ativa`, pendências e tarefas têm interruptor próprio).
-- Reversão: reaplicar as duas definições de 20261214150000.
begin;
set local lock_timeout = '5s';
grant ffcmapp_tela_ficha_owner to current_user with inherit false, set true;
grant create on schema api, operacao to ffcmapp_tela_ficha_owner;
set local role ffcmapp_tela_ficha_owner;
-- O cabeçalho passa a levar a versão do cadastro (a projeção do nome a exige).
create or replace function operacao.tela_ficha_montar(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb, p_operacao text, p_blocos text[]
) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  entrada jsonb := p_comando->'entrada';
  paciente uuid;
  sessao jsonb;
  perfil text;
  vinculado boolean := false;
  recusa text;
  blocos jsonb := '{}'::jsonb;
  desligados text[] := '{}';
  b text;
begin
  if ator is null or p_sessao_id is null or p_request_id is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if coalesce(entrada->>'paciente_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  paciente := (entrada->>'paciente_id')::uuid;

  -- A única admissão de sessão do pedido (leitura sem trava, um evento de sessão).
  sessao := api.consultar_sessao_pedido_nativa(p_request_id,
    case when p_operacao = 'api.tela_ficha' then 'GET /api/telas/ficha/~' else 'GET /api/telas/ficha/~/blocos' end, false);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  recusa := operacao.tela_ficha_atestado(p_sessao_id, p_request_id, p_comando, p_operacao,
    case when p_operacao = 'api.tela_ficha' then array['paciente_id', 'desligados']
      else array['paciente_id', 'nomes', 'desligados'] end);
  -- Interruptores de serviço que as rotas decidem na Edge (catálogo com padrão do ambiente)
  -- chegam na entrada atestada: o bloco desligado não é lido nem auditado, como na rota.
  if recusa is null and entrada ? 'desligados' then
    if jsonb_typeof(entrada->'desligados') <> 'array' or jsonb_array_length(entrada->'desligados') > 12
      or exists (select 1 from jsonb_array_elements(entrada->'desligados') d
        where jsonb_typeof(d) <> 'string' or d #>> '{}' not in ('retrato', 'relatos', 'pendencias', 'linha_tempo', 'documentos', 'situacao',
          'plano', 'andamento', 'rede', 'tarefas', 'anamnese')) then
      return '{"erro":{"codigo":"entrada_invalida"}}';
    end if;
    select array_agg(d) into desligados from jsonb_array_elements_text(entrada->'desligados') d;
  end if;
  if recusa is null and perfil not in ('administrador', 'profissional') then recusa := 'sem_permissao'; end if;
  -- Interruptor por perfil: desligado, a tela não existe para ele (404), sem ler o caso.
  if recusa is null and not exists (select 1 from identidade.configuracao_sistema c
      where c.chave = 'ffcm.telas.ficha.perfis' and jsonb_typeof(c.valor) = 'array' and c.valor ? perfil) then
    return '{"erro":{"codigo":"indisponivel"}}';
  end if;
  if recusa is null then
    vinculado := exists (select 1 from cadastro.acesso_paciente a
      where a.paciente_id = paciente and a.usuario_id = ator and a.revogada_em is null);
    if not exists (select 1 from cadastro.paciente p where p.id = paciente)
      or (perfil = 'profissional' and not vinculado) then
      recusa := 'sem_permissao';
    end if;
  end if;
  if recusa is not null then
    -- Recusa do caso: um evento, sem identificar o caso (como Etapas e a Ficha da equipe).
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, p_operacao, 'paciente', null, 'negado', p_request_id);
    return jsonb_build_object('erro', jsonb_build_object('codigo', recusa));
  end if;

  -- A leitura de edição (situação) é da Administradora; na primeira dobra só ela a recebe.
  if p_operacao = 'api.tela_ficha' and perfil = 'administrador' then p_blocos := p_blocos || 'situacao'::text; end if;
  foreach b in array p_blocos loop
    -- Bloco que falha não derruba os outros: o subbloco desfaz só a parte dele (leitura e
    -- evento). `sem_permissao` só vem da regra explícita do bloco; qualquer exceção é `erro`.
    if b = any(desligados) then
      blocos := blocos || jsonb_build_object(b, '{"estado":"indisponivel"}'::jsonb);
      continue;
    end if;
    begin
      blocos := blocos || jsonb_build_object(b, operacao.tela_ficha_bloco(b, ator, perfil, paciente, vinculado, p_request_id));
    exception when others then
      blocos := blocos || jsonb_build_object(b, '{"estado":"erro"}'::jsonb);
    end;
  end loop;

  return jsonb_build_object('paciente_id', paciente, 'perfil', perfil,
    'gere_caso', perfil = 'profissional' and exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator),
    'cabecalho', (select jsonb_build_object('nome', p.nome_cifrado, 'nome_preferencia', p.nome_preferencia_cifrado,
      'versao', p.versao,
      'situacao', case when perfil = 'administrador' then (select a.situacao from cadastro.acompanhamento_caso a
        where a.paciente_id = p.id order by a.versao desc limit 1) end)
      from cadastro.paciente p where p.id = paciente),
    'blocos', blocos);
end $$;
create or replace function api.tela_ficha_blocos(p_sessao_id uuid, p_request_id uuid, p_comando jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare nomes text[];
begin
  if jsonb_typeof(p_comando#>'{entrada,nomes}') is distinct from 'array'
    or jsonb_array_length(p_comando#>'{entrada,nomes}') not between 1 and 6
    or exists (select 1 from jsonb_array_elements(p_comando#>'{entrada,nomes}') n
      where jsonb_typeof(n) <> 'string' or n #>> '{}' not in ('plano', 'rede', 'tarefas', 'anamnese', 'relatos', 'documentos'))
    or (select count(distinct n) from jsonb_array_elements_text(p_comando#>'{entrada,nomes}') n)
      <> jsonb_array_length(p_comando#>'{entrada,nomes}') then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  select array_agg(n) into nomes from jsonb_array_elements_text(p_comando#>'{entrada,nomes}') n;
  return operacao.tela_ficha_montar(p_sessao_id, p_request_id, p_comando, 'api.tela_ficha_blocos', nomes);
end $$;
reset role;
revoke create on schema api, operacao from ffcmapp_tela_ficha_owner;
revoke ffcmapp_tela_ficha_owner from current_user;
commit;
