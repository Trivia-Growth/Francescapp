-- Várias sessões por conta (decisão do dono de 07/12/2026, change `varias-sessoes`).
--
-- O banco já aceitava mais de uma sessão vigente por conta: cada admissão grava a sua linha em
-- identidade.sessao e nenhuma regra encerra as outras. A "sessão única" vinha do navegador (os
-- cookies das outras abas eram expirados a cada entrada, em auth-nativo/cliente.ts). Esta
-- migration acrescenta o teto que impede o acúmulo e reforça a validação na inscrição de avisos:
--
-- - no máximo 5 sessões vigentes (sem revogada_em nem encerrada_em) por conta. Ao admitir a
--   sexta, a mais antiga pela admissão é encerrada (encerrada_em), como numa saída, e a nova
--   sempre fica;
-- - cada encerramento pelo teto grava `encerrar_sessao_excedente` em auditoria.evento, com a
--   própria conta como ator e a sessão encerrada como objeto. Admissão e saída já eram auditadas
--   (`admitir_sessao_*`, `encerrar_sessao_nativa`), então a lista de sessões vigentes de uma conta
--   é reconstituível pela trilha.
--
-- O que NÃO muda: revogar a conta, trocar perfil ou encerrar o vínculo continuam derrubando TODAS
-- as sessões no pedido seguinte (a consulta de cada pedido confere usuário ativo, perfil da
-- concessão e vínculo, que valem para a conta e não para uma sessão); a saída encerra só a sessão
-- do próprio token (api.encerrar_sessao_nativa compara com o session_id do JWT).
--
-- Gatilho AFTER INSERT em identidade.sessao, e não em cada RPC de admissão (Google, técnica,
-- interna, familiar): um ponto só, que nenhuma admissão nova esquece. Dono próprio, sem BYPASSRLS,
-- que enxerga e encerra só as sessões da conta autenticada (`auth_privado.uid()`); inserção sem
-- JWT (fixture de superusuário) não encerra nada. Trava consultiva por conta: duas admissões
-- simultâneas da mesma conta não passam juntas do teto.
--
-- Reversão: remover o gatilho sessao_limite_ativas, a função identidade.limitar_sessoes_ativas,
-- as policies sessao_limite_* e auditoria_sessao_excedente, e o papel. Os encerramentos e
-- eventos que já foram registrados continuam válidos.
-- Preparação local, sem operação remota.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.varias_sessoes_migrador', current_user, true);

create role ffcmapp_sessoes_limite_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_sessoes_limite_owner to current_user with inherit false, set true granted by current_user;
grant usage on schema identidade, auditoria, auth_privado to ffcmapp_sessoes_limite_owner;
grant create on schema identidade to ffcmapp_sessoes_limite_owner;
grant execute on function auth_privado.uid() to ffcmapp_sessoes_limite_owner;

grant select (session_id, usuario_id, admitida_em, revogada_em, encerrada_em)
  on identidade.sessao to ffcmapp_sessoes_limite_owner;
grant update (encerrada_em) on identidade.sessao to ffcmapp_sessoes_limite_owner;
create policy sessao_limite_leitura on identidade.sessao
  for select to ffcmapp_sessoes_limite_owner
  using (usuario_id = (select auth_privado.uid()));
-- Só encerra: a linha continua da conta e sai com encerrada_em preenchida.
create policy sessao_limite_encerrar on identidade.sessao
  for update to ffcmapp_sessoes_limite_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null and encerrada_em is null)
  with check (usuario_id = (select auth_privado.uid()) and encerrada_em is not null);

grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_sessoes_limite_owner;
create policy auditoria_sessao_excedente on auditoria.evento
  for insert to ffcmapp_sessoes_limite_owner
  with check (acao = 'encerrar_sessao_excedente' and tipo_objeto = 'sessao' and resultado = 'permitido'
    and operador_restrito is null and ator_usuario_id = (select auth_privado.uid()));

set local role ffcmapp_sessoes_limite_owner;
create function identidade.limitar_sessoes_ativas() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- Teto de sessões vigentes por conta (decisão de 07/12/2026). A nova sempre conta como uma.
  limite constant integer := 5;
  excedente uuid;
begin
  if new.usuario_id is distinct from auth_privado.uid() then
    return null;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ffcm.limite_sessoes:' || new.usuario_id::text, 0));
  for excedente in
    select s.session_id from identidade.sessao s
      where s.usuario_id = new.usuario_id and s.session_id <> new.session_id
        and s.revogada_em is null and s.encerrada_em is null
      order by s.admitida_em desc, s.session_id desc
      offset limite - 1
  loop
    update identidade.sessao set encerrada_em = greatest(clock_timestamp(), admitida_em)
      where session_id = excedente and revogada_em is null and encerrada_em is null;
    if found then
      insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values (gen_random_uuid(), new.usuario_id, 'encerrar_sessao_excedente', 'sessao', excedente,
          'permitido', gen_random_uuid());
      if not found then
        raise exception using errcode = '55000', message = 'AUDITORIA_AUTH_INDISPONIVEL';
      end if;
    end if;
  end loop;
  return null;
end $$;
revoke all on function identidade.limitar_sessoes_ativas() from public, anon, authenticated, service_role;
-- CREATE TRIGGER exige EXECUTE de quem cria (o dono da tabela, que roda as migrations). O disparo
-- não confere EXECUTE de quem insere.
do $$ begin
  execute format('grant execute on function identidade.limitar_sessoes_ativas() to %I',
    current_setting('ffcmapp.varias_sessoes_migrador'));
end $$;

select set_config('role', current_setting('ffcmapp.varias_sessoes_migrador'), true);

create trigger sessao_limite_ativas after insert on identidade.sessao
  for each row when (new.revogada_em is null and new.encerrada_em is null)
  execute function identidade.limitar_sessoes_ativas();

revoke create on schema identidade from ffcmapp_sessoes_limite_owner;
revoke ffcmapp_sessoes_limite_owner from current_user granted by current_user;

-- O owner de Auth já pode ler e travar apenas a própria sessão pela RLS. A função
-- interna liga a trava da linha à mutação da inscrição, inclusive contra o teto.
-- Uma assinatura física, com os IDs das sessões que já apresentaram seu endpoint.
-- IDs sem sessão vigente são descartados ao reconciliar. O teto de 10 aparelhos permanece.
alter table identidade.inscricao_aparelho add column sessoes_adicionais uuid[] not null default '{}'
  check (cardinality(sessoes_adicionais) <= 5);
grant update (sessoes_adicionais) on identidade.inscricao_aparelho to ffcmapp_avisos_aparelho_api_owner;
-- O mesmo cálculo atende ao login Google e à conferência da inscrição. A chave
-- continua com o owner de HMAC. O caminho de entrega recebe só o resultado da
-- comparação de dois valores lidos pelo avaliador interno da sessão.
create temporary table varias_sessoes_privilegios on commit drop as
  select has_schema_privilege('ffcmapp_acessos_owner', 'identidade', 'CREATE') tinha_create,
    pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET') tinha_set,
    has_schema_privilege('ffcmapp_email_hmac_owner', 'identidade', 'CREATE') tinha_create_hmac,
    pg_has_role(current_user, 'ffcmapp_email_hmac_owner', 'SET') tinha_set_hmac;
do $$ begin
  if not (select tinha_set_hmac from varias_sessoes_privilegios) then
    grant ffcmapp_email_hmac_owner to current_user with inherit false, set true granted by current_user;
  end if;
  if not (select tinha_create_hmac from varias_sessoes_privilegios) then
    grant create on schema identidade to ffcmapp_email_hmac_owner;
  end if;
end $$;
set local role ffcmapp_email_hmac_owner;
create function identidade.hmac_email_concessao(p_email text, p_referencia text) returns text
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
  v_chave_texto text;
  v_chave bytea;
begin
  if v_email is null or v_email !~ '^[!-~]+@[!-~]+$' or length(v_email) > 254 then return null; end if;
  begin
    select d.decrypted_secret into strict v_chave_texto from vault.decrypted_secrets d
      where d.name = p_referencia;
    v_chave := decode(v_chave_texto, 'base64');
    if v_chave is null or octet_length(v_chave) <> 32 or encode(v_chave,'base64') <> v_chave_texto
      then raise exception 'CHAVE_INVALIDA'; end if;
  exception when others then
    raise exception using errcode = '55000', message = 'CONFIGURACAO_HMAC_EMAIL_INDISPONIVEL';
  end;
  return rtrim(translate(encode(extensions.hmac(
    convert_to('ffcmapp:hmac:v1:email-concessao:' || v_email, 'UTF8'), v_chave, 'sha256'
  ), 'base64'), '+/', '-_'), '=');
end $$;
revoke all on function identidade.hmac_email_concessao(text, text) from public, anon, authenticated, service_role;

create or replace function identidade.email_google_hmac_nativo() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_config identidade.configuracao_auth_nativo;
  v_email text;
begin
  select * into strict v_config from identidade.configuracao_auth_nativo;
  select i.identity_data ->> 'email' into v_email
    from auth_privado.identidades() i where i.user_id = auth_privado.uid() and i.provider = 'google'
      and i.identity_data ->> 'sub' = i.provider_id
      and i.identity_data ->> 'email_verified' = 'true'
      and i.identity_data #>> '{custom_claims,hd}' = v_config.dominio_workspace;
  return identidade.hmac_email_concessao(v_email, v_config.referencia_hmac_email);
end $$;

create function identidade.email_concessao_confere(p_email text, p_hmac_cadastro text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_hmac_cadastro = identidade.hmac_email_concessao(p_email, cfg.referencia_hmac_email), false)
  from identidade.configuracao_auth_nativo cfg
$$;
revoke all on function identidade.email_concessao_confere(text, text) from public, anon, authenticated, service_role;
do $$ declare dono text; begin
  select pg_get_userbyid(proowner) into strict dono from pg_proc
    where oid = 'identidade.sessao_aparelho_vigente(uuid,uuid)'::regprocedure;
  execute format('grant execute on function identidade.email_concessao_confere(text,text) to %I', dono);
end $$;

select set_config('role', current_setting('ffcmapp.varias_sessoes_migrador'), true);
do $$ begin
  if not (select tinha_create_hmac from varias_sessoes_privilegios) then
    revoke create on schema identidade from ffcmapp_email_hmac_owner;
  end if;
  if not (select tinha_set_hmac from varias_sessoes_privilegios) then
    revoke ffcmapp_email_hmac_owner from current_user granted by current_user;
  end if;
end $$;

-- A reserva conhece o ID gravado na inscrição, sem depender de um JWT da pessoa.
-- Revalida a admissão e sua concessão antes de aplicar a audiência do evento.
create or replace function identidade.sessao_aparelho_vigente(p_sessao uuid, p_usuario uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions a
    join identidade.sessao s on s.session_id = a.id and s.usuario_id = a.user_id
    join public.usuario u on u.id = s.usuario_id and u.ativo
    left join identidade.acesso_gerenciado g on g.usuario_id = u.id
    left join identidade.concessao_equipe c on c.id = s.concessao_id
    where a.id = p_sessao and a.user_id = p_usuario
      and (a.not_after is null or a.not_after > clock_timestamp())
      and s.revogada_em is null and s.encerrada_em is null
      and (g.usuario_id is null or (g.estado = 'ativo'
        and u.perfil = case g.funcao when 'case_manager' then 'profissional' else g.funcao end
        and (s.metodo = 'familia' or (g.metodo = s.metodo and g.concessao_id is not distinct from s.concessao_id))))
      and (s.metodo <> 'google_workspace' or exists (
        select 1 from auth.identities i
        cross join identidade.configuracao_auth_nativo cfg
        where i.user_id = u.id and i.provider = 'google'
          and i.provider_id = coalesce(c.subject_google, g.subject_google)
          and case when g.usuario_id is null then true else
            g.subject_google = i.provider_id
            and identidade.email_concessao_confere(i.identity_data ->> 'email', g.email_hmac)
          end
          and i.identity_data ->> 'sub' = i.provider_id
          and i.identity_data ->> 'email_verified' = 'true'
          and cfg.google_unico_oauth_confirmado
          and i.identity_data #>> '{custom_claims,hd}' = cfg.dominio_workspace
          and (select count(*) from auth.identities j where j.user_id = u.id and j.provider = 'google') = 1
      ))
      and ((u.perfil = 'familia' and s.concessao_id is null
        and (s.metodo = 'familia' or (g.usuario_id is not null and s.metodo in ('google_workspace', 'interno')))
        and exists (select 1 from cadastro.acesso_paciente ap where ap.usuario_id = u.id and ap.revogada_em is null))
        or (u.perfil in ('profissional', 'administrador') and c.usuario_id = u.id
          and c.estado = 'vinculada' and c.perfil = u.perfil and c.metodo = s.metodo
          and (s.metodo <> 'interno' or g.usuario_id is not null)
          and (s.metodo <> 'tecnica' or exists (select 1 from identidade.excecao_tecnica t
            where t.usuario_id = u.id and t.concessao_id = c.id))))
  )
$$;
grant execute on function identidade.sessao_aparelho_vigente(uuid, uuid)
  to ffcmapp_avisos_aparelho_api_owner;

-- Inscrição legada pode ser reassociada quando uma sessão admitida apresentar o
-- endpoint. Enquanto isso, a reserva nunca a considera.
create function identidade.sessao_aparelho_legada(p_sessao uuid, p_usuario uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions a join public.usuario u on u.id = a.user_id and u.ativo
     where a.id = p_sessao and a.user_id = p_usuario
       and (a.not_after is null or a.not_after > clock_timestamp()))
    and not exists (select 1 from identidade.sessao s where s.session_id = p_sessao)
$$;
revoke all on function identidade.sessao_aparelho_legada(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function identidade.sessao_aparelho_legada(uuid, uuid) to ffcmapp_avisos_aparelho_owner;

-- Recuperação de cookie vencido. Só a Edge, com a chave de servidor que já usa
-- para Auth, pode consultar os IDs do cookie. A ponte não retorna usuários,
-- tokens, nem sessões vigentes, e não altera Auth ou as admissões.
create function api.sessoes_cookie_orfas(p_usuario uuid, p_sessoes uuid[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(
    select distinct candidato from unnest(p_sessoes[1:20]) candidato
    where p_usuario is not null and candidato is not null
      and (not exists (select 1 from auth.sessions a where a.id = candidato and a.user_id = p_usuario
        and (a.not_after is null or a.not_after > clock_timestamp()))
      or exists (select 1 from identidade.sessao s where s.session_id = candidato and s.usuario_id = p_usuario
        and (s.encerrada_em is not null or s.revogada_em is not null)))
  )
$$;
revoke all on function api.sessoes_cookie_orfas(uuid, uuid[]) from public, anon, authenticated, service_role;
-- O schema exposto é só api. USAGE permite resolver o nome; EXECUTE continua
-- restrito a esta ponte e as demais funções conservam suas ACLs.
grant usage on schema api to service_role;
grant execute on function api.sessoes_cookie_orfas(uuid, uuid[]) to service_role;

create function identidade.sessoes_aparelho_vigentes(p_sessoes uuid[], p_usuario uuid) returns uuid[]
language sql stable security invoker set search_path = '' as $$
  select array(
    select distinct candidato from unnest(p_sessoes) candidato
    where identidade.sessao_aparelho_vigente(candidato, p_usuario)
    order by candidato limit 5
  )
$$;
revoke all on function identidade.sessoes_aparelho_vigentes(uuid[], uuid)
  from public, anon, authenticated, service_role;
grant execute on function identidade.sessoes_aparelho_vigentes(uuid[], uuid)
  to ffcmapp_avisos_aparelho_owner, ffcmapp_avisos_aparelho_api_owner;

grant ffcmapp_auth_nativo_owner, ffcmapp_avisos_aparelho_api_owner, ffcmapp_avisos_aparelho_owner to current_user
  with inherit false, set true granted by current_user;
grant create on schema api, identidade to ffcmapp_auth_nativo_owner;
grant create on schema api to ffcmapp_avisos_aparelho_api_owner;
grant create on schema operacao to ffcmapp_avisos_aparelho_owner;
-- O owner de acessos conserva o privilégio só durante a criação desta função.
do $$ begin
  if not (select tinha_set from varias_sessoes_privilegios) then
    grant ffcmapp_acessos_owner to current_user with inherit false, set true granted by current_user;
  end if;
  if not (select tinha_create from varias_sessoes_privilegios) then
    grant create on schema identidade to ffcmapp_acessos_owner;
  end if;
end $$;
set local role ffcmapp_acessos_owner;
create function identidade.travar_conta_gerenciada_avisos() returns void
language plpgsql security definer set search_path = '' set row_security = on as $$
begin
  if exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = auth_privado.uid()) then
    -- A revogação usa a versão exclusiva antes de resolver a própria Administradora.
    -- A versão compartilhada também cobre a revogação da própria conta.
    perform pg_catalog.pg_advisory_xact_lock_shared(
      pg_catalog.hashtextextended('ffcmapp.revogacao_acesso_gerenciado', 0)
    );
    perform 1 from identidade.acesso_gerenciado g where g.usuario_id = auth_privado.uid() for share;
  end if;
end $$;
revoke all on function identidade.travar_conta_gerenciada_avisos() from public, anon, authenticated, service_role;
grant execute on function identidade.travar_conta_gerenciada_avisos() to ffcmapp_auth_nativo_owner;

select set_config('role', current_setting('ffcmapp.varias_sessoes_migrador'), true);
set local role ffcmapp_auth_nativo_owner;
-- A API do pedido e a mutação da inscrição usam a mesma resolução de conta, perfil e vínculo.
create function identidade.resolver_sessao_pedido_nativa(
  p_aceitar_familiar boolean, p_gerenciada boolean, p_sessao uuid
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_contexto jsonb;
  v_resultado jsonb;
begin
  if p_aceitar_familiar then
    v_resultado := identidade.sessao_familiar_nativa_leitura();
  end if;

  if v_resultado is null then
    if p_gerenciada then
      v_contexto := identidade.contexto_acesso_vigente(false);
      if v_contexto is not null then
        v_resultado := jsonb_build_object(
          'session_id', p_sessao,
          'usuario', jsonb_build_object('id', auth_privado.uid(), 'perfil', v_contexto ->> 'perfil', 'ativo', true,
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

  return v_resultado;
end $$;
revoke all on function identidade.resolver_sessao_pedido_nativa(boolean, boolean, uuid)
  from public, anon, authenticated, service_role;

create or replace function api.consultar_sessao_pedido_nativa(
  p_request_id uuid, p_rota text, p_aceitar_familiar boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := auth_privado.uid();
  v_sessao uuid;
  v_operador text;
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
  v_resultado := identidade.resolver_sessao_pedido_nativa(p_aceitar_familiar, v_gerenciada, v_sessao);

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

create function identidade.travar_sessao_local_vigente(p_sessao uuid) returns boolean
language plpgsql security definer set search_path = '' set row_security = on as $$
begin
  -- Revogação começa pela conta gerenciada. O contexto trava concessão e usuário
  -- antes de confirmar a sessão; a trava local também vale para a via não gerenciada.
  perform identidade.travar_conta_gerenciada_avisos();
  if identidade.resolver_sessao_pedido_nativa(
    true, identidade.cadastro_gerenciado_proprio(false), p_sessao
  ) is null then return false; end if;
  perform 1 from identidade.sessao s
    where s.session_id = p_sessao and s.usuario_id = auth_privado.uid()
      and p_sessao::text = auth_privado.jwt()->>'session_id'
      and s.encerrada_em is null and s.revogada_em is null
    for share;
  return found;
end $$;
revoke all on function identidade.travar_sessao_local_vigente(uuid) from public, anon, authenticated, service_role;
grant execute on function identidade.travar_sessao_local_vigente(uuid) to ffcmapp_avisos_aparelho_api_owner;

-- A poda só vê tombstones da conta autenticada, mesmo que o JWT de uma
-- sessão descartada daquela conta já tenha vencido.
create function api.sessoes_cookie_encerradas(p_sessoes uuid[]) returns uuid[]
language sql stable security definer set search_path = '' set row_security = on as $$
  select array(
    select s.session_id from identidade.sessao s
    where s.session_id = any (p_sessoes[1:20]) and s.usuario_id = auth_privado.uid()
      and (s.encerrada_em is not null or s.revogada_em is not null)
  )
$$;
revoke all on function api.sessoes_cookie_encerradas(uuid[]) from public, anon, authenticated, service_role;
grant execute on function api.sessoes_cookie_encerradas(uuid[]) to authenticated;

-- O invocador mantém as barreiras das RPCs de admissão. Na mesma transação,
-- lê apenas os candidatos apresentados pela Edge e pertencentes à própria conta.
-- Se a leitura falhar, admissão, encerramento pelo teto e auditoria são revertidos.
create function api.admitir_sessao_com_poda(p_tipo text, p_request_id uuid, p_candidatas uuid[])
returns jsonb language plpgsql volatile security invoker set search_path = '' set row_security = on as $$
declare admitida jsonb;
begin
  if p_request_id is null or p_tipo is null or p_tipo not in ('equipe', 'interna', 'familiar')
    or p_candidatas is null or cardinality(p_candidatas) > 20 then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  case p_tipo
    when 'equipe' then admitida := api.admitir_sessao_nativa(p_request_id);
    when 'interna' then admitida := api.admitir_sessao_interna_nativa(p_request_id);
    when 'familiar' then admitida := api.admitir_sessao_familiar_nativa(p_request_id);
  end case;
  return jsonb_build_object('sessao', admitida, 'encerradas',
    case when admitida is not null and cardinality(p_candidatas) > 0
      then api.sessoes_cookie_encerradas(p_candidatas) else '{}'::uuid[] end);
end $$;
revoke all on function api.admitir_sessao_com_poda(text, uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function api.admitir_sessao_com_poda(text, uuid, uuid[]) to authenticated;

select set_config('role', current_setting('ffcmapp.varias_sessoes_migrador'), true);
set local role ffcmapp_avisos_aparelho_owner;
create or replace function operacao.avisos_aparelho_varrer() returns void
language plpgsql security definer set search_path = '' set row_security = on as $$
declare caso record; lote uuid[]; pedem_atencao uuid[] := '{}';
begin
  delete from operacao.aviso_aparelho_fila where criado_em < clock_timestamp() - interval '7 days';
  delete from identidade.inscricao_aparelho i
    where cardinality(identidade.sessoes_aparelho_vigentes(i.sessoes_adicionais || i.sessao_id, i.usuario_id)) = 0
      and not identidade.sessao_aparelho_legada(i.sessao_id, i.usuario_id);
  if not operacao.avisos_aparelho_ligado('{}') then
    -- Desligado, o estado de atenção envelhece; ao religar, recomeça sem avisar o acumulado.
    delete from operacao.aviso_aparelho_atencao;
    return;
  end if;

  -- Mesma regra do turno não encerrado: duração prevista e tolerância gravadas no próprio turno
  -- quando ele abriu (`parametros`). Um aviso só por turno (a chave é o turno).
  perform operacao.avisos_aparelho_enfileirar(t.profissional_usuario_id, 'turno_aberto',
    '#paciente/' || t.paciente_id || '/meu-turno', t.paciente_id, t.id::text)
  from cadastro.turno t
  where t.situacao = 'aberto' and t.aberto_em > clock_timestamp() - interval '3 days'
    and (t.parametros->>'duracao_padrao_minutos') ~ '^[1-9][0-9]{0,5}$'
    and (t.parametros->>'tolerancia_atraso_minutos') ~ '^(0|[1-9][0-9]{0,5})$'
    and t.aberto_em < clock_timestamp() - make_interval(mins =>
      (t.parametros->>'duracao_padrao_minutos')::integer + (t.parametros->>'tolerancia_atraso_minutos')::integer);

  -- Só casos ativos, em lotes do tamanho que a regra aceita.
  for lote in
    select array_agg(a.paciente_id) from (
      select v.paciente_id, (row_number() over (order by v.paciente_id) - 1) / 2000 as grupo
      from (select distinct on (x.paciente_id) x.paciente_id, x.situacao from cadastro.acompanhamento_caso x
        order by x.paciente_id, x.versao desc) v
      where v.situacao not in ('encerrado', 'transferido')) a
    group by a.grupo
  loop
    pedem_atencao := pedem_atencao || array(select (m->>'paciente_id')::uuid
      from jsonb_array_elements(operacao.motivos_atencao_casos(lote)) m);
  end loop;
  for caso in
    select s.paciente_id, s.paciente_id = any (pedem_atencao) as agora, e.em_atencao as antes
    from (select distinct on (x.paciente_id) x.paciente_id, x.situacao from cadastro.acompanhamento_caso x
      order by x.paciente_id, x.versao desc) s
    left join operacao.aviso_aparelho_atencao e on e.paciente_id = s.paciente_id
    where s.situacao not in ('encerrado', 'transferido') or e.em_atencao
  loop
    if caso.antes is null then
      -- Primeira observação não é transição: não avisa a CM nem entra no resumo do dia.
      insert into operacao.aviso_aparelho_atencao values (caso.paciente_id, caso.agora, '-infinity');
    elsif caso.antes is distinct from caso.agora then
      update operacao.aviso_aparelho_atencao set em_atencao = caso.agora, mudou_em = clock_timestamp()
        where paciente_id = caso.paciente_id;
      if caso.agora then
        perform operacao.avisos_aparelho_enfileirar(c.usuario_id, 'caso_atencao',
          '#paciente/' || caso.paciente_id || '/visao', caso.paciente_id,
          caso.paciente_id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'))
        from cadastro.case_manager_atual(caso.paciente_id) c;
      end if;
    end if;
  end loop;
end $$;

create or replace function operacao.avisos_aparelho_reservar(p_limite integer) returns jsonb
language sql volatile security definer set search_path = '' set row_security = on as $$
  with pendentes as (
    select f.id, f.usuario_id, f.tipo, f.rota, f.paciente_id from operacao.aviso_aparelho_fila f
    where f.enviado_em is null and f.criado_em > clock_timestamp() - interval '1 day'
    order by f.id limit least(greatest(p_limite, 1), 200) for update skip locked
  ), marcados as (
    update operacao.aviso_aparelho_fila f set enviado_em = clock_timestamp()
    from pendentes p where f.id = p.id returning p.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('inscricao_id', i.id, 'endpoint', i.endpoint,
    'p256dh', i.p256dh, 'segredo', i.segredo, 'tipo', m.tipo, 'rota', m.rota) order by m.id, i.id), '[]'::jsonb)
  from marcados m
  join identidade.inscricao_aparelho i on i.usuario_id = m.usuario_id
    and cardinality(identidade.sessoes_aparelho_vigentes(i.sessoes_adicionais || i.sessao_id, i.usuario_id)) > 0
  where operacao.avisos_aparelho_ligado('{}')
    and operacao.avisos_aparelho_pode_receber(m.usuario_id, m.tipo, m.paciente_id)
$$;

select set_config('role', current_setting('ffcmapp.varias_sessoes_migrador'), true);
set local role ffcmapp_avisos_aparelho_api_owner;

create or replace function api.avisos_aparelho(
  p_sessao_id uuid, p_request_id uuid, p_acao text, p_inscricao jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  ator_auditado uuid;
  perfil text;
  erro text;
  ligado boolean;
  destino text := p_inscricao->>'endpoint';
  gravou boolean := false;
  inscrito boolean := false;
begin
  if p_request_id is null or p_acao is null or p_acao not in ('consultar', 'inscrever', 'remover')
    or (p_acao = 'consultar' and p_inscricao is not null and p_inscricao - 'endpoint' <> '{}'::jsonb)
    or (p_acao = 'inscrever' and (jsonb_typeof(p_inscricao) is distinct from 'object'
      or p_inscricao - array['endpoint', 'p256dh', 'segredo'] <> '{}'::jsonb
      or jsonb_typeof(p_inscricao->'p256dh') is distinct from 'string'
      or jsonb_typeof(p_inscricao->'segredo') is distinct from 'string'))
    or (p_acao = 'remover' and (jsonb_typeof(p_inscricao) is distinct from 'object'
      or p_inscricao - 'endpoint' <> '{}'::jsonb))
    or (p_inscricao is not null and (jsonb_typeof(p_inscricao->'endpoint') is distinct from 'string'
      or length(destino) > 1024)) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;

  <<autorizar>>
  begin
    if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
      or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true
      or not identidade.travar_sessao_local_vigente(p_sessao_id)
      or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
        and (s.not_after is null or s.not_after > clock_timestamp())) then
      erro := 'nao_autenticado'; exit autorizar;
    end if;
    select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo;
    -- Desligar é permitido à sessão vigente da própria conta; ligar exige perfil que recebe algo.
    if perfil is null or (p_acao = 'inscrever' and not identidade.sessao_aparelho_vigente(p_sessao_id, ator)) then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    ligado := operacao.avisos_aparelho_ligado('{}');
    if p_acao = 'inscrever' then
      if not ligado then erro := 'nao_encontrado'; exit autorizar; end if;
      perform identidade.inscricao_aparelho_liberar(destino, ator);
      insert into identidade.inscricao_aparelho (usuario_id, sessao_id, endpoint, p256dh, segredo)
        values (ator, p_sessao_id, destino, p_inscricao->>'p256dh', p_inscricao->>'segredo')
        on conflict (endpoint) do update set sessao_id = excluded.sessao_id, p256dh = excluded.p256dh,
          segredo = excluded.segredo,
          sessoes_adicionais = identidade.sessoes_aparelho_vigentes(
            inscricao_aparelho.sessoes_adicionais || inscricao_aparelho.sessao_id, ator
          )
          where inscricao_aparelho.usuario_id = excluded.usuario_id;
      -- Até 10 aparelhos por pessoa: o mais antigo sai.
      delete from identidade.inscricao_aparelho where id in (
        select i.id from identidade.inscricao_aparelho i where i.usuario_id = ator
        order by i.criado_em desc, i.id offset 10);
      gravou := true;
    elsif p_acao = 'remover' then
      delete from identidade.inscricao_aparelho i where i.usuario_id = ator and i.endpoint = destino;
      gravou := found;
    end if;
    -- Mesma conta, sessão nova, mesmo aparelho (o endpoint prova o aparelho): a inscrição passa
    -- a valer pela sessão atual. Sem isso, a tela diria "ligado" e a reserva não entregaria.
    if p_acao = 'consultar' and destino is not null
      and identidade.sessao_aparelho_vigente(p_sessao_id, ator) then
      update identidade.inscricao_aparelho i set sessao_id = p_sessao_id,
        sessoes_adicionais = identidade.sessoes_aparelho_vigentes(i.sessoes_adicionais || i.sessao_id, ator)
        where i.usuario_id = ator and i.endpoint = destino and i.sessao_id <> p_sessao_id;
      gravou := found;
    end if;
    inscrito := destino is not null and exists (select 1 from identidade.inscricao_aparelho i
      where i.usuario_id = ator and i.endpoint = destino);
    if not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())) then
      if gravou then raise insufficient_privilege; end if;
      erro := 'nao_autenticado';
    end if;
  exception when check_violation then
    erro := 'entrada_invalida';
  end autorizar;

  if gravou or erro is not null then
    select id into ator_auditado from public.usuario where id = ator;
    insert into auditoria.evento
      (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
        'api.avisos_aparelho', 'usuario', null,
        case when erro is null then 'permitido' else 'negado' end, p_request_id);
  end if;
  if erro is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', erro)); end if;
  return jsonb_build_object('ativo', ligado and perfil in ('familia', 'profissional', 'administrador'),
    'inscrito', inscrito);
end $$;

select set_config('role', current_setting('ffcmapp.varias_sessoes_migrador'), true);
revoke create on schema api, identidade from ffcmapp_auth_nativo_owner;
revoke create on schema api from ffcmapp_avisos_aparelho_api_owner;
revoke create on schema operacao from ffcmapp_avisos_aparelho_owner;
do $$ begin
  if not (select tinha_create from varias_sessoes_privilegios) then
    revoke create on schema identidade from ffcmapp_acessos_owner;
  end if;
  if not (select tinha_set from varias_sessoes_privilegios) then
    revoke ffcmapp_acessos_owner from current_user granted by current_user;
  end if;
end $$;
revoke ffcmapp_auth_nativo_owner, ffcmapp_avisos_aparelho_api_owner, ffcmapp_avisos_aparelho_owner
  from current_user granted by current_user;
commit;
