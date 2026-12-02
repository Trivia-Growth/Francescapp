begin;
set local lock_timeout = '5s';
-- Financeiro e aprovação de objetivo do plano exigem vínculo de caso do profissional.
--
-- Decisão do dono de 02/12/2026 (item 22), que completa a regra de 27/11 (profissional só
-- alcança caso com `cadastro.acesso_paciente` vigente; administrador ativo alcança todos):
--   (1) o financeiro também exige vínculo — a exceção D1 de
--       `openspec/changes/financeiro-despesa-e-repasse/design.md` ("audiência financeira nunca
--       derivada do vínculo de caso") fica revogada para o profissional; o administrador ativo
--       continua alcançando todos;
--   (2) o aprovador indicado de um objetivo do plano precisa ter vínculo vigente com o paciente.
-- Mesmo padrão de 20261202120000 (#154) e 20261202140000 (#160), com uma diferença: os donos
-- destas trilhas não leem `cadastro.paciente`, então a restrição vai na tabela do dado e num
-- gate explícito nas RPCs, para a recusa sair auditada (`sem_permissao` + evento `negado`).
--
-- Financeiro (`ffcmapp_financeiro_owner`), único dado de paciente da trilha:
-- `financeiro.despesa_lancamento` (`paciente_id`, descrição e autorização cifradas).
--   - policy RESTRICTIVE FOR ALL na tabela: administrador ativo ou vínculo vigente com o
--     paciente da linha. Cobre a leitura, a inserção e o comprovante no Storage
--     (`operacao.objeto_comprovante_autorizado`, mesmo dono, não acha a linha sem vínculo);
--   - gate em `operacao.financeiro_despesa_privada` nas três ações (consultar, registrar e
--     retificar; na retificação o paciente é o da despesa original).
-- Valor acordado e apuração são por profissional, sem paciente, e não mudam.
--
-- Aprovação (`ffcmapp_aprovar_objetivo_plano_owner`): gate em
-- `operacao.aprovar_objetivo_plano_operacao_privada` antes de localizar o registro (referência
-- de produção L9546–9567). Registro inexistente e registro de caso sem vínculo respondem igual
-- para quem não é administrador.
--
-- Os corpos das duas funções são os do esquema de produção coletado em 01/12/2026
-- (`supabase/referencia/producao/schema.sql`, L14025 e L9453), acrescidos só dos gates.
-- Reversão: supabase/drafts/rollback_vinculo_financeiro_aprovacao.sql. Impacto (só leitura):
-- supabase/drafts/impacto_vinculo_financeiro_aprovacao.sql. Nenhum dos dois roda sem o dono.

-- Leituras mínimas para os gates e a policy: só as próprias linhas de acesso_paciente, só a
-- própria linha de usuário (policy existente `financeiro_owner_usuario`).
grant usage on schema cadastro to ffcmapp_financeiro_owner;
grant select (usuario_id,paciente_id,revogada_em) on cadastro.acesso_paciente
 to ffcmapp_financeiro_owner, ffcmapp_aprovar_objetivo_plano_owner;
grant select (perfil,ativo) on public.usuario to ffcmapp_financeiro_owner;
grant select (id,paciente_id) on cadastro.objetivo_cuidado to ffcmapp_aprovar_objetivo_plano_owner;

drop policy if exists financeiro_owner_acesso on cadastro.acesso_paciente;
create policy financeiro_owner_acesso on cadastro.acesso_paciente for select to ffcmapp_financeiro_owner
 using (usuario_id=(select auth_privado.uid()));
drop policy if exists aprovar_objetivo_acesso on cadastro.acesso_paciente;
create policy aprovar_objetivo_acesso on cadastro.acesso_paciente for select to ffcmapp_aprovar_objetivo_plano_owner
 using (usuario_id=(select auth_privado.uid()));
drop policy if exists aprovar_objetivo_objetivo_select on cadastro.objetivo_cuidado;
create policy aprovar_objetivo_objetivo_select on cadastro.objetivo_cuidado for select to ffcmapp_aprovar_objetivo_plano_owner
 using (true);

drop policy if exists financeiro_owner_despesa_vinculo on financeiro.despesa_lancamento;
create policy financeiro_owner_despesa_vinculo on financeiro.despesa_lancamento as restrictive for all to ffcmapp_financeiro_owner
 using (
  exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
  or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
   and ap.paciente_id=financeiro.despesa_lancamento.paciente_id and ap.revogada_em is null))
 with check (
  exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
  or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
   and ap.paciente_id=financeiro.despesa_lancamento.paciente_id and ap.revogada_em is null));

CREATE OR REPLACE FUNCTION "operacao"."financeiro_despesa_privada"("p_transporte" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
#variable_conflict use_variable
declare
  e jsonb := p_transporte->'entrada';
  ctx jsonb; ator uuid; sessao uuid; req uuid; acao text; fim timestamptz;
  auditoria_id uuid; alvo uuid; lancamento uuid; paciente uuid; versao integer;
  anterior operacao.requisicao; repeticao boolean := false; conflito boolean := false;
  resultado jsonb; corrente financeiro.despesa_lancamento;
begin
  ctx := operacao.financeiro_atestado_privada(p_transporte, array[
    'api.registrar_despesa', 'api.retificar_despesa', 'api.consultar_despesas']);
  if ctx is null then raise exception using errcode = '42501', message = 'SEM_PERMISSAO'; end if;
  ator := (ctx->>'ator')::uuid; sessao := (ctx->>'sessao')::uuid;
  req := (ctx->>'request_id')::uuid; acao := ctx->>'operacao';
  fim := (ctx->>'expira_em')::timestamptz;
  if not operacao.financeiro_audiencia_privada(ator, sessao) then
    if exists(select 1 from public.usuario where id = ator) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'despesa', null, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;

  if acao = 'api.consultar_despesas' then
    if e - array['request_id', 'paciente_id', 'atestado'] <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
    begin paciente := (e->>'paciente_id')::uuid;
    exception when invalid_text_representation then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA'; end;
    if paciente is null then raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA'; end if;
    -- Vínculo de caso (dono, 02/12/2026, item 22; revoga D1 para o profissional): o administrador
    -- ativo alcança todos os casos; os demais perfis precisam de acesso_paciente vigente.
    if not exists(select 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = 'administrador')
      and (paciente is null or not exists(select 1 from cadastro.acesso_paciente ap
        where ap.usuario_id = ator and ap.paciente_id = paciente and ap.revogada_em is null)) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'despesa', paciente, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
    end if;
    -- `id` (chave primária da linha) entra na projeção de propósito: é ele que o AAD da
    -- despesa amarra como `registro_id`, e sem ele na listagem o texto cifrado seria
    -- indecifrável na leitura. Não é segredo — é o identificador que a própria aplicação
    -- escolheu ao gravar (`despesa_id` na versão 1, `retificacao_id` na retificação).
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id,
        'despesa_id', d.despesa_id, 'versao', d.versao, 'paciente_id', d.paciente_id,
        'descricao_cifrada', d.descricao_cifrada, 'valor_centavos', d.valor_centavos,
        'data', d.data, 'responsavel_usuario_id', d.responsavel_usuario_id,
        'autorizacao_cifrada', d.autorizacao_cifrada,
        'comprovante_objeto_nome', d.comprovante_objeto_nome,
        'motivo_retificacao_cifrado', d.motivo_retificacao_cifrado,
        'autor_usuario_id', d.autor_usuario_id, 'registrado_em', d.registrado_em)
      order by d.registrado_em, d.id), '[]'::jsonb)
      into resultado
      from (select q.* from financeiro.despesa_lancamento q where q.paciente_id = paciente
        order by q.registrado_em, q.id limit 500) d;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values(gen_random_uuid(), ator, acao, 'despesa', paciente, 'permitido', req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    return jsonb_build_object('ok', true, 'dados', resultado, 'request_id', req);
  end if;

  if acao = 'api.registrar_despesa' then
    if e - array['request_id', 'despesa_id', 'paciente_id', 'descricao_cifrada', 'valor_centavos',
      'data', 'responsavel_usuario_id', 'autorizacao_cifrada', 'comprovante',
      'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado'] <> '{}'::jsonb
      or jsonb_typeof(e->'comprovante') is distinct from 'object'
      or jsonb_typeof(e->'autorizacao_cifrada') is distinct from 'object'
      or e->>'paciente_id' is null then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
  else
    if e - array['request_id', 'despesa_id', 'retificacao_id', 'descricao_cifrada', 'valor_centavos',
      'data', 'responsavel_usuario_id', 'autorizacao_cifrada', 'motivo_retificacao_cifrado',
      'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado'] <> '{}'::jsonb
      or jsonb_typeof(e->'motivo_retificacao_cifrado') is distinct from 'object'
      or jsonb_typeof(e->'autorizacao_cifrada') is distinct from 'object' then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
  end if;
  begin
    alvo := (e->>'despesa_id')::uuid;
    lancamento := coalesce((e->>'retificacao_id')::uuid, alvo);
    paciente := (e->>'paciente_id')::uuid;
    auditoria_id := (e->>'auditoria_id')::uuid;
    perform (e->>'data')::date, (e->>'responsavel_usuario_id')::uuid;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or data_exception then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end;
  if alvo is null or lancamento is null or auditoria_id is null
    or e->>'responsavel_usuario_id' is null or e->>'data' is null
    or jsonb_typeof(e->'descricao_cifrada') is distinct from 'object'
    or jsonb_typeof(e->'valor_centavos') is distinct from 'number'
    or coalesce(e->>'valor_centavos', '') !~ '^[1-9][0-9]*$'
    or (e->>'valor_centavos')::bigint > 1000000000
    or coalesce(length(btrim(e->>'chave_idempotencia')) between 1 and 256, false) is not true
    or coalesce(e->>'digest_idempotencia', '') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  -- Na retificação o paciente é o da despesa (invisível, e portanto nulo, sem vínculo).
  if acao = 'api.retificar_despesa' then
    select d.paciente_id into paciente from financeiro.despesa_lancamento d where d.despesa_id = alvo limit 1;
  end if;
  -- Vínculo de caso (dono, 02/12/2026, item 22; revoga D1 para o profissional): o administrador
  -- ativo alcança todos os casos; os demais perfis precisam de acesso_paciente vigente.
  if not exists(select 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = 'administrador')
    and (paciente is null or not exists(select 1 from cadastro.acesso_paciente ap
      where ap.usuario_id = ator and ap.paciente_id = paciente and ap.revogada_em is null)) then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values(gen_random_uuid(), ator, acao, 'despesa', alvo, 'negado', req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;

  insert into operacao.requisicao(id, ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id, resultado_versao)
    values(gen_random_uuid(), ator, acao, e->>'chave_idempotencia', e->>'digest_idempotencia', 'concluida', lancamento, 1)
    on conflict (ator_usuario_id, operacao, chave_idempotencia) do nothing returning * into anterior;
  if not found then
    select * into anterior from operacao.requisicao r where r.ator_usuario_id = ator
      and r.operacao = acao and r.chave_idempotencia = e->>'chave_idempotencia';
    if anterior.digest_entrada is distinct from e->>'digest_idempotencia'
      or anterior.estado is distinct from 'concluida' or anterior.resultado_id is distinct from lancamento
      or not exists(select 1 from financeiro.despesa_lancamento d where d.id = lancamento) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'despesa', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito_idempotencia'), 'request_id', req);
    end if;
    repeticao := true;
  else
    if acao = 'api.registrar_despesa' then
      versao := 1;
    else
      -- Retificação: lê a versão corrente e grava a seguinte. Sem `for share` de propósito —
      -- a tabela é append-only, não há privilégio de UPDATE para travar linha, e duas
      -- retificações concorrentes colidem no `unique (despesa_id, versao)`, que é recusa do
      -- banco e cai no tratamento de conflito abaixo.
      select * into corrente from financeiro.despesa_lancamento d where d.despesa_id = alvo
        and d.versao = (select max(z.versao) from financeiro.despesa_lancamento z where z.despesa_id = alvo);
      if not found then conflito := true; else versao := corrente.versao + 1; paciente := corrente.paciente_id; end if;
    end if;
    if not conflito then
      begin
        insert into financeiro.despesa_lancamento(id, despesa_id, versao, paciente_id, descricao_cifrada,
          valor_centavos, data, responsavel_usuario_id, autorizacao_cifrada,
          comprovante_objeto_nome, comprovante_mime, comprovante_tamanho_bytes, comprovante_digest,
          motivo_retificacao_cifrado, autor_usuario_id)
          values(lancamento, alvo, versao, paciente, e->'descricao_cifrada',
            (e->>'valor_centavos')::bigint, (e->>'data')::date, (e->>'responsavel_usuario_id')::uuid,
            e->'autorizacao_cifrada',
            e#>>'{comprovante,objeto_nome}', e#>>'{comprovante,mime_type}',
            (e#>>'{comprovante,tamanho_bytes}')::integer, e#>>'{comprovante,digest}',
            e->'motivo_retificacao_cifrado', ator);
      exception when unique_violation or check_violation or foreign_key_violation or not_null_violation or invalid_text_representation then
        conflito := true;
      end;
    end if;
    if conflito then
      delete from operacao.requisicao where id = anterior.id;
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'despesa', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito'), 'request_id', req);
    end if;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(case when repeticao then gen_random_uuid() else auditoria_id end, ator, acao, 'despesa', alvo, 'permitido', req);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  if fim <= clock_timestamp() or not exists(select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  select jsonb_build_object(
      'id', d.id,
      'despesa_id', d.despesa_id, 'versao', d.versao, 'paciente_id', d.paciente_id,
      'descricao_cifrada', d.descricao_cifrada, 'valor_centavos', d.valor_centavos,
      'data', d.data, 'responsavel_usuario_id', d.responsavel_usuario_id,
      'autorizacao_cifrada', d.autorizacao_cifrada,
      'comprovante_objeto_nome', d.comprovante_objeto_nome,
      'motivo_retificacao_cifrado', d.motivo_retificacao_cifrado,
      'autor_usuario_id', d.autor_usuario_id, 'registrado_em', d.registrado_em)
    into resultado from financeiro.despesa_lancamento d where d.id = lancamento;
  return jsonb_build_object('ok', true, 'repeticao', repeticao, 'dados', resultado, 'request_id', req);
end $_$;


CREATE OR REPLACE FUNCTION "operacao"."aprovar_objetivo_plano_operacao_privada"("p_transporte" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
#variable_conflict use_variable
declare
  e jsonb := p_transporte->'entrada'; a jsonb := e->'atestado';
  ator uuid; sessao uuid; req uuid; registro uuid;
  inicio timestamptz; fim timestamptz; concessao uuid; perfil text; dominio text; sujeito text;
  google record; autorizado boolean := false; resultado jsonb; linha cadastro.objetivo_cuidado_aprovacao;
begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(e) is distinct from 'object'
    or e - array['request_id', 'registro_id', 'atestado'] <> '{}'::jsonb
    or jsonb_typeof(a) is distinct from 'object' then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  begin
    ator := auth_privado.uid(); sessao := (auth_privado.jwt()->>'session_id')::uuid;
    req := (e->>'request_id')::uuid; registro := (e->>'registro_id')::uuid;
    inicio := (a->>'emitido_em')::timestamptz; fim := (a->>'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end;
  if ator is null or sessao is null or req is null or registro is null
    or inicio is null or fim is null or a->>'usuario_id' is distinct from ator::text
    or a->>'session_id' is distinct from sessao::text or a->>'request_id' is distinct from req::text
    or a->>'operacao' is distinct from 'api.aprovar_objetivo_plano'
    or inicio > clock_timestamp() or fim <= clock_timestamp() or fim <= inicio or fim - inicio > interval '30 seconds'
    or identidade.verificar_assinatura_atestado(p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos', e - 'atestado', a - 'mac', a->>'mac') is distinct from true then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  -- Colaborador geral via Google Workspace (administrador ou profissional) — mesmo padrão de
  -- operacao.plano_cuidado_operacao_privada — seguido da exceção técnica, restrita a
  -- administrador, como em operacao.criar_concessao_equipe_privado.
  -- DF-023: autenticação real compartilhada; autorização abaixo preservada.
 declare contexto_gerenciado jsonb; begin
  contexto_gerenciado:=identidade.contexto_acesso_vigente(false);
  if contexto_gerenciado->>'perfil' in ('administrador','profissional') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
   perfil:=contexto_gerenciado->>'perfil';
  end if;
 end;
 if not autorizado and not identidade.cadastro_gerenciado_proprio(false) then
 if bloqueios_auth.travar(ator, sessao) is true then
    select dominio_workspace into dominio from identidade.configuracao_auth_nativo where google_unico_oauth_confirmado for share;
    if found and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr') = 'array' then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method' = 'oauth') then
      select i.provider_id, i.identity_data into google from auth_privado.identidades() i where i.user_id = ator and i.provider = 'google'
        and bloqueios_auth.travar(ator, sessao)
        and exists(select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp()))
        and (select count(*) from auth_privado.identidades() j where j.user_id = ator and j.provider = 'google') = 1;
      if google.identity_data->>'sub' = google.provider_id and google.identity_data->>'email_verified' = 'true' and google.identity_data#>>'{custom_claims,hd}' = dominio then
        select c.id, c.perfil, c.subject_google into concessao, perfil, sujeito from identidade.concessao_equipe c
          where c.usuario_id = ator and c.estado = 'vinculada' and c.metodo = 'google_workspace' for share;
        if found and perfil in ('administrador', 'profissional') and sujeito = google.provider_id then
          perform 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = perfil for share;
          if found then
            perform 1 from identidade.sessao s where s.session_id = sessao and s.usuario_id = ator and s.concessao_id = concessao
              and s.metodo = 'google_workspace' and s.revogada_em is null and s.encerrada_em is null for share;
            if found then
              perform 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp());
              autorizado := found;
            end if;
          end if;
        end if;
      end if;
    end if;
    if not autorizado and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr') = 'array' then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method' = 'password') then
      select c.id into concessao from identidade.concessao_equipe c
        where c.usuario_id = ator and c.estado = 'vinculada' and c.metodo = 'tecnica' and c.perfil = 'administrador' for share;
      if found then
        perform 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = 'administrador' for share;
        if found then
          perform 1 from identidade.excecao_tecnica x where x.usuario_id = ator and x.concessao_id = concessao for share;
          if found then
            perform 1 from identidade.sessao s where s.session_id = sessao and s.usuario_id = ator and s.concessao_id = concessao
              and s.metodo = 'tecnica' and s.revogada_em is null and s.encerrada_em is null for share;
            if found then
              perform 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp());
              autorizado := found;
              perfil := 'administrador';
            end if;
          end if;
        end if;
      end if;
    end if;
  end if;
 end if; -- autenticador legado só quando contexto não admitiu

  -- Gate extra: colaborador autorizado só aprova se for administrador ou estiver ativo na
  -- lista de aprovadores indicados.
  if autorizado and perfil <> 'administrador'
    and not exists(select 1 from identidade.aprovador_plano_cuidado c where c.usuario_id = ator and c.ativo) then
    autorizado := false;
  end if;
  if not autorizado or fim <= clock_timestamp() then
    if exists(select 1 from public.usuario where id = ator) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, 'api.aprovar_objetivo_plano', 'objetivo_cuidado_aprovacao', registro, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;
  -- Vínculo de caso (dono, 02/12/2026, item 22): o aprovador indicado só aprova objetivo de
  -- paciente com acesso_paciente vigente; o administrador ativo alcança todos. Registro
  -- inexistente e registro de caso sem vínculo têm a mesma resposta para quem não é administrador.
  if perfil is distinct from 'administrador' and not exists(select 1 from cadastro.objetivo_cuidado_versao v
      join cadastro.objetivo_cuidado o on o.id = v.objetivo_id
      join cadastro.acesso_paciente ap on ap.paciente_id = o.paciente_id
    where v.id = registro and ap.usuario_id = ator and ap.revogada_em is null) then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values(gen_random_uuid(), ator, 'api.aprovar_objetivo_plano', 'objetivo_cuidado_aprovacao', registro, 'negado', req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;
  perform 1 from cadastro.objetivo_cuidado_versao v where v.id = registro for share;
  if not found then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values(gen_random_uuid(), ator, 'api.aprovar_objetivo_plano', 'objetivo_cuidado_aprovacao', registro, 'negado', req);
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito'), 'request_id', req);
  end if;
  if fim <= clock_timestamp() or not exists(select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  insert into cadastro.objetivo_cuidado_aprovacao(id, registro_id, aprovador_usuario_id)
    values(gen_random_uuid(), registro, ator)
    on conflict (registro_id, aprovador_usuario_id) do nothing
    returning * into linha;
  if linha.id is null then
    select * into linha from cadastro.objetivo_cuidado_aprovacao a where a.registro_id = registro and a.aprovador_usuario_id = ator;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(gen_random_uuid(), ator, 'api.aprovar_objetivo_plano', 'objetivo_cuidado_aprovacao', registro, 'permitido', req);
  if fim <= clock_timestamp() or not exists(select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  resultado := jsonb_build_object('registro_id', linha.registro_id, 'aprovador_usuario_id', linha.aprovador_usuario_id, 'aprovado_em', linha.aprovado_em);
  return jsonb_build_object('ok', true, 'dados', resultado, 'request_id', req);
end $$;


commit;
