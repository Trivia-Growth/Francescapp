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
grant ffcmapp_auth_nativo_owner, ffcmapp_avisos_aparelho_api_owner to current_user
  with inherit false, set true granted by current_user;
grant create on schema api, identidade to ffcmapp_auth_nativo_owner;
grant create on schema api to ffcmapp_avisos_aparelho_api_owner;

set local role ffcmapp_auth_nativo_owner;
create function identidade.travar_sessao_local_vigente(p_sessao uuid) returns boolean
language plpgsql security definer set search_path = '' set row_security = on as $$
begin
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
    if perfil is null or (p_acao = 'inscrever' and perfil not in ('familia', 'profissional', 'administrador')) then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    ligado := operacao.avisos_aparelho_ligado('{}');
    if p_acao = 'inscrever' then
      if not ligado then erro := 'nao_encontrado'; exit autorizar; end if;
      perform identidade.inscricao_aparelho_liberar(destino, ator);
      insert into identidade.inscricao_aparelho (usuario_id, sessao_id, endpoint, p256dh, segredo)
        values (ator, p_sessao_id, destino, p_inscricao->>'p256dh', p_inscricao->>'segredo')
        on conflict (endpoint) do update set sessao_id = excluded.sessao_id, p256dh = excluded.p256dh,
          segredo = excluded.segredo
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
    if p_acao = 'consultar' and destino is not null then
      update identidade.inscricao_aparelho i set sessao_id = p_sessao_id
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
revoke ffcmapp_auth_nativo_owner, ffcmapp_avisos_aparelho_api_owner from current_user granted by current_user;
commit;
