begin;

select set_config('ffcmapp.ficha_r5_migrador', current_user, true);
do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_portal_familia_owner', 'ffcmapp_diario_owner'] loop
    if not pg_has_role(current_user, papel, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
      concedidos := array_append(concedidos, papel);
    end if;
  end loop;
  perform set_config('ffcmapp.ficha_r5_owners', concedidos::text, true);
end $$;

-- A prévia lê as versões do Diário sob as políticas do Diário, sem acesso novo às marcas.
select set_config('ffcmapp.ficha_r5_diario_create',
  has_schema_privilege('ffcmapp_diario_owner', 'cadastro', 'CREATE')::text, true);
grant create on schema cadastro to ffcmapp_diario_owner;
grant select (usuario_id, operacao_id, nome_cifrado) on identidade.acesso_gerenciado to ffcmapp_diario_owner;
create policy ficha_r5_autor_relato on identidade.acesso_gerenciado for select to ffcmapp_diario_owner
  using (exists (
    select 1 from cadastro.diario_registro r
      where r.tipo = 'relato_familiar' and r.autor_usuario_id = acesso_gerenciado.usuario_id
      and exists (
        select 1 from public.usuario u where u.ativo and (
          u.perfil = 'administrador' or (u.perfil = 'profissional' and exists (
            select 1 from cadastro.acesso_paciente a
              where a.paciente_id = r.paciente_id and a.revogada_em is null
          ))
        )
      )
  ));

set local role ffcmapp_diario_owner;
create function cadastro.previa_relato_equipe(p_paciente_id uuid)
returns jsonb language sql stable security definer set search_path = '' set row_security = on
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'diario_registro_id', r.id, 'registro_id', r.registro_id, 'versao', r.versao,
    'instante', r.criado_em, 'autor_id', r.autor_usuario_id, 'conteudo', r.conteudo_cifrado,
    'autor', case when g.operacao_id is not null then
      jsonb_build_object('operacao_id', g.operacao_id, 'nome', g.nome_cifrado) end
  ) order by r.criado_em desc, r.id desc), '[]'::jsonb)
  from (
    select original.id, original.autor_usuario_id, v.id as registro_id, v.versao,
      v.criado_em, v.conteudo_cifrado
    from cadastro.diario_registro original
    cross join lateral (
      select x.id, x.versao, x.criado_em, x.conteudo_cifrado, x.estado, x.audiencia
      from cadastro.diario_registro_versao x
      where x.diario_registro_id = original.id order by x.versao desc limit 1
    ) v
    where original.paciente_id = p_paciente_id and original.tipo = 'relato_familiar'
      and v.estado in ('publicado','retificado') and v.audiencia in ('equipe','equipe_e_familia')
      and exists (select 1 from public.usuario u where u.ativo and (
        u.perfil = 'administrador' or (u.perfil = 'profissional' and exists (
          select 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
            and a.revogada_em is null
        ))
      ))
    order by v.criado_em desc, original.id desc limit 3
  ) r
  left join identidade.acesso_gerenciado g on g.usuario_id = r.autor_usuario_id
$$;
revoke all on function cadastro.previa_relato_equipe(uuid) from public, anon, authenticated, service_role;
grant execute on function cadastro.previa_relato_equipe(uuid) to ffcmapp_portal_familia_owner;
select set_config('role', current_setting('ffcmapp.ficha_r5_migrador'), true);
do $$ begin
  if current_setting('ffcmapp.ficha_r5_diario_create') = 'false' then
    revoke create on schema cadastro from ffcmapp_diario_owner;
  end if;
end $$;

create policy ficha_r5_auditoria on auditoria.evento for insert to ffcmapp_portal_familia_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'paciente'
    and acao in ('api.ficha_equipe_retrato', 'api.ficha_equipe_relatos'));

grant create on schema api to ffcmapp_portal_familia_owner;
set local role ffcmapp_portal_familia_owner;
create function api.ficha_equipe_leitura(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid, p_projecao text, p_comando jsonb
)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  acao text;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
  recusa text;
  dados jsonb;
begin
  if p_request_id is null or p_paciente_id is null
    or p_projecao is null or p_projecao not in ('retrato','relatos')
    or pg_column_size(p_comando) > 65536 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
    or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo for share;
  if perfil is null then return '{"erro":{"codigo":"nao_autenticado"}}'; end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,perfil}' is distinct from perfil then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  acao := 'api.ficha_equipe_' || p_projecao;
  if perfil not in ('administrador','profissional')
    or jsonb_typeof(entrada) is distinct from 'object'
    or jsonb_typeof(atestado) is distinct from 'object' then
    recusa := 'sem_permissao';
  elsif entrada - 'atestado' is distinct from jsonb_build_object(
    'paciente_id', p_paciente_id, 'request_id', p_request_id
  )
    or atestado->>'operacao' is distinct from acao
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
      entrada - 'atestado', atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    recusa := 'sem_permissao';
  else
    begin
      emitido := (atestado->>'emitido_em')::timestamptz;
      expira := (atestado->>'expira_em')::timestamptz;
      if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
        or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
        or expira - emitido > interval '30 seconds' then
        recusa := 'sem_permissao';
      end if;
    exception when invalid_datetime_format or datetime_field_overflow then
      recusa := 'sem_permissao';
    end;
  end if;
  if recusa is null and perfil = 'profissional' then
    perform 1 from cadastro.acesso_paciente a
      where a.paciente_id = p_paciente_id and a.usuario_id = ator and a.revogada_em is null for share;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and not exists (select 1 from cadastro.paciente p where p.id = p_paciente_id) then
    recusa := 'nao_encontrado';
  end if;

  if recusa is null then
    if p_projecao = 'retrato' then
      if exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.portal_familia.ativo' and valor = 'true'::jsonb) then
        select jsonb_build_object('revisao_id', p.revisao_id, 'conteudo', p.conteudo) into dados
        from cadastro.portal_familia_publicacao p
        where p.id = p_paciente_id and p.paciente_id = p_paciente_id
          and p.tipo = 'identidade' and p.visivel;
      end if;
    elsif exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.diario.ativo' and valor = 'true'::jsonb) then
      dados := cadastro.previa_relato_equipe(p_paciente_id);
    else
      recusa := 'nao_encontrado';
    end if;
  end if;
  if recusa is null and (expira <= clock_timestamp() or not exists (
    select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())
  )) then recusa := 'nao_autenticado'; end if;

  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, acao, 'paciente', case when recusa is null then p_paciente_id end,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id);
  if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return jsonb_build_object('paciente_id', p_paciente_id, 'dados', dados);
end $$;
revoke all on function api.ficha_equipe_leitura(uuid,uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.ficha_equipe_leitura(uuid,uuid,uuid,text,jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.ficha_r5_migrador'), true);
revoke create on schema api from ffcmapp_portal_familia_owner;
do $$
declare papel text;
begin
  foreach papel in array current_setting('ffcmapp.ficha_r5_owners')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
