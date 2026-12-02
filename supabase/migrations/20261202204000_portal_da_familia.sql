-- Rollback operacional: desligar ffcm.portal_familia.ativo. Para remoção completa,
-- revogar EXECUTE, remover as funções e a tabela, apagar a flag e remover o papel e suas
-- policies/grants. Preservar a auditoria já registrada.
begin;
set local lock_timeout = '5s';

create role ffcmapp_portal_familia_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_portal_familia_owner to current_user with inherit false, set true granted by current_user;
grant usage on schema api, auth_privado, auditoria, bloqueios_auth, cadastro, identidade, public
  to ffcmapp_portal_familia_owner;
grant create on schema api to ffcmapp_portal_familia_owner;
grant usage on schema extensions to ffcmapp_atestado_vault_owner;
grant execute on function extensions.hmac(bytea,bytea,text) to ffcmapp_atestado_vault_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(),
  bloqueios_auth.travar(uuid,uuid) to ffcmapp_portal_familia_owner;

do $$
declare
  migrador text := current_user;
  papel text;
  temporario boolean;
  tinha_create boolean;
begin
  foreach papel in array array['ffcmapp_acessos_owner', 'ffcmapp_sessao_familiar_owner', 'ffcmapp_atestado_vault_owner'] loop
    temporario := not pg_has_role(migrador, papel, 'SET');
    if temporario then
      if exists (select 1 from pg_auth_members m where m.roleid = papel::regrole
        and m.member = migrador::regrole and m.grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_%_EXISTENTE_SEM_SET', upper(papel);
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, migrador, migrador);
    end if;
    tinha_create := has_schema_privilege(papel, 'identidade', 'CREATE');
    if papel = 'ffcmapp_atestado_vault_owner' and not tinha_create then
      grant create on schema identidade to ffcmapp_atestado_vault_owner;
    end if;
    perform set_config('role', papel, true);
    if papel = 'ffcmapp_acessos_owner' then
      grant execute on function identidade.contexto_acesso_vigente(boolean),
        identidade.cadastro_gerenciado_proprio(boolean) to ffcmapp_portal_familia_owner;
    elsif papel = 'ffcmapp_sessao_familiar_owner' then
      grant execute on function api.consultar_sessao_familiar_nativa(uuid) to ffcmapp_portal_familia_owner;
    else
      -- Reutiliza a referência de atestado ativa, com domínio próprio. Só a assinatura sai do cofre.
      execute $ddl$
        create function identidade.assinar_cursor_portal_familia(p_dados jsonb)
        returns text language sql security definer set search_path = '' as $corpo$
          select encode(extensions.hmac(
            convert_to('ffcmapp:portal-familia:cursor:v1:' || p_dados::text, 'UTF8'),
            identidade.ler_chave_atestado_vault((
              select r.referencia from identidade.referencias_atestado_vault r
              where r.ativa order by r.referencia limit 1
            )), 'sha256'), 'hex')
        $corpo$
      $ddl$;
      revoke all on function identidade.assinar_cursor_portal_familia(jsonb)
        from public, anon, authenticated, service_role;
      grant execute on function identidade.assinar_cursor_portal_familia(jsonb)
        to ffcmapp_portal_familia_owner;
    end if;
    perform set_config('role', migrador, true);
    if papel = 'ffcmapp_atestado_vault_owner' and not tinha_create then
      revoke create on schema identidade from ffcmapp_atestado_vault_owner;
    end if;
    if temporario then
      execute format('revoke %I from %I granted by %I', papel, migrador, migrador);
    end if;
  end loop;
end $$;

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (
  gen_random_uuid(), 'ffcm.portal_familia.ativo', 'false'::jsonb, 'booleano',
  'Portal da família',
  'Disponibiliza o feed de publicações e a marca individual de último visto no portal. Mantém as permissões e os interruptores das fontes.',
  'administracao'
);

create table cadastro.portal_familia_visto (
  acesso_paciente_id uuid primary key references cadastro.acesso_paciente(id) on delete cascade,
  visto_ate timestamptz not null check (isfinite(visto_ate))
);
alter table cadastro.portal_familia_visto enable row level security;
revoke all on cadastro.portal_familia_visto from public, anon, authenticated, service_role;
grant select, insert, update (visto_ate) on cadastro.portal_familia_visto to ffcmapp_portal_familia_owner;
create policy portal_familia_visto_proprio on cadastro.portal_familia_visto
  to ffcmapp_portal_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.id = acesso_paciente_id))
  with check (exists (select 1 from cadastro.acesso_paciente a where a.id = acesso_paciente_id));

grant select (id, perfil, ativo), update (versao) on public.usuario to ffcmapp_portal_familia_owner;
create policy portal_familia_usuario_proprio on public.usuario for select to ffcmapp_portal_familia_owner
  using (id = (select auth_privado.uid()));
create policy portal_familia_usuario_lock on public.usuario for update to ffcmapp_portal_familia_owner
  using (id = (select auth_privado.uid())) with check (false);
grant select (id, paciente_id, usuario_id, revogada_em), update (versao) on cadastro.acesso_paciente
  to ffcmapp_portal_familia_owner;
create policy portal_familia_vinculo on cadastro.acesso_paciente for select to ffcmapp_portal_familia_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null
    and exists (select 1 from public.usuario u where u.id = usuario_id and u.ativo and u.perfil = 'familia'));
-- FOR SHARE serializa com revogação. A policy proíbe atualizações reais.
create policy portal_familia_vinculo_lock on cadastro.acesso_paciente for update to ffcmapp_portal_familia_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);

grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_portal_familia_owner;
create policy portal_familia_interruptores on identidade.configuracao_sistema for select
  to ffcmapp_portal_familia_owner using (chave in (
    'ffcm.portal_familia.ativo', 'ffcm.orientacoes.ativo', 'ffcm.documentos.ativo', 'ffcm.diario.ativo'
  ));

-- Selecionar a versão vigente exige enxergar seu metadado mesmo quando ela retirou
-- a publicação. O papel é NOLOGIN e não lê as colunas de conteúdo nem os anexos.
grant select (id, paciente_id) on cadastro.orientacao to ffcmapp_portal_familia_owner;
grant select (orientacao_id, versao, visibilidade, criado_em) on cadastro.orientacao_versao
  to ffcmapp_portal_familia_owner;
create policy portal_familia_orientacao on cadastro.orientacao for select to ffcmapp_portal_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = orientacao.paciente_id));
create policy portal_familia_orientacao_versao on cadastro.orientacao_versao for select
  to ffcmapp_portal_familia_owner
  using (exists (select 1 from cadastro.orientacao o where o.id = orientacao_id));

grant select (documento_id, paciente_id, versao, audiencia, estado, criado_em) on cadastro.documento_caso_versao
  to ffcmapp_portal_familia_owner;
create policy portal_familia_documento on cadastro.documento_caso_versao for select
  to ffcmapp_portal_familia_owner using (
    exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = documento_caso_versao.paciente_id)
  );

grant select (id, paciente_id, tipo, autor_usuario_id) on cadastro.diario_registro to ffcmapp_portal_familia_owner;
grant select (diario_registro_id, versao, estado, audiencia, responde_registro_id, criado_em)
  on cadastro.diario_registro_versao to ffcmapp_portal_familia_owner;
create policy portal_familia_diario on cadastro.diario_registro for select to ffcmapp_portal_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = diario_registro.paciente_id));
create policy portal_familia_diario_versao on cadastro.diario_registro_versao for select
  to ffcmapp_portal_familia_owner
  using (exists (select 1 from cadastro.diario_registro r where r.id = diario_registro_id));

grant insert (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_portal_familia_owner;
create policy portal_familia_auditoria on auditoria.evento for insert to ffcmapp_portal_familia_owner
  with check (tipo_objeto = 'paciente'
    and acao in ('api.consultar_portal_familia', 'api.marcar_portal_familia_visto')
    and (
      (ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null)
      or (ator_usuario_id is null and operador_restrito = 'sistema.auth_nativo' and resultado = 'negado'
        and not exists (select 1 from public.usuario u where u.id = (select auth_privado.uid())))
    ));

select set_config('ffcmapp.portal_familia_migrador', current_user, true);
set local role ffcmapp_portal_familia_owner;

create function api.portal_familia(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid,
  p_marcar boolean default false, p_corte timestamptz default null,
  p_cursor_instante timestamptz default null, p_cursor_tipo text default null, p_cursor_id uuid default null,
  p_cursor_mac text default null
)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' as $$
declare
  ator uuid := auth_privado.uid();
  perfil text;
  sessao jsonb;
  vinculo uuid;
  erro text;
  corte timestamptz := coalesce(p_corte, clock_timestamp());
  visto timestamptz;
  gravou boolean := false;
  ator_auditado uuid;
  resposta jsonb;
  fontes text[];
  acao text := case when p_marcar then 'api.marcar_portal_familia_visto' else 'api.consultar_portal_familia' end;
begin
  if p_request_id is null or p_paciente_id is null or p_marcar is null
    or (p_corte is not null and (not isfinite(p_corte) or p_corte > clock_timestamp()))
    or (p_cursor_instante is null and (p_cursor_id is not null or p_cursor_tipo is not null or p_cursor_mac is not null))
    or (p_cursor_instante is not null and (
      p_marcar or p_corte is null or not isfinite(p_cursor_instante) or p_cursor_instante > p_corte
      or p_cursor_id is null or p_cursor_tipo is null or p_cursor_tipo not in ('orientacao', 'diario', 'documento')
      or p_cursor_mac is null or p_cursor_mac !~ '^[0-9a-f]{64}$'
    ))
    or (p_marcar and p_corte is null) or (not p_marcar and p_corte is not null and p_cursor_instante is null) then
    return jsonb_build_object('erro', jsonb_build_object('codigo', 'entrada_invalida'));
  end if;

  select array_agg(chave) into fontes from identidade.configuracao_sistema where valor = 'true'::jsonb;
  if not coalesce('ffcm.portal_familia.ativo' = any(fontes), false) then
    return jsonb_build_object('erro', jsonb_build_object('codigo', 'nao_encontrado'));
  end if;

  <<autorizar>>
  begin
    if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
      or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true
      or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
        and (s.not_after is null or s.not_after > clock_timestamp())) then
      erro := 'nao_autenticado'; exit autorizar;
    end if;
    select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo for share;
    if perfil is distinct from 'familia' then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    select a.id into vinculo from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
      and a.usuario_id = ator and a.revogada_em is null for share;
    if vinculo is null then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    if identidade.cadastro_gerenciado_proprio(false) then
      sessao := identidade.contexto_acesso_vigente(false);
      if sessao->>'perfil' is distinct from 'familia' then erro := 'nao_autenticado'; end if;
    else
      sessao := api.consultar_sessao_familiar_nativa(gen_random_uuid());
      if sessao#>>'{usuario,perfil}' is distinct from 'familia' then erro := 'nao_autenticado'; end if;
    end if;
  end autorizar;

  if erro is null and p_cursor_instante is not null
    and p_cursor_mac is distinct from identidade.assinar_cursor_portal_familia(
      jsonb_build_array(vinculo, corte, p_cursor_instante, p_cursor_tipo, p_cursor_id)
    ) then
    erro := 'entrada_invalida';
  end if;

  if erro is null and p_marcar then
    insert into cadastro.portal_familia_visto as marca (acesso_paciente_id, visto_ate)
      values (vinculo, corte)
      on conflict (acesso_paciente_id) do update set visto_ate = excluded.visto_ate
        where marca.visto_ate < excluded.visto_ate
      returning visto_ate into visto;
    gravou := found;
    if not gravou then
      select m.visto_ate into strict visto from cadastro.portal_familia_visto m where m.acesso_paciente_id = vinculo;
    end if;
    resposta := jsonb_build_object('paciente_id', p_paciente_id, 'visto_ate', visto);
  elsif erro is null then
    select m.visto_ate into visto from cadastro.portal_familia_visto m where m.acesso_paciente_id = vinculo;
    with publicacoes as (
      select 'orientacao'::text as tipo, o.id, v.criado_em as publicado_em
      from cadastro.orientacao o
      cross join lateral (
        select x.visibilidade, x.criado_em from cadastro.orientacao_versao x
        where x.orientacao_id = o.id order by x.versao desc limit 1
      ) v
      where 'ffcm.orientacoes.ativo' = any(fontes) and o.paciente_id = p_paciente_id and v.visibilidade = 'publica'
      union all
      select 'documento', v.documento_id, v.criado_em from (
        select distinct on (x.documento_id) x.documento_id, x.audiencia, x.estado, x.criado_em
        from cadastro.documento_caso_versao x
        where 'ffcm.documentos.ativo' = any(fontes) and x.paciente_id = p_paciente_id
        order by x.documento_id, x.versao desc
      ) v
      where v.audiencia = 'equipe_e_familia' and v.estado = 'disponivel'
      union all
      select 'diario', r.id, v.criado_em
      from cadastro.diario_registro r
      cross join lateral (
        select x.estado, x.audiencia, x.responde_registro_id, x.criado_em
        from cadastro.diario_registro_versao x where x.diario_registro_id = r.id order by x.versao desc limit 1
      ) v
      where 'ffcm.diario.ativo' = any(fontes) and r.paciente_id = p_paciente_id and r.tipo = 'evolucao_profissional'
        and v.estado in ('publicado', 'retificado') and v.audiencia = 'equipe_e_familia'
        and (v.responde_registro_id is null or exists (
          select 1 from cadastro.diario_registro original
          where original.id = v.responde_registro_id and original.paciente_id = p_paciente_id
            and original.autor_usuario_id = ator
        ))
    ), pagina as (
      select *, row_number() over (order by publicado_em desc, tipo desc, id desc) as posicao
      from publicacoes
      where publicado_em <= corte and (
        p_cursor_instante is null or (publicado_em, tipo, id) < (p_cursor_instante, p_cursor_tipo, p_cursor_id)
      )
      order by publicado_em desc, tipo desc, id desc limit 21
    )
    select jsonb_build_object(
      'paciente_id', p_paciente_id,
      'itens', coalesce(jsonb_agg(jsonb_build_object(
        'tipo', tipo, 'id', id, 'publicado_em', publicado_em, 'novo', visto is null or publicado_em > visto
      ) order by posicao) filter (where posicao <= 20), '[]'::jsonb),
      'proximo_cursor', (select jsonb_build_object(
        'corte', corte, 'instante', publicado_em, 'tipo', tipo, 'id', id,
        'mac', identidade.assinar_cursor_portal_familia(jsonb_build_array(vinculo, corte, publicado_em, tipo, id)))
        from pagina where posicao = 20 and exists (select 1 from pagina where posicao = 21)),
      'corte', corte,
      'equipe', '[]'::jsonb
    ) into resposta from pagina;
  end if;

  if erro is null and not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
    and (s.not_after is null or s.not_after > clock_timestamp())) then
    if p_marcar then raise insufficient_privilege; end if;
    erro := 'nao_autenticado';
  end if;

  -- FR-039: auditoria e marca são atômicas. Repetições sem mudança não geram nova gravação.
  if not p_marcar or gravou or erro is not null then
    select u.id into ator_auditado from public.usuario u where u.id = ator;
    insert into auditoria.evento (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
        acao, 'paciente', case when erro is null then p_paciente_id end,
        case when erro is null then 'permitido' else 'negado' end, p_request_id);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  if erro is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', erro)); end if;
  return resposta;
end $$;

revoke all on function api.portal_familia(uuid,uuid,uuid,boolean,timestamptz,timestamptz,text,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function api.portal_familia(uuid,uuid,uuid,boolean,timestamptz,timestamptz,text,uuid,text) to authenticated;
select set_config('role', current_setting('ffcmapp.portal_familia_migrador'), true);
revoke create on schema api from ffcmapp_portal_familia_owner;
revoke ffcmapp_portal_familia_owner from current_user granted by current_user;
commit;
