-- Orca 27 · Acesso da família pela equipe (FR-037, decisão D3).
--
-- Defeito: não havia caminho oficial para a Administradora (nem para o CM responsável) dar a
-- uma conta Família já criada acesso a um caso. A concessão de equipe recusa o perfil família,
-- `api.conceder_acesso_familiar_privado` nunca teve grant nem rota, e a pré-autorização só
-- materializa pelo convite por e-mail, que segue travado no código.
--
-- `api.vinculo_familia` (domínio `vinculo-familia` da agregadora `api`, exceção E12):
--   listar   vínculos de contas Família no caso (vigentes e encerrados);
--   vincular uma conta Família ATIVA (e-mail confirmado pelo código) encontrada pelo HMAC do
--            e-mail, nunca por id escolhido pelo cliente;
--   revogar  o vínculo de uma conta Família do caso, com motivo cifrado; efeito imediato
--            (toda leitura familiar exige `acesso_paciente.revogada_em is null`).
-- Alçada: sessão vigente provada pelo banco, atestado do servidor e `cadastro.gere_caso`
-- (Administradora ativa: todos os casos; profissional só se for CM atual do caso com vínculo
-- vigente). Toda recusa e toda operação ficam em `auditoria.evento`. O papel só enxerga vínculos
-- de contas Família: vínculo de profissional nunca é lido, criado nem fechado por aqui.
-- O convite por e-mail continua travado; nada aqui o destrava.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.vinculo_familia_migrador', current_user, true);

create role ffcmapp_vinculo_familia_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_vinculo_familia_owner to current_user with inherit false, set true;
grant usage on schema public, cadastro, identidade, auditoria, auth_privado to ffcmapp_vinculo_familia_owner;
grant usage, create on schema api, operacao to ffcmapp_vinculo_familia_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), cadastro.gere_caso(uuid, uuid)
  to ffcmapp_vinculo_familia_owner;

-- EXECUTE de funções alheias é concedido pelos próprios donos (migrador restrito incluso).
do $$
declare
  alvo text;
  dono text;
  concedidos text[] := '{}';
begin
  foreach alvo in array array[
    'api.consultar_sessao_nativa(uuid)',
    'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)'
  ] loop
    select r.rolname into strict dono from pg_proc p join pg_roles r on r.oid = p.proowner
      where p.oid = to_regprocedure(alvo);
    if dono <> current_user and not pg_has_role(current_user, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
    perform set_config('role', dono, true);
    execute format('grant execute on function %s to ffcmapp_vinculo_familia_owner', alvo);
    perform set_config('role', current_setting('ffcmapp.vinculo_familia_migrador'), true);
  end loop;
  foreach dono in array concedidos loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;

grant select (id, perfil, ativo) on public.usuario to ffcmapp_vinculo_familia_owner;
-- `for update`/`for share` exigem UPDATE: a coluna inócua vem com política que nunca grava.
grant select (id), update (versao) on cadastro.paciente to ffcmapp_vinculo_familia_owner;
grant select (operacao_id, usuario_id, email_hmac, funcao, estado, nome_cifrado, email_cifrado)
  on identidade.acesso_gerenciado to ffcmapp_vinculo_familia_owner;
grant select (id, paciente_id, usuario_id, concedido_em, revogada_em, versao)
  on cadastro.acesso_paciente to ffcmapp_vinculo_familia_owner;
grant insert (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
  on cadastro.acesso_paciente to ffcmapp_vinculo_familia_owner;
grant update (revogada_em, revogado_por_usuario_id, motivo_revogacao_cifrado, versao)
  on cadastro.acesso_paciente to ffcmapp_vinculo_familia_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota, paciente_id)
  on auditoria.evento to ffcmapp_vinculo_familia_owner;

-- O papel não inicia sessão e só serve à função abaixo: enxerga contas e vínculos Família.
create policy vinculo_familia_usuario on public.usuario for select to ffcmapp_vinculo_familia_owner
  using (perfil = 'familia');
create policy vinculo_familia_paciente on cadastro.paciente for select to ffcmapp_vinculo_familia_owner
  using (true);
create policy vinculo_familia_paciente_lock on cadastro.paciente for update to ffcmapp_vinculo_familia_owner
  using (true) with check (false);
create policy vinculo_familia_conta on identidade.acesso_gerenciado for select to ffcmapp_vinculo_familia_owner
  using (funcao = 'familia');
create policy vinculo_familia_acesso on cadastro.acesso_paciente for select to ffcmapp_vinculo_familia_owner
  using (exists (select 1 from public.usuario u where u.id = acesso_paciente.usuario_id and u.perfil = 'familia'));
create policy vinculo_familia_acesso_inserir on cadastro.acesso_paciente for insert to ffcmapp_vinculo_familia_owner
  with check (concedido_por_usuario_id = (select auth_privado.uid())
    and exists (select 1 from public.usuario u where u.id = acesso_paciente.usuario_id
      and u.perfil = 'familia' and u.ativo));
create policy vinculo_familia_acesso_revogar on cadastro.acesso_paciente for update to ffcmapp_vinculo_familia_owner
  using (exists (select 1 from public.usuario u where u.id = acesso_paciente.usuario_id and u.perfil = 'familia'))
  with check (revogada_em is not null and revogado_por_usuario_id = (select auth_privado.uid())
    and motivo_revogacao_cifrado is not null);
create policy vinculo_familia_auditoria on auditoria.evento for insert to ffcmapp_vinculo_familia_owner
  with check (ator_usuario_id = (select auth_privado.uid())
    and acao in ('api.listar_vinculos_familia', 'api.vincular_familia', 'api.revogar_vinculo_familia',
      'api.vinculo_familia')
    and rota in ('GET /api/vinculo-familia', 'POST /api/vinculo-familia',
      'POST /api/vinculo-familia/revogacao'));

set local role ffcmapp_vinculo_familia_owner;
create function operacao.vinculo_familia(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  op text := entrada->>'operacao';
  acao text;
  rota text;
  chaves text[];
  emitido timestamptz;
  expira timestamptz;
  paciente uuid;
  acesso uuid;
  familiar uuid;
  contas int;
  existente record;
  recusa text;
  dados jsonb;
  existe boolean;
begin
  if p_sessao_id is null or p_request_id is null or ator is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  case op
    when 'listar' then
      acao := 'api.listar_vinculos_familia'; rota := 'GET /api/vinculo-familia';
      chaves := array['operacao', 'paciente_id', 'request_id', 'atestado'];
    when 'vincular' then
      acao := 'api.vincular_familia'; rota := 'POST /api/vinculo-familia';
      chaves := array['operacao', 'paciente_id', 'request_id', 'atestado', 'acesso_id', 'email_hmac', 'motivo_cifrado'];
    when 'revogar' then
      acao := 'api.revogar_vinculo_familia'; rota := 'POST /api/vinculo-familia/revogacao';
      chaves := array['operacao', 'paciente_id', 'request_id', 'atestado', 'acesso_id', 'motivo_cifrado'];
    else
      acao := 'api.vinculo_familia'; rota := 'POST /api/vinculo-familia'; recusa := 'entrada_invalida';
  end case;

  if recusa is null and (pg_column_size(p_comando) > 8192
    or jsonb_typeof(atestado) is distinct from 'object'
    or entrada - chaves <> '{}'::jsonb
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from 'api.vinculo_familia'
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true) then
    recusa := 'sem_permissao';
  end if;
  if recusa is null then
    begin
      emitido := (atestado->>'emitido_em')::timestamptz;
      expira := (atestado->>'expira_em')::timestamptz;
      paciente := (entrada->>'paciente_id')::uuid;
      acesso := (entrada->>'acesso_id')::uuid;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      recusa := 'entrada_invalida';
    end;
  end if;
  if recusa is null and (emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
    or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
    or expira - emitido > interval '30 seconds') then
    recusa := 'sem_permissao';
  end if;
  if recusa is null and (paciente is null
    or (op <> 'listar' and (acesso is null or jsonb_typeof(entrada->'motivo_cifrado') is distinct from 'object'))
    or (op = 'vincular' and coalesce(entrada->>'email_hmac', '') !~ '^[A-Za-z0-9_-]{43}$')) then
    recusa := 'entrada_invalida';
  end if;
  -- Gate preliminar sem trava: quem não gere o caso é recusado sem tocar na linha do caso.
  if recusa is null and (perfil not in ('administrador', 'profissional')
    or not cadastro.gere_caso(ator, paciente)) then
    recusa := 'sem_permissao';
  end if;
  -- Trava do caso (a mesma linha que a substituição de CM e a revogação de vínculo travam) e
  -- alçada lida de novo sob a trava: uma troca de responsável concorrente termina antes ou
  -- espera esta operação.
  if recusa is null then
    if op = 'listar' then
      perform 1 from cadastro.paciente p where p.id = paciente for share;
    else
      perform 1 from cadastro.paciente p where p.id = paciente for update;
    end if;
    existe := found;
  end if;
  -- Alçada no caso, conferida a cada pedido (perder a responsabilidade ou o vínculo encerra).
  if recusa is null and (perfil not in ('administrador', 'profissional')
    or not cadastro.gere_caso(ator, paciente)) then
    recusa := 'sem_permissao';
  end if;
  if recusa is null and not existe then
    recusa := 'paciente_indisponivel';
  end if;

  if recusa is null and op = 'listar' then
    select jsonb_build_object('itens', coalesce(jsonb_agg(jsonb_build_object(
        'acesso_id', x.id, 'concedido_em', x.concedido_em, 'revogada_em', x.revogada_em,
        'conta_id', x.operacao_id, 'nome_cifrado', x.nome_cifrado, 'email_cifrado', x.email_cifrado)
        order by x.revogada_em is not null, x.concedido_em desc, x.id), '[]'::jsonb))
      into dados
      from (select a.id, a.concedido_em, a.revogada_em, g.operacao_id, g.nome_cifrado, g.email_cifrado
        from cadastro.acesso_paciente a
        join public.usuario u on u.id = a.usuario_id and u.perfil = 'familia'
        left join lateral (select y.operacao_id, y.nome_cifrado, y.email_cifrado
          from identidade.acesso_gerenciado y
          where y.usuario_id = a.usuario_id and y.funcao = 'familia' and y.estado = 'ativo'
          order by y.operacao_id limit 1) g on true
        where a.paciente_id = paciente
        order by a.revogada_em is not null, a.concedido_em desc, a.id
        limit 100) x;
  elsif recusa is null and op = 'vincular' then
    -- A conta vem do HMAC do e-mail; só conta Família ativa (código confirmado) e única.
    select count(*), min(g.usuario_id::text)::uuid into contas, familiar
      from identidade.acesso_gerenciado g
      join public.usuario u on u.id = g.usuario_id and u.perfil = 'familia' and u.ativo
      where g.email_hmac = entrada->>'email_hmac' and g.funcao = 'familia' and g.estado = 'ativo';
    if contas <> 1 then
      recusa := 'familiar_indisponivel';
    else
      select a.id, a.paciente_id, a.usuario_id, a.revogada_em into existente
        from cadastro.acesso_paciente a where a.id = acesso;
      if found then
        if existente.paciente_id is distinct from paciente or existente.usuario_id is distinct from familiar then
          recusa := 'operacao_divergente';
        elsif existente.revogada_em is not null then
          recusa := 'acesso_revogado';
        else
          dados := jsonb_build_object('acesso_id', acesso, 'repeticao', true);
        end if;
      elsif exists (select 1 from cadastro.acesso_paciente a where a.usuario_id = familiar
          and a.paciente_id = paciente and a.revogada_em is null) then
        recusa := 'acesso_ja_existente';
      -- Teto de contas Família ativas por caso: a lista (100 itens, ativas primeiro) mostra
      -- sempre todas as ativas, então nenhum acesso perde o controle de encerramento na tela.
      elsif (select count(*) from cadastro.acesso_paciente a join public.usuario u on u.id = a.usuario_id
          and u.perfil = 'familia' where a.paciente_id = paciente and a.revogada_em is null) >= 20 then
        recusa := 'limite_vinculos';
      else
        begin
          insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id,
              motivo_concessao_cifrado)
            values (acesso, paciente, familiar, ator, entrada->'motivo_cifrado');
          dados := jsonb_build_object('acesso_id', acesso, 'repeticao', false);
        exception
          -- Id já usado por vínculo que este papel não vê (de profissional): sem oráculo.
          when unique_violation then
            recusa := case when exists (select 1 from cadastro.acesso_paciente a where a.usuario_id = familiar
              and a.paciente_id = paciente and a.revogada_em is null)
              then 'acesso_ja_existente' else 'operacao_divergente' end;
          when check_violation then recusa := 'entrada_invalida';
        end;
      end if;
    end if;
  elsif recusa is null and op = 'revogar' then
    select a.id, a.revogada_em into existente from cadastro.acesso_paciente a
      where a.id = acesso and a.paciente_id = paciente for update;
    if not found then
      recusa := 'vinculo_indisponivel';
    elsif existente.revogada_em is not null then
      dados := jsonb_build_object('acesso_id', acesso, 'repeticao', true);
    else
      begin
        update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = ator,
            motivo_revogacao_cifrado = entrada->'motivo_cifrado', versao = versao + 1
          where id = acesso;
        dados := jsonb_build_object('acesso_id', acesso, 'repeticao', false);
      exception when check_violation then recusa := 'entrada_invalida';
      end;
    end if;
  end if;

  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota, paciente_id)
    values (gen_random_uuid(), ator, acao,
      case when op = 'listar' or acesso is null then 'paciente' else 'acesso_paciente' end,
      case when op = 'listar' or acesso is null then paciente else acesso end,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id, rota,
      case when recusa is distinct from 'sem_permissao' and recusa is distinct from 'entrada_invalida' then paciente end);
  -- Atestado vencido durante a operação desfaz tudo (inclusive a escrita).
  if recusa is null and expira <= clock_timestamp() then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return dados;
end $$;
revoke all on function operacao.vinculo_familia(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

-- PostgREST expõe `api`; a implementação continua no schema privado.
create function api.vinculo_familia(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language sql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
  select operacao.vinculo_familia(p_sessao_id, p_request_id, p_comando)
$$;
revoke all on function api.vinculo_familia(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.vinculo_familia(uuid, uuid, jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.vinculo_familia_migrador'), true);
revoke create on schema api, operacao from ffcmapp_vinculo_familia_owner;
revoke ffcmapp_vinculo_familia_owner from current_user;
commit;
