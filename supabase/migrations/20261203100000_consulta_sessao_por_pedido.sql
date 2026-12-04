-- Orca 17, PR C. Consulta de sessão por pedido HTTP, sem trava de linha e com um
-- único evento de auditoria por pedido (decisão do dono de 03/12/2026: a auditoria
-- não precisa ser gravada em cada consulta de sessão; basta um registro por pedido).
--
-- O que muda:
-- - auditoria.evento ganha `rota` (método e caminho do pedido, sem query string).
-- - identidade.sessao_nativa_leitura() e identidade.sessao_tecnica_nativa_leitura()
--   repetem as condições do caminho de consulta (p_admitir = false) de
--   identidade.sessao_nativa e identidade.sessao_tecnica_nativa, sem FOR UPDATE nem
--   FOR SHARE e sem INSERT. Admissão, vínculo e as travas continuam só em admitir.
-- - A porta do pedido resolve sessão gerenciada, técnica, Google e familiar
--   dedicada (quando aceita pela rota) e grava um evento
--   `consultar_sessao_pedido` com quem, quando, rota e resultado.
--
-- O que NÃO muda: api.consultar_sessao_nativa, api.admitir_sessao_nativa e as
-- funções-base seguem idênticas. Elas continuam servindo às RPCs *_privado que as
-- chamam dentro da própria transação, onde a trava dura até o commit da operação.
--
-- Reversão: as Functions voltam a chamar api.consultar_sessao_nativa; depois, numa
-- transação, remover as funções novas, policies e grants específicos, e a coluna `rota` (os eventos gravados
-- continuam válidos sem ela). Preservar a auditoria já registrada.
begin;
set local lock_timeout = '5s';

-- Rota no formato "MÉTODO /api/segmento/...". Segmentos de rota do app são fixos ou
-- UUID; nada de query string, e-mail ou texto livre cabe no padrão.
alter table auditoria.evento add column rota text
  constraint evento_rota_chk check (
    rota is null or (
      length(rota) <= 300
      and rota ~ '^(GET|HEAD|POST|PUT|PATCH|DELETE) /api(/[A-Za-z0-9_.~-]{1,80}){0,12}$'
    )
  );

-- Membership temporária no dono das funções de sessão, como nas migrations anteriores.
select set_config('ffcmapp.sessao_pedido_migrador', current_user, true);
select set_config('ffcmapp.sessao_pedido_create_api',
  has_schema_privilege('ffcmapp_auth_nativo_owner', 'api', 'CREATE')::text, true);
select set_config('ffcmapp.sessao_pedido_create_identidade',
  has_schema_privilege('ffcmapp_auth_nativo_owner', 'identidade', 'CREATE')::text, true);
do $$
declare
  migrador oid := current_user::regrole;
  temporario boolean := not pg_has_role(current_user, 'ffcmapp_auth_nativo_owner', 'SET');
begin
  if temporario then
    if exists (select 1 from pg_auth_members m
      where m.roleid = 'ffcmapp_auth_nativo_owner'::regrole and m.member = migrador and m.grantor = migrador) then
      raise exception 'MEMBERSHIP_FFCMAPP_AUTH_NATIVO_OWNER_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_auth_nativo_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
  perform set_config('ffcmapp.sessao_pedido_owner_temporario', temporario::text, true);
  if current_setting('ffcmapp.sessao_pedido_create_api') = 'false' then
    grant create on schema api to ffcmapp_auth_nativo_owner;
  end if;
  if current_setting('ffcmapp.sessao_pedido_create_identidade') = 'false' then
    grant create on schema identidade to ffcmapp_auth_nativo_owner;
  end if;
end $$;

-- O proprietário da consulta lê apenas a existência de vínculo familiar próprio.
grant usage on schema cadastro to ffcmapp_auth_nativo_owner;
grant select (usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_auth_nativo_owner;
create policy sessao_pedido_acesso_familiar on cadastro.acesso_paciente
  for select to ffcmapp_auth_nativo_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);

grant insert (ator_auth_id) on auditoria.evento to ffcmapp_auth_nativo_owner;
create policy sessao_pedido_auth_nao_admitido on auditoria.evento
  for insert to ffcmapp_auth_nativo_owner
  with check (acao = 'consultar_sessao_pedido' and tipo_objeto = 'sessao' and resultado = 'negado'
    and ator_usuario_id is null and operador_restrito is null
    and ator_auth_id = (select auth_privado.uid())
    and not exists (select 1 from public.usuario u where u.id = (select auth_privado.uid())));

set local role ffcmapp_auth_nativo_owner;

-- Mesmas condições do caminho de consulta de identidade.sessao_nativa, lidas no
-- snapshot do comando. Retorna null quando a sessão não está vigente.
create function identidade.sessao_nativa_leitura()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_usuario uuid := auth_privado.uid();
  v_texto text := auth_privado.jwt() ->> 'session_id';
  v_sessao uuid;
  v_config identidade.configuracao_auth_nativo;
  v_google record;
  v_concessao record;
  v_perfil record;
  v_local record;
begin
  select * into strict v_config from identidade.configuracao_auth_nativo;
  if not v_config.google_unico_oauth_confirmado then
    raise exception using errcode = '55000', message = 'CONFIGURACAO_AUTH_INDISPONIVEL';
  end if;
  if v_texto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_sessao := v_texto::uuid;
  end if;
  if v_usuario is null or v_sessao is null
    or bloqueios_auth.travar(v_usuario, v_sessao) is distinct from true
    or not exists (select 1 from auth_privado.sessoes() s where s.id = v_sessao and s.user_id = v_usuario
      and (s.not_after is null or s.not_after > clock_timestamp()))
    or not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt() -> 'amr') = 'array'
      then auth_privado.jwt() -> 'amr' else '[]'::jsonb end) m where m ->> 'method' = 'oauth')
  then return null; end if;
  select i.provider_id, i.identity_data into v_google
    from auth_privado.identidades() i where i.user_id = v_usuario and i.provider = 'google'
      and (select count(*) from auth_privado.identidades() j
        where j.user_id = v_usuario and j.provider = 'google') = 1;
  if not found or v_google.identity_data ->> 'sub' is distinct from v_google.provider_id
    or v_google.identity_data ->> 'email_verified' is distinct from 'true'
    or v_google.identity_data #>> '{custom_claims,hd}' is distinct from v_config.dominio_workspace
  then return null; end if;
  select c.id, c.perfil into v_concessao from identidade.concessao_equipe c
    where c.usuario_id = v_usuario and c.estado = 'vinculada'
      and c.metodo = 'google_workspace' and c.subject_google = v_google.provider_id;
  if not found then return null; end if;
  select u.perfil, u.ativo, u.versao into v_perfil from public.usuario u where u.id = v_usuario;
  if not found or not v_perfil.ativo or v_perfil.perfil <> v_concessao.perfil then return null; end if;
  select s.usuario_id, s.concessao_id, s.metodo, s.revogada_em, s.encerrada_em into v_local
    from identidade.sessao s where s.session_id = v_sessao;
  if not found or v_local.usuario_id <> v_usuario or v_local.concessao_id <> v_concessao.id
    or v_local.metodo <> 'google_workspace'
    or v_local.revogada_em is not null or v_local.encerrada_em is not null
  then return null; end if;
  return jsonb_build_object(
    'session_id', v_sessao,
    'usuario', jsonb_build_object('id', v_usuario, 'perfil', v_perfil.perfil, 'ativo', true, 'versao', v_perfil.versao),
    'capacidades', case when v_perfil.perfil = 'administrador' then
      jsonb_build_array('administrar_concessoes', 'administrar_cadastro', 'consultar_carteira_integral', 'consultar_auditoria')
      else jsonb_build_array('consultar_pacientes_vinculados') end
  );
end $$;
revoke all on function identidade.sessao_nativa_leitura() from public, anon, authenticated, service_role;

-- Mesmas condições do caminho de consulta de identidade.sessao_tecnica_nativa.
create function identidade.sessao_tecnica_nativa_leitura()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_usuario uuid := auth_privado.uid();
  v_texto text := auth_privado.jwt() ->> 'session_id';
  v_sessao uuid;
  v_concessao record;
  v_perfil record;
  v_local record;
begin
  if v_texto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_sessao := v_texto::uuid;
  end if;
  if v_usuario is null or v_sessao is null
    or bloqueios_auth.travar(v_usuario, v_sessao) is distinct from true
    or not exists (select 1 from auth_privado.sessoes() s where s.id = v_sessao and s.user_id = v_usuario
      and (s.not_after is null or s.not_after > clock_timestamp()))
    or not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt() -> 'amr') = 'array'
      then auth_privado.jwt() -> 'amr' else '[]'::jsonb end) m where m ->> 'method' = 'password')
  then return null; end if;
  select c.id, c.perfil into v_concessao from identidade.concessao_equipe c
    where c.usuario_id = v_usuario and c.estado = 'vinculada' and c.metodo = 'tecnica'
      and c.subject_google is null;
  if not found then return null; end if;
  if not exists (select 1 from identidade.excecao_tecnica x
    where x.usuario_id = v_usuario and x.concessao_id = v_concessao.id) then return null; end if;
  select u.perfil, u.ativo, u.versao into v_perfil from public.usuario u where u.id = v_usuario;
  if not found or not v_perfil.ativo or v_perfil.perfil <> v_concessao.perfil then return null; end if;
  select s.usuario_id, s.concessao_id, s.metodo, s.revogada_em, s.encerrada_em into v_local
    from identidade.sessao s where s.session_id = v_sessao;
  if not found or v_local.usuario_id <> v_usuario or v_local.concessao_id <> v_concessao.id
    or v_local.metodo <> 'tecnica' or v_local.revogada_em is not null or v_local.encerrada_em is not null
  then return null; end if;
  return jsonb_build_object(
    'session_id', v_sessao,
    'usuario', jsonb_build_object('id', v_usuario, 'perfil', v_perfil.perfil, 'ativo', true, 'versao', v_perfil.versao),
    'capacidades', case when v_perfil.perfil = 'administrador' then
      jsonb_build_array('administrar_concessoes', 'administrar_cadastro', 'consultar_carteira_integral', 'consultar_auditoria')
      else jsonb_build_array('consultar_pacientes_vinculados') end
  );
end $$;
revoke all on function identidade.sessao_tecnica_nativa_leitura() from public, anon, authenticated, service_role;

-- Leitura familiar dedicada. Mesmo critério de sessão e vínculo de
-- identidade.sessao_familiar_privada, sem trava de linha e sem auditoria própria.
create function identidade.sessao_familiar_nativa_leitura()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_usuario uuid := auth_privado.uid();
  v_texto text := auth_privado.jwt() ->> 'session_id';
  v_sessao uuid;
  v_versao integer;
begin
  if v_texto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_sessao := v_texto::uuid;
  end if;
  if v_usuario is null or v_sessao is null
    or bloqueios_auth.travar(v_usuario, v_sessao) is distinct from true
    or not exists (select 1 from auth_privado.sessoes() s where s.id = v_sessao and s.user_id = v_usuario
      and (s.not_after is null or s.not_after > clock_timestamp()))
    or not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt() -> 'amr') = 'array'
      then auth_privado.jwt() -> 'amr' else '[]'::jsonb end) m where m ->> 'method' = 'password')
  then return null; end if;
  select u.versao into v_versao from public.usuario u where u.id = v_usuario and u.ativo and u.perfil = 'familia';
  if not found
    or not exists (select 1 from cadastro.acesso_paciente a where a.usuario_id = v_usuario and a.revogada_em is null)
    or not exists (select 1 from identidade.sessao s where s.session_id = v_sessao and s.usuario_id = v_usuario
      and s.metodo = 'familia' and s.concessao_id is null and s.concessao_versao_admissao is null
      and s.revogada_em is null and s.encerrada_em is null)
  then return null; end if;
  return jsonb_build_object(
    'session_id', v_sessao,
    'usuario', jsonb_build_object('id', v_usuario, 'perfil', 'familia', 'ativo', true, 'versao', v_versao),
    'capacidades', jsonb_build_array('consultar_pacientes_vinculados')
  );
end $$;
revoke all on function identidade.sessao_familiar_nativa_leitura() from public, anon, authenticated, service_role;

-- A consulta do pedido registra a decisão de sessão e a rota declarada.
create function api.consultar_sessao_pedido_nativa(
  p_request_id uuid, p_rota text, p_aceitar_familiar boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := auth_privado.uid();
  v_sessao uuid;
  v_operador text;
  v_contexto jsonb;
  v_resultado jsonb;
  v_ator uuid;
  v_ator_auth uuid;
  v_gerenciada boolean;
begin
  if p_request_id is null then
    raise exception using errcode = '22004', message = 'REQUEST_ID_OBRIGATORIO';
  end if;
  if p_rota is null or length(p_rota) > 300
    or p_rota !~ '^(GET|HEAD|POST|PUT|PATCH|DELETE) /api(/[A-Za-z0-9_.~-]{1,80}){0,12}$' then
    raise exception using errcode = '22023', message = 'ROTA_INVALIDA';
  end if;
  select operador_auditoria into strict v_operador from identidade.configuracao_auth_nativo;
  if auth_privado.jwt() ->> 'session_id'
    ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_sessao := (auth_privado.jwt() ->> 'session_id')::uuid;
  end if;

  v_gerenciada := identidade.cadastro_gerenciado_proprio(false);
  if p_aceitar_familiar then
    v_resultado := identidade.sessao_familiar_nativa_leitura();
  end if;

  if v_resultado is null then
    if v_gerenciada then
      v_contexto := identidade.contexto_acesso_vigente(false);
      if v_contexto is not null then
        v_resultado := jsonb_build_object(
          'session_id', v_sessao,
          'usuario', jsonb_build_object('id', v_usuario, 'perfil', v_contexto ->> 'perfil', 'ativo', true,
            'versao', (v_contexto ->> 'versao')::integer)
            || case when v_contexto ->> 'funcao' is not null
              then jsonb_build_object('funcao', v_contexto ->> 'funcao') else '{}'::jsonb end,
          'capacidades', case when v_contexto ->> 'perfil' = 'administrador' then
            jsonb_build_array('administrar_concessoes', 'administrar_cadastro', 'consultar_carteira_integral', 'consultar_auditoria')
            else jsonb_build_array('consultar_pacientes_vinculados') end
        );
      end if;
    elsif exists (select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt() -> 'amr') = 'array'
      then auth_privado.jwt() -> 'amr' else '[]'::jsonb end) m where m ->> 'method' = 'password') then
      v_resultado := identidade.sessao_tecnica_nativa_leitura();
    else
      v_resultado := identidade.sessao_nativa_leitura();
    end if;
  end if;

  select u.id into v_ator from public.usuario u where u.id = v_usuario;
  if v_ator is null and v_gerenciada and v_resultado is null then
    v_ator_auth := v_usuario;
  end if;
  insert into auditoria.evento (
    id, ator_usuario_id, ator_auth_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id, rota
  ) values (
    gen_random_uuid(), v_ator, v_ator_auth,
    case when v_ator is null and v_ator_auth is null then v_operador end,
    'consultar_sessao_pedido', 'sessao', v_sessao,
    case when v_resultado is null then 'negado' else 'permitido' end, p_request_id, p_rota
  );
  if not found then
    raise exception using errcode = '55000', message = 'AUDITORIA_AUTH_INDISPONIVEL';
  end if;
  return v_resultado;
end $$;
revoke all on function api.consultar_sessao_pedido_nativa(uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function api.consultar_sessao_pedido_nativa(uuid, text, boolean) to authenticated;

select set_config('role', current_setting('ffcmapp.sessao_pedido_migrador'), true);
do $$
begin
  if current_setting('ffcmapp.sessao_pedido_create_api') = 'false' then
    revoke create on schema api from ffcmapp_auth_nativo_owner;
  end if;
  if current_setting('ffcmapp.sessao_pedido_create_identidade') = 'false' then
    revoke create on schema identidade from ffcmapp_auth_nativo_owner;
  end if;
  if current_setting('ffcmapp.sessao_pedido_owner_temporario') = 'true' then
    execute format('revoke ffcmapp_auth_nativo_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;

commit;
