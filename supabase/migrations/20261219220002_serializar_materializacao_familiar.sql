-- LittleDev #59: usa a ordem da concessão manual e trata elegibilidade por convite.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.materializacao_migrador', current_user, true);
do $$ begin
  if not pg_has_role(current_user, 'ffcmapp_materializar_familiar_owner', 'SET') then
    execute format('grant ffcmapp_materializar_familiar_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
    perform set_config('ffcmapp.materializacao_grant_temporario', 'sim', true);
  end if;
end $$;

grant create on schema api to ffcmapp_materializar_familiar_owner;
-- A trava não permite editar o caso. A política de leitura limita as linhas traváveis.
grant select (id), update (versao) on cadastro.paciente to ffcmapp_materializar_familiar_owner;
create policy materializar_familiar_paciente on cadastro.paciente for select
  to ffcmapp_materializar_familiar_owner using (exists (
    select 1 from identidade.convite_familiar c
    where c.paciente_id = paciente.id and c.usuario_id = (select auth_privado.uid())
      and c.estado = 'ativado' and c.acesso_preautorizado_id is not null and c.acesso_revogado_em is null
  ));
create policy materializar_familiar_paciente_lock on cadastro.paciente for update
  to ffcmapp_materializar_familiar_owner using (true) with check (false);

set local role ffcmapp_materializar_familiar_owner;
create or replace function api.materializar_acesso_familiar_nativa(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  v_ator uuid := auth_privado.uid();
  v_texto text := auth_privado.jwt() ->> 'session_id';
  v_sessao uuid; v_casos uuid[]; v_convite record;
  v_conta_valida boolean; v_registro uuid; v_operador text;
  v_tentou boolean := false; v_permitiu boolean := false; v_permitido boolean;
  v_materializados integer := 0; v_eventos integer;
begin
  if p_request_id is null then
    raise exception using errcode = '22004', message = 'REQUEST_ID_OBRIGATORIO';
  end if;
  if v_texto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_sessao := v_texto::uuid;
  end if;
  if v_ator is null or v_sessao is null
    or not exists (select 1 from auth_privado.sessoes() s where s.id = v_sessao
      and s.user_id = v_ator and (s.not_after is null or s.not_after > clock_timestamp()))
    or not exists (select 1 from jsonb_array_elements(
      case when jsonb_typeof(auth_privado.jwt() -> 'amr') = 'array'
        then auth_privado.jwt() -> 'amr' else '[]'::jsonb end) m where m ->> 'method' = 'password') then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;

  -- A concessão manual adquire o caso antes da FK da conta. Aqui todos os casos
  -- candidatos são travados pelo ID antes da conta, do convite e do vínculo.
  -- Só se processa o conjunto travado nesta entrada.
  select array(
    select p.id from cadastro.paciente p
      where exists (select 1 from identidade.convite_familiar c
        where c.paciente_id = p.id and c.usuario_id = v_ator and c.estado = 'ativado'
          and c.acesso_preautorizado_id is not null and c.acesso_revogado_em is null)
      order by p.id for key share of p
  ) into v_casos;
  if cardinality(v_casos) > 0 then
    select u.id, u.perfil = 'familia' and u.ativo into v_registro, v_conta_valida
      from public.usuario u where u.id = v_ator for no key update;
    if v_conta_valida is false or not exists (select 1 from auth_privado.sessoes() s where s.id = v_sessao
      and s.user_id = v_ator and (s.not_after is null or s.not_after > clock_timestamp())) then
      raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
    end if;
  end if;
  if v_registro is null then
    select c.operador_auditoria into strict v_operador from identidade.configuracao_auth_nativo c;
  end if;

  for v_convite in
    select c.id, c.paciente_id, c.acesso_preautorizado_id, c.acesso_autorizado_por, c.motivo_acesso_cifrado,
      c.prova_tentativa_id, c.prova_modo, c.email_hmac
      from identidade.convite_familiar c
      where c.usuario_id = v_ator and c.paciente_id = any(v_casos) and c.estado = 'ativado'
        and c.acesso_preautorizado_id is not null and c.acesso_autorizado_por is not null
        and c.motivo_acesso_cifrado is not null and c.acesso_revogado_em is null
      order by c.paciente_id, c.id for update
  loop
    v_tentou := true;
    v_permitido := false;
    if v_convite.prova_tentativa_id is null
      or auth_privado.conta_elegivel_convite_familiar(v_ator, v_convite.id, v_convite.email_hmac,
        v_convite.prova_modo, true) then
      if v_registro is null then
        insert into public.usuario(id, perfil, ativo) values (v_ator, 'familia', true)
          on conflict (id) do nothing;
        select u.id, u.perfil = 'familia' and u.ativo into strict v_registro, v_conta_valida
          from public.usuario u where u.id = v_ator for no key update;
        if v_conta_valida is distinct from true then
          raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
        end if;
      end if;
      -- Uma concessão independente vigente pode coexistir com histórico encerrado.
      select a.revogada_em is null into v_permitido from cadastro.acesso_paciente a
        where a.paciente_id = v_convite.paciente_id and a.usuario_id = v_ator
        order by a.revogada_em nulls first, a.id limit 1 for share;
      if not found then
        -- A mesma condição STABLE da política RLS é lida no snapshot desta instrução.
        -- Uma tentativa inelegível produz zero linhas e não interrompe os outros casos.
        insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
          select v_convite.acesso_preautorizado_id, v_convite.paciente_id, v_ator,
            v_convite.acesso_autorizado_por, v_convite.motivo_acesso_cifrado
          where v_convite.prova_tentativa_id is null
            or auth_privado.conta_elegivel_convite_familiar(v_ator, v_convite.id, v_convite.email_hmac,
              v_convite.prova_modo, true);
        v_permitido := found;
        if v_permitido then v_materializados := v_materializados + 1; end if;
      end if;
    end if;
    v_permitiu := v_permitiu or v_permitido;
    insert into auditoria.evento(id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), v_registro, case when v_registro is null then v_operador end,
        'materializar_acesso_familiar', 'convite_familiar', v_convite.id,
        case when v_permitido then 'permitido' else 'negado' end, p_request_id);
    get diagnostics v_eventos = row_count;
    if v_eventos <> 1 then raise exception using errcode = '55000', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end loop;
  if not v_tentou then
    select u.id into v_registro from public.usuario u where u.id = v_ator;
    insert into auditoria.evento(id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), v_registro, case when v_registro is null then v_operador end,
        'materializar_acesso_familiar', 'convite_familiar', null, 'negado', p_request_id);
    get diagnostics v_eventos = row_count;
    if v_eventos <> 1 then raise exception using errcode = '55000', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  if not exists (select 1 from auth_privado.sessoes() s where s.id = v_sessao
    and s.user_id = v_ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  if not v_permitiu then return jsonb_build_object('ok', false, 'request_id', p_request_id); end if;
  return jsonb_build_object('ok', true, 'materializados', v_materializados, 'request_id', p_request_id);
end $$;

select set_config('role', current_setting('ffcmapp.materializacao_migrador'), true);
revoke create on schema api from ffcmapp_materializar_familiar_owner;
do $$ begin
  if current_setting('ffcmapp.materializacao_grant_temporario', true) = 'sim' then
    execute format('revoke ffcmapp_materializar_familiar_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
