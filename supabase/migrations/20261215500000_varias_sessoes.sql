-- Várias sessões por conta (decisão do dono de 07/12/2026, change `varias-sessoes`).
--
-- O banco já aceitava mais de uma sessão vigente por conta: cada admissão grava a sua linha em
-- identidade.sessao e nenhuma regra encerra as outras. A "sessão única" vinha do navegador (os
-- cookies das outras abas eram expirados a cada entrada, em auth-nativo/cliente.ts). Esta
-- migration acrescenta só o teto que impede o acúmulo:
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
-- Reversão: `drop trigger sessao_limite_ativas on identidade.sessao`, drop da função, das
-- policies `sessao_limite_*` e `auditoria_sessao_excedente`, e do papel. Sessões já encerradas
-- pelo teto continuam encerradas (a pessoa entra de novo) e os eventos continuam válidos.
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
commit;
