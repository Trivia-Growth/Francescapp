-- J13 (FR-111): tour de primeiro acesso, lembrado por pessoa no servidor.
--
-- A marca vive em `identidade.preferencia_usuario`, uma linha por pessoa e por tour, para o tour
-- não reaparecer em outro aparelho. O servidor decide qual tour é da pessoa (o cliente nunca
-- escolhe): administrador, financeiro e família seguem o perfil da conta; quem tem perfil
-- profissional e é responsável vigente por algum caso ativo recebe o tour do Case Manager. A
-- primeira marca vale: concluir ou pular grava uma vez e nunca é sobrescrita. Reabrir em "Como
-- funciona" não grava nada. Nenhum dado de caso, nome ou conteúdo clínico entra aqui.
--
-- Reversão: drop de `api.tour_primeiro_acesso`, da tabela, das policies e do papel; a auditoria já
-- gravada fica preservada.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.tour_migrador', current_user, true);

-- Interruptor administrado: o tour nasce desligado, para ninguém ver um modal no deploy. A
-- Administradora o liga em Configuração quando decidir. Sem ele ligado, nada é lido nem gravado.
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (gen_random_uuid(), 'ffcm.tour.ativo', 'false'::jsonb, 'booleano',
  'Tour de primeiro acesso',
  'Mostra, no primeiro acesso de cada pessoa, um tour curto com a primeira ação do perfil. Quem pula ou conclui não o vê de novo, e pode rever em "Como funciona".',
  'administracao')
on conflict (chave) do nothing;

create role ffcmapp_tour_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_tour_owner to current_user with inherit false, set true granted by current_user;
grant usage on schema api, auth_privado, auditoria, bloqueios_auth, cadastro, identidade, public
  to ffcmapp_tour_owner;
grant create on schema api to ffcmapp_tour_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(),
  bloqueios_auth.travar(uuid,uuid) to ffcmapp_tour_owner;

create table identidade.preferencia_usuario (
  usuario_id uuid not null references public.usuario (id) on delete no action,
  chave text not null check (chave in ('tour.administrador', 'tour.case_manager',
    'tour.profissional', 'tour.financeiro', 'tour.familia')),
  valor text not null check (valor in ('concluido', 'pulado')),
  atualizado_em timestamptz not null default clock_timestamp() check (isfinite(atualizado_em)),
  primary key (usuario_id, chave)
);
alter table identidade.preferencia_usuario enable row level security;
revoke all on identidade.preferencia_usuario from public, anon, authenticated, service_role;
grant select, insert (usuario_id, chave, valor) on identidade.preferencia_usuario to ffcmapp_tour_owner;

grant select (id, ativo, perfil) on public.usuario to ffcmapp_tour_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_tour_owner;
create policy tour_interruptor on identidade.configuracao_sistema for select to ffcmapp_tour_owner
  using (chave = 'ffcm.tour.ativo');
grant select (paciente_id, versao, situacao, responsavel_usuario_id) on cadastro.acompanhamento_caso
  to ffcmapp_tour_owner;
grant insert (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_tour_owner;

create policy tour_usuario on public.usuario for select to ffcmapp_tour_owner
  using (id = (select auth_privado.uid()));
create policy tour_preferencia_leitura on identidade.preferencia_usuario for select to ffcmapp_tour_owner
  using (usuario_id = (select auth_privado.uid()));
create policy tour_preferencia_marca on identidade.preferencia_usuario for insert to ffcmapp_tour_owner
  with check (usuario_id = (select auth_privado.uid()) and exists (
    select 1 from public.usuario u where u.id = usuario_id and u.ativo));
-- A responsabilidade vigente exige ver a última versão de cada caso, não só as próprias linhas.
create policy tour_responsavel on cadastro.acompanhamento_caso for select to ffcmapp_tour_owner using (true);
create policy tour_auditoria on auditoria.evento for insert to ffcmapp_tour_owner
  with check (tipo_objeto = 'usuario' and acao = 'api.tour_primeiro_acesso'
    and ((ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null)
      or (ator_usuario_id is null and operador_restrito = 'sistema.auth_nativo' and resultado = 'negado')));

set local role ffcmapp_tour_owner;

create function api.tour_primeiro_acesso(
  p_sessao_id uuid, p_request_id uuid, p_acao text default null
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  ator_auditado uuid;
  perfil text;
  tour text;
  estado text;
  erro text;
  ligado boolean;
  gravar boolean := p_acao is not null;
  gravou boolean := false;
begin
  if p_request_id is null or (gravar and p_acao not in ('concluir', 'pular')) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;

  <<autorizar>>
  begin
    if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
      or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true
      or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
        and (s.not_after is null or s.not_after > clock_timestamp())) then
      erro := 'nao_autenticado'; exit autorizar;
    end if;
    select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo;
    if perfil is null then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    tour := case perfil
      when 'administrador' then 'tour.administrador'
      when 'financeiro' then 'tour.financeiro'
      when 'familia' then 'tour.familia'
      when 'profissional' then case when exists (
        select 1 from cadastro.acompanhamento_caso a
        where a.responsavel_usuario_id = ator
          and a.situacao not in ('encerrado', 'transferido')
          and a.versao = (select max(b.versao) from cadastro.acompanhamento_caso b
            where b.paciente_id = a.paciente_id)
      ) then 'tour.case_manager' else 'tour.profissional' end
    end;
    if tour is null then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    select (c.valor = 'true'::jsonb) into ligado from identidade.configuracao_sistema c
      where c.chave = 'ffcm.tour.ativo';
    ligado := coalesce(ligado, false);
    if gravar and not ligado then
      erro := 'nao_encontrado'; exit autorizar;
    end if;
    if gravar then
      insert into identidade.preferencia_usuario (usuario_id, chave, valor)
        values (ator, tour, case p_acao when 'concluir' then 'concluido' else 'pulado' end)
        on conflict (usuario_id, chave) do nothing;
      gravou := found;
    end if;
    select p.valor into estado from identidade.preferencia_usuario p
      where p.usuario_id = ator and p.chave = tour;
    -- A expiração natural não depende da trava de revogação: escrita vencida reverte.
    if not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())) then
      if gravou then raise insufficient_privilege; end if;
      erro := 'nao_autenticado';
    end if;
  end autorizar;

  if gravou or erro is not null then
    select id into ator_auditado from public.usuario where id = ator;
    insert into auditoria.evento
      (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
        'api.tour_primeiro_acesso', 'usuario', null,
        case when erro is null then 'permitido' else 'negado' end, p_request_id);
  end if;
  if erro is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', erro)); end if;
  return jsonb_build_object('ativo', ligado, 'tour', substr(tour, 6), 'estado', estado);
end $$;

revoke all on function api.tour_primeiro_acesso(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function api.tour_primeiro_acesso(uuid, uuid, text) to authenticated;

select set_config('role', current_setting('ffcmapp.tour_migrador'), true);
revoke create on schema api from ffcmapp_tour_owner;
revoke ffcmapp_tour_owner from current_user granted by current_user;
commit;
