-- FR-112: somente candidatos autorizados seguem cifrados para a Edge.
begin;
set local lock_timeout = '5s';

create role ffcmapp_busca_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_busca_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_busca_owner;
grant usage on schema cadastro, identidade, auth_privado, public, auditoria, operacao to ffcmapp_busca_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt() to ffcmapp_busca_owner;

select set_config('ffcmapp.j14_migrador', current_user, true);
do $$
declare dono text; concedidos text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner',
    'ffcmapp_sessao_familiar_owner', 'ffcmapp_acessos_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      if exists (select 1 from pg_auth_members m where m.roleid = dono::regrole
        and m.member = current_user::regrole and m.grantor = current_user::regrole) then
        raise exception 'MEMBERSHIP_J14_PREEXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I',
        dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.j14_owners', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_busca_owner;
select set_config('role', current_setting('ffcmapp.j14_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text, text, jsonb, jsonb, text)
  to ffcmapp_busca_owner;
select set_config('role', current_setting('ffcmapp.j14_migrador'), true);

set local role ffcmapp_sessao_familiar_owner;
grant execute on function api.consultar_sessao_familiar_nativa(uuid) to ffcmapp_busca_owner;
select set_config('role', current_setting('ffcmapp.j14_migrador'), true);

set local role ffcmapp_acessos_owner;
grant execute on function identidade.contexto_acesso_vigente(boolean) to ffcmapp_busca_owner;
select set_config('role', current_setting('ffcmapp.j14_migrador'), true);

grant select (id, perfil, ativo) on public.usuario to ffcmapp_busca_owner;
grant select (id, codigo_caso, nome_cifrado, nome_preferencia_cifrado, versao)
  on cadastro.paciente to ffcmapp_busca_owner;
grant select (id, usuario_id, paciente_id, revogada_em), update (versao)
  on cadastro.acesso_paciente to ffcmapp_busca_owner;
grant select (id, paciente_id, documento_id, versao, conteudo_cifrado, estado, audiencia)
  on cadastro.documento_caso_versao to ffcmapp_busca_owner;
grant select (id, paciente_id) on cadastro.documento_caso to ffcmapp_busca_owner;
grant select (id, paciente_id, versao, conteudo_cifrado)
  on cadastro.rede_cuidado_versao to ffcmapp_busca_owner;
grant select (operacao_id, usuario_id, estado, funcao, nome_cifrado)
  on identidade.acesso_gerenciado to ffcmapp_busca_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_busca_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
  on auditoria.evento to ffcmapp_busca_owner;

create policy busca_usuario on public.usuario for select to ffcmapp_busca_owner
  using (ativo and id = (select auth_privado.uid()));
create policy busca_vinculo on cadastro.acesso_paciente for select to ffcmapp_busca_owner
  using (revogada_em is null and (
    usuario_id = (select auth_privado.uid())
    or (select u.perfil from public.usuario u) = 'administrador'
  ));
-- FOR SHARE precisa do privilégio UPDATE. A policy bloqueia a escrita.
create policy busca_vinculo_lock on cadastro.acesso_paciente for update to ffcmapp_busca_owner
  using (revogada_em is null and usuario_id = (select auth_privado.uid())) with check (false);
create policy busca_paciente on cadastro.paciente for select to ffcmapp_busca_owner
  using ((select u.perfil from public.usuario u) = 'administrador'
    or ((select u.perfil from public.usuario u) in ('profissional','familia')
      and exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = paciente.id and a.usuario_id = (select auth_privado.uid()))));
create policy busca_documento on cadastro.documento_caso for select to ffcmapp_busca_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
-- Todas as versões do documento autorizado entram na escolha da vigente. Filtrar a
-- audiência antes disso ressuscitaria a versão pública depois de uma revogação.
create policy busca_documento_versao on cadastro.documento_caso_versao for select to ffcmapp_busca_owner
  using (exists (select 1 from cadastro.documento_caso d
    where d.id = documento_id and d.paciente_id = documento_caso_versao.paciente_id));
create policy busca_rede on cadastro.rede_cuidado_versao for select to ffcmapp_busca_owner
  using ((select u.perfil from public.usuario u) in ('administrador','profissional')
    and exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy busca_equipe on identidade.acesso_gerenciado for select to ffcmapp_busca_owner
  using ((select u.perfil from public.usuario u) = 'administrador'
    and estado = 'ativo' and funcao in ('case_manager','profissional'));
create policy busca_flag on identidade.configuracao_sistema for select to ffcmapp_busca_owner
  using (chave in ('ffcm.rede_cuidado.ativa', 'ffcm.documentos.ativo'));
create policy busca_auditoria on auditoria.evento for insert to ffcmapp_busca_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and acao = 'api.busca_global'
    and tipo_objeto = 'busca' and resultado = 'permitido' and objeto_id is null);

set local role ffcmapp_busca_owner;

create function api.busca_global(p_sessao_id uuid, p_request_id uuid, p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  tipo text := entrada->>'tipo';
  sessao jsonb;
  perfil text;
  clinico boolean;
  emitido timestamptz;
  expira timestamptz;
  limite constant integer := 100;
  casos jsonb := '[]';
  documentos jsonb := '[]';
  rede jsonb := '[]';
  equipe jsonb := '[]';
  compromissos jsonb := null;
  fonte_compromissos text;
  extensao regprocedure;
  tem_extensao boolean;
begin
  if ator is null or p_sessao_id is null or p_request_id is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada','entrada_canonica','dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(entrada) is distinct from 'object' or pg_column_size(p_transporte) > 8192
    or entrada - array['tipo','request_id','atestado'] <> '{}'::jsonb
    or (tipo is not null and tipo not in ('caso','pessoa','documento','compromisso')) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  begin
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
  exception when invalid_datetime_format or datetime_field_overflow then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end;
  if atestado->>'operacao' is distinct from 'api.busca_global'
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or entrada->>'request_id' is distinct from p_request_id::text
    or emitido is null or expira is null or emitido > clock_timestamp()
    or expira <= clock_timestamp() or expira <= emitido or expira - emitido > interval '30 seconds'
    or identidade.verificar_assinatura_atestado(
      p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos',
      entrada - 'atestado', atestado - 'mac', atestado->>'mac') is distinct from true then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  if sessao is null then
    sessao := api.consultar_sessao_familiar_nativa(p_request_id);
  end if;
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if perfil is null or perfil not in ('administrador','profissional','familia') then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;

  -- Vincula a autorização de todos os grupos ao mesmo conjunto vigente. Uma
  -- revogação iniciada antes da trava remove o caso e uma posterior espera a RPC.
  if perfil in ('profissional','familia') then
    perform 1 from cadastro.acesso_paciente a
      where a.usuario_id = ator and a.revogada_em is null
      order by a.paciente_id for share;
  end if;
  -- A conta técnica ainda pode ler a Carteira básica. A sessão clínica é exigida
  -- pelos domínios da Rede, dos Documentos da equipe e da Agenda.
  clinico := perfil <> 'familia'
    and (identidade.contexto_acesso_vigente(false)->>'perfil' = perfil) is true;
  fonte_compromissos := case when perfil = 'familia' then 'compromissos_busca_familia'
    else 'compromissos_busca' end;
  extensao := to_regprocedure(format('operacao.%I(integer)', fonte_compromissos));
  tem_extensao := extensao is not null
    and has_function_privilege(current_user, extensao, 'EXECUTE')
    and not has_function_privilege('anon', extensao, 'EXECUTE')
    and not has_function_privilege('authenticated', extensao, 'EXECUTE')
    and not has_function_privilege('service_role', extensao, 'EXECUTE');
  if tipo is null or tipo = 'caso' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'paciente_id', p.id, 'nome', p.nome_cifrado, 'nome_preferencia', p.nome_preferencia_cifrado,
      'versao', p.versao,
      'codigo', case when clinico
        then 'CASO-' || lpad(p.codigo_caso::text, greatest(4, length(p.codigo_caso::text)), '0') end
    ) order by p.id), '[]') into casos
    from (select p.id, p.nome_cifrado, p.nome_preferencia_cifrado, p.versao, p.codigo_caso from cadastro.paciente p order by p.id limit limite + 1) p;
  end if;
  if (tipo is null or tipo = 'documento') and (clinico or perfil = 'familia') and exists (
    select 1 from identidade.configuracao_sistema where chave = 'ffcm.documentos.ativo' and valor = 'true'
  ) then
    select coalesce(jsonb_agg(jsonb_build_object('id', documento_id,
      'paciente_id', paciente_id, 'registro_id', id, 'versao', versao,
      'conteudo', conteudo_cifrado) order by documento_id), '[]') into documentos
    from (
      select v.id, v.paciente_id, v.documento_id, v.versao, v.conteudo_cifrado
      from cadastro.paciente p
      join cadastro.documento_caso d on d.paciente_id = p.id
      cross join lateral (
        select v.id, v.paciente_id, v.documento_id, v.versao, v.conteudo_cifrado, v.estado, v.audiencia
        from cadastro.documento_caso_versao v where v.documento_id = d.id
        order by v.versao desc limit 1
      ) v
      where v.estado = 'disponivel' and (perfil <> 'familia' or v.audiencia = 'equipe_e_familia')
      order by d.id limit limite + 1
    ) encontrados;
  end if;
  if (tipo is null or tipo = 'pessoa') and clinico then
    if exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.rede_cuidado.ativa' and valor = 'true') then
      select coalesce(jsonb_agg(jsonb_build_object('id', id,
        'paciente_id', paciente_id, 'registro_id', id, 'versao', versao,
        'conteudo', conteudo_cifrado) order by paciente_id), '[]') into rede
      from (
        select v.id, v.paciente_id, v.versao, v.conteudo_cifrado
        from cadastro.paciente p
        cross join lateral (
          select v.id, v.paciente_id, v.versao, v.conteudo_cifrado
          from cadastro.rede_cuidado_versao v where v.paciente_id = p.id
          order by v.versao desc limit 1
        ) v
        order by p.id limit limite + 1
      ) encontrados;
    end if;
    if perfil = 'administrador' then
      select coalesce(jsonb_agg(jsonb_build_object('id', acesso_id, 'operacao_id', operacao_id,
        'paciente_id', paciente_id, 'conteudo', nome_cifrado) order by operacao_id), '[]') into equipe
      from (
        select distinct on (g.operacao_id) g.operacao_id, a.id as acesso_id, a.paciente_id, g.nome_cifrado
        from identidade.acesso_gerenciado g join cadastro.acesso_paciente a on a.usuario_id = g.usuario_id
        join cadastro.paciente p on p.id = a.paciente_id
        order by g.operacao_id, a.paciente_id limit limite + 1
      ) encontrados;
    end if;
  end if;
  if (tipo is null or tipo = 'compromisso') and tem_extensao and (clinico or perfil = 'familia') then
    -- A J5 aplica o seu gate antes do limite. A interseção também preserva o recorte de casos.
    execute format($projecao$
      select coalesce(jsonb_agg(candidatos.item order by candidatos.ordem), '[]'::jsonb)
      from (
        select jsonb_build_object('id', c.compromisso_id, 'tipo', c.tipo, 'inicio', c.inicio,
          'caso', jsonb_build_object('paciente_id', p.id, 'nome', p.nome_cifrado,
            'nome_preferencia', p.nome_preferencia_cifrado, 'versao', p.versao)) item, c.ordem
        from operacao.%I($1) with ordinality
          c(compromisso_id, paciente_id, inicio, fim, tipo, situacao, completo, ordem)
        join cadastro.paciente p on p.id = c.paciente_id
        order by c.ordem limit $1
      ) candidatos
    $projecao$, fonte_compromissos)
      into compromissos using limite + 1;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, resultado, request_id)
    values (gen_random_uuid(), ator, 'api.busca_global', 'busca', 'permitido', p_request_id);
  return jsonb_build_object('perfil', perfil, 'casos', casos, 'documentos', documentos,
    'rede', rede, 'equipe', equipe, 'compromissos', compromissos, 'tem_extensao', tem_extensao and (clinico or perfil = 'familia'));
end;
$$;

revoke all on function api.busca_global(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.busca_global(uuid, uuid, jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.j14_migrador'), true);
-- Instalação nos dois sentidos. A J5 faz a concessão simétrica quando chega depois.
do $$
declare
  funcao regprocedure := to_regprocedure('operacao.compromissos_busca(integer)');
  dono constant text := 'ffcmapp_compromissos_caso_owner';
  migrador text := current_user;
  acesso_temporario boolean;
  agenda_instalada boolean := to_regprocedure('api.compromissos_familia(uuid,uuid,uuid,jsonb)') is not null;
begin
  if funcao is null then return; end if;
  if not exists(select 1 from pg_proc f where f.oid = funcao and f.proowner = to_regrole(dono) and f.prosecdef) then
    raise exception 'OWNER_INESPERADO_COMPROMISSOS_BUSCA';
  end if;
  acesso_temporario := not pg_has_role(current_user, dono, 'SET');
  if acesso_temporario then
    if exists (select 1 from pg_auth_members m where m.roleid = dono::regrole
      and m.member = current_user::regrole and m.grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_J5_PREEXISTENTE_SEM_SET';
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
  end if;
  if agenda_instalada then
    grant create on schema operacao to ffcmapp_compromissos_caso_owner;
  end if;
  perform set_config('role', dono, true);
  grant execute on function operacao.compromissos_busca(integer) to ffcmapp_busca_owner;
  if agenda_instalada then
    -- A busca da família se restringe aos mesmos 60 cartões por caso que a Agenda monta.
    -- A versão vigente, o vínculo, a audiência e a janela são aplicados antes dos limites.
    create function operacao.compromissos_busca_familia(p_limite integer)
    returns table (compromisso_id uuid, paciente_id uuid, inicio timestamptz, fim timestamptz,
      tipo text, situacao text, completo boolean)
    language sql stable security definer set search_path = '' set row_security = on as $familia$
      with casos as (
        select ac.paciente_id from cadastro.acesso_paciente ac
        join public.usuario u on u.id = ac.usuario_id
        where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'familia'
          and ac.revogada_em is null and operacao.compromisso_ativo(true)
      ), agenda as (
        select v.compromisso_id, v.paciente_id, v.inicio, v.fim, v.tipo, v.situacao,
          row_number() over (partition by v.paciente_id order by v.inicio, v.compromisso_id) posicao
        from operacao.compromissos_vigentes(array(select c.paciente_id from casos c)) v
        where p_limite between 1 and 101
          and v.audiencia = 'equipe_e_familia' and v.fim > statement_timestamp()
      )
      select a.compromisso_id, a.paciente_id, a.inicio, a.fim, a.tipo, a.situacao, false
      from agenda a where a.posicao <= 60
      order by a.inicio, a.compromisso_id
      limit greatest(least(coalesce(p_limite, 0), 101), 0)
    $familia$;
    revoke all on function operacao.compromissos_busca_familia(integer)
      from public, anon, authenticated, service_role;
    grant execute on function operacao.compromissos_busca_familia(integer) to ffcmapp_busca_owner;
  end if;
  perform set_config('role', migrador, true);
  if agenda_instalada then
    revoke create on schema operacao from ffcmapp_compromissos_caso_owner;
  end if;
  if acesso_temporario then
    execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
  end if;
end $$;
revoke create on schema api from ffcmapp_busca_owner;
do $$ declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.j14_owners')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
  execute format('revoke ffcmapp_busca_owner from %I', current_user);
end $$;
commit;
