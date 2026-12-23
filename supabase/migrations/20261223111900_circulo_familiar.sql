-- Jornada #59. Contribuições privadas e imutáveis, sem alterar a Rede publicada.
begin;
set local lock_timeout = '5s';
set local createrole_self_grant = '';
create table cadastro.circulo_familiar (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente(id),
  autor_id uuid not null references public.usuario(id),
  vinculo_id uuid not null references cadastro.acesso_paciente(id),
  conteudo jsonb not null check (operacao.envelope_cifrado_valido(conteudo) is true),
  criado_em timestamptz not null default clock_timestamp()
);
create index circulo_familiar_caso_autor on cadastro.circulo_familiar(paciente_id, autor_id, criado_em desc, id desc);
create index circulo_familiar_caso on cadastro.circulo_familiar(paciente_id, criado_em desc, id desc);
alter table cadastro.circulo_familiar enable row level security;
alter table cadastro.circulo_familiar force row level security;
revoke all on cadastro.circulo_familiar from public, anon, authenticated, service_role;

create role ffcmapp_circulo_familiar_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_circulo_familiar_owner to current_user with inherit false, set true granted by current_user;
grant usage, create on schema api to ffcmapp_circulo_familiar_owner;
grant usage on schema public, cadastro, auditoria, identidade, auth_privado, bloqueios_auth, operacao
  to ffcmapp_circulo_familiar_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid),
  operacao.envelope_cifrado_valido(jsonb) to ffcmapp_circulo_familiar_owner;

-- Os papéis de origem concedem EXECUTE e conservam as filiações preexistentes (padrão A1/A2 da 2A).
do $$
declare alvo record; migrador text := current_user; tinha_set boolean; tinha_create boolean;
begin
  for alvo in select * from (values
      ('ffcmapp_cadastro_familia_owner', 'cadastro.travar_caso_circulo(uuid)'),
      ('ffcmapp_acessos_owner', 'identidade.contexto_acesso_vigente(boolean)'),
      ('ffcmapp_auth_nativo_owner', 'api.consultar_sessao_nativa(uuid)'),
      ('ffcmapp_sessao_familiar_owner', 'api.consultar_sessao_familiar_nativa(uuid)'),
      ('ffcmapp_atestado_verificador_owner', 'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)')
    ) as alvos(dono, assinatura) loop
    tinha_set := pg_has_role(migrador, alvo.dono, 'SET');
    if not tinha_set then
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', alvo.dono, migrador, migrador);
    end if;
    -- Reutiliza o papel não-login que já pode travar o paciente sob RLS. O círculo
    -- não ganha SELECT/UPDATE em paciente e o auxiliar não entrega dados do cadastro.
    if alvo.dono = 'ffcmapp_cadastro_familia_owner' then
      tinha_create := has_schema_privilege(alvo.dono, 'cadastro', 'CREATE');
      if not tinha_create then grant create on schema cadastro to ffcmapp_cadastro_familia_owner; end if;
    end if;
    perform set_config('role', alvo.dono, true);
    if alvo.dono = 'ffcmapp_cadastro_familia_owner' then
      execute $ddl$
        create function cadastro.travar_caso_circulo(p_caso uuid) returns boolean
        language sql security definer set search_path = '' set row_security = on as $trava$
          select exists (
            select 1 from cadastro.paciente p where p.id = p_caso
              and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = p.id
                and a.usuario_id = auth_privado.uid() and a.revogada_em is null)
              for key share of p
          )
        $trava$
      $ddl$;
      revoke all on function cadastro.travar_caso_circulo(uuid) from public, anon, authenticated, service_role;
    end if;
    execute format('grant execute on function %s to ffcmapp_circulo_familiar_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if alvo.dono = 'ffcmapp_cadastro_familia_owner' and not tinha_create then
      revoke create on schema cadastro from ffcmapp_cadastro_familia_owner;
    end if;
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'FILIACAO_TEMPORARIA_CADASTRO_FAMILIA';
      end if;
    end if;
  end loop;
end $$;

grant select, insert on cadastro.circulo_familiar to ffcmapp_circulo_familiar_owner;
grant select (id, ativo, perfil) on public.usuario to ffcmapp_circulo_familiar_owner;
create policy circulo_ator on public.usuario for select to ffcmapp_circulo_familiar_owner
  using (id = (select auth_privado.uid()) and ativo);
grant select (id, paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_circulo_familiar_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_circulo_familiar_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
  on auditoria.evento to ffcmapp_circulo_familiar_owner;

-- O papel só enxerga os vínculos vigentes do próprio ator; a trava não escreve.
create policy circulo_familiar_vinculo on cadastro.acesso_paciente for select
  to ffcmapp_circulo_familiar_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy circulo_familiar_vinculo_trava on cadastro.acesso_paciente for update
  to ffcmapp_circulo_familiar_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);

create policy circulo_config on identidade.configuracao_sistema for select to ffcmapp_circulo_familiar_owner
  using (chave in ('ffcm.portal_familia.ativo', 'ffcm.rede_cuidado.ativa'));
create policy circulo_auditar on auditoria.evento for insert to ffcmapp_circulo_familiar_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'circulo_familiar'
    and acao in ('circulo_familiar.consultar','circulo_familiar.registrar','circulo_familiar.equipe'));
create policy circulo_ler on cadastro.circulo_familiar for select to ffcmapp_circulo_familiar_owner
  using (exists (select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo
    and (u.perfil = 'administrador' or (
      (u.perfil = 'profissional' or (u.perfil = 'familia' and autor_id = u.id))
      and exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = circulo_familiar.paciente_id and a.usuario_id = u.id and a.revogada_em is null)))));
create policy circulo_inserir on cadastro.circulo_familiar for insert to ffcmapp_circulo_familiar_owner
  with check (autor_id = (select auth_privado.uid())
    and exists (select 1 from public.usuario u where u.id = autor_id and u.ativo and u.perfil = 'familia')
    and exists (select 1 from cadastro.acesso_paciente a
      where a.id = circulo_familiar.vinculo_id and a.paciente_id = circulo_familiar.paciente_id
        and a.usuario_id = autor_id and a.revogada_em is null));

set local role ffcmapp_circulo_familiar_owner;
create function api.circulo_familiar(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  acao text := entrada->>'acao';
  ator uuid := auth_privado.uid();
  sessao_id text := auth_privado.jwt()->>'session_id';
  familia boolean := acao <> 'equipe';
  gravar boolean := acao = 'registrar';
  sessao jsonb;
  perfil text;
  req uuid;
  paciente uuid;
  vinculo uuid;
  vinculo_inicial uuid;
  depois uuid;
  instante_cursor timestamptz;
  emitido timestamptz;
  expira timestamptz;
  resposta jsonb;
  codigo text;
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('consultar', 'registrar', 'equipe')
    or jsonb_typeof(entrada) is distinct from 'object'
    or pg_column_size(p_transporte) > 60000 then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  emitido := (atestado->>'emitido_em')::timestamptz;
  expira := (atestado->>'expira_em')::timestamptz;
  req := (entrada->>'request_id')::uuid;
  if not coalesce(atestado->>'operacao' = 'circulo_familiar.' || acao
    and atestado->>'usuario_id' = ator::text and atestado->>'session_id' = sessao_id
    and atestado->>'request_id' = req::text
    and emitido <= clock_timestamp() and expira > clock_timestamp()
    and expira - emitido between interval '0 seconds' and interval '30 seconds'
    and identidade.verificar_assinatura_atestado(
      p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos',
      entrada - 'atestado', atestado - 'mac', atestado->>'mac'
    ), false) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;

  paciente := (entrada->>'paciente_id')::uuid;
  depois := (entrada->>'cursor')::uuid;
  if paciente is null or req is null
    or (entrada ? 'cursor' and (gravar or depois is null))
    or entrada - array['request_id','paciente_id','atestado','acao']
      - (case when gravar then array['id','conteudo'] else array['cursor'] end) <> '{}'::jsonb
    or (gravar and ((entrada->>'id')::uuid is null
      or operacao.envelope_cifrado_valido(entrada->'conteudo') is distinct from true)) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if bloqueios_auth.travar(ator, sessao_id::uuid) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  <<autorizar>>
  begin
    if not exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.rede_cuidado.ativa' and valor = 'true'::jsonb)
      or (familia and not exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.portal_familia.ativo' and valor = 'true'::jsonb)) then
      codigo := 'nao_encontrado';
      exit autorizar;
    end if;
    -- A sessão dedicada trava o primeiro acesso vigente, que pode ser o deste caso.
    -- Antes dela, antecipar o KEY SHARE da FK, compatível com outra inclusão, mas
    -- conflitante com o FOR UPDATE da revogação. A sondagem inicial não retém vínculo.
    if gravar then
      select a.id into vinculo_inicial from cadastro.acesso_paciente a
        join public.usuario u on u.id = a.usuario_id
        where a.usuario_id = ator and u.ativo and u.perfil = 'familia'
          and a.paciente_id = paciente and a.revogada_em is null;
      if not found or not cadastro.travar_caso_circulo(paciente) then
        codigo := 'sem_permissao';
        exit autorizar;
      end if;
    end if;
    -- Família: sessão dedicada ou conta gerenciada com perfil família, como nas outras rotas do
    -- Portal. Equipe: sessão nativa. O perfil e o vínculo são conferidos abaixo.
    sessao := case when familia
      then coalesce(api.consultar_sessao_familiar_nativa(req), api.consultar_sessao_nativa(req))
      else api.consultar_sessao_nativa(req) end;
    if sessao->>'session_id' is distinct from sessao_id
      or sessao#>>'{usuario,id}' is distinct from ator::text
      or sessao#>>'{usuario,ativo}' is distinct from 'true' then
      codigo := 'nao_autenticado';
      exit autorizar;
    end if;
    perfil := sessao#>>'{usuario,perfil}';
    if (familia and perfil is distinct from 'familia')
      or (not familia and coalesce(perfil, '') not in ('profissional', 'administrador')) then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;

    -- A mesma concessão e método de sessão exigidos pela policy rede_owner_paciente.
    if not familia and (identidade.contexto_acesso_vigente(false)->>'perfil') is distinct from perfil then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    if familia or perfil = 'profissional' then
      -- A sessão reteve a conta ativa. Revalidar também o vínculo exato após
      -- eventual espera, inclusive se houve revogação seguida de nova concessão.
      select a.id into vinculo from cadastro.acesso_paciente a
        join public.usuario u on u.id = a.usuario_id
        where a.usuario_id = ator and u.ativo and u.perfil = (sessao#>>'{usuario,perfil}')
          and a.paciente_id = paciente and a.revogada_em is null
          and (not gravar or a.id = vinculo_inicial) for share of a;
      if not found then codigo := 'sem_permissao'; exit autorizar; end if;
    end if;
    if expira <= clock_timestamp() then codigo := 'sem_permissao'; exit autorizar; end if;
    if gravar then
      insert into cadastro.circulo_familiar(id,paciente_id,autor_id,vinculo_id,conteudo)
        values ((entrada->>'id')::uuid,paciente,ator,vinculo,entrada->'conteudo');
    end if;
    if depois is not null then
      select r.criado_em into instante_cursor from cadastro.circulo_familiar r
        where r.id = depois and r.paciente_id = paciente and (not familia or r.autor_id = ator);
      if not found then codigo := 'entrada_invalida'; exit autorizar; end if;
    end if;
    -- A linha extra indica continuação. Nunca enviar seu envelope à Edge.
    with pagina as (
      select r.id,r.paciente_id,r.autor_id,r.conteudo,r.criado_em,
        row_number() over (order by r.criado_em desc, r.id desc) as pos
      from cadastro.circulo_familiar r
      where r.paciente_id = paciente and (not familia or r.autor_id = ator)
        and (depois is null or (r.criado_em,r.id) < (instante_cursor,depois))
      order by r.criado_em desc, r.id desc limit 26
    )
    select jsonb_build_object('ator',ator,'perfil',perfil,'paciente_id',paciente,'vinculo_id',vinculo,
      'tem_mais',count(*) > 25,
      'itens',coalesce(jsonb_agg(jsonb_build_object('id',r.id,'paciente_id',r.paciente_id,
        'autor_id',r.autor_id,'conteudo',r.conteudo) order by r.pos) filter (where r.pos <= 25),'[]'::jsonb))
      into resposta from pagina r;
  end autorizar;

  if sessao#>>'{usuario,id}' = ator::text or (codigo = 'sem_permissao' and exists (select 1 from public.usuario u where u.id = ator)) then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'circulo_familiar.' || acao, 'circulo_familiar',
        case when codigo is null then paciente end,
        case when codigo is null then paciente end,
        case when codigo is null then 'permitido' else 'negado' end, req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return case when codigo is null then resposta else jsonb_build_object('erro', jsonb_build_object('codigo', codigo)) end;
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
    or numeric_value_out_of_range then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  when unique_violation then
    return '{"erro":{"codigo":"conflito_versao"}}';
end $$;

revoke all on function api.circulo_familiar(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.circulo_familiar(jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_circulo_familiar_owner;
revoke ffcmapp_circulo_familiar_owner from current_user granted by current_user;
commit;
