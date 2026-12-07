-- Decisão do dono (07/12/2026, confirmada pela coordenação): o pedido de remarcação da família
-- que chega ao início do compromisso ainda aberto expira SEM RESPOSTA da equipe.
--   * Estado novo `sem_resposta` (o `expirado` de sempre continua sendo "a equipe mudou o
--     compromisso depois do pedido"). A varredura `operacao.remarcacoes_expirar()` roda pelo
--     pg_cron na cadência da varredura do #301 (migration seguinte, 20261215450100).
--   * Só quem pediu recebe o aviso: no sino (tipo `remarcacao_expirada`) e no aparelho (mesmo
--     tipo, texto "Seu pedido de remarcação expirou sem resposta", sem nome), e só enquanto tiver
--     perfil Família ativo e vínculo vigente com o caso (`avisos_aparelho_pode_receber`).
--   * Quem gere o caso (CM titular, substituto vigente, Administradora) vê na fila de
--     remarcações da Agenda os que expiraram sem resposta nos últimos 7 dias. Sem aviso extra.
--
-- Reversão: cron.unschedule('ffcm-remarcacao-sem-resposta'); drop do trigger
-- `avisos_aparelho_remarcacao` e das funções `operacao.remarcacoes_expirar()`,
-- `operacao.remarcacoes_sem_resposta_familia(uuid)`, `operacao.avisos_aparelho_remarcacao()`;
-- `operacao.remarcacoes_listar`, `operacao.avisos_aparelho_perfil`, `api.origens_avisos_familia`
-- e `api.avisos_familia` voltam aos corpos de 20261209100000, 20261215300000 e 20261213200000;
-- pedidos `sem_resposta` viram `expirado` antes de restaurar as checks. Preparação local.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.remarcacao_sem_resposta_migrador', current_user, true);

-- Estado novo, com as mesmas regras de "expirado": sem decisor, sem motivo, sem versão nova.
alter table cadastro.pedido_remarcacao drop constraint pedido_remarcacao_estado_check;
alter table cadastro.pedido_remarcacao add constraint pedido_remarcacao_estado_check
  check (estado in ('aberto', 'aceito', 'recusado', 'expirado', 'sem_resposta'));
alter table cadastro.pedido_remarcacao add constraint pedido_remarcacao_sem_resposta_chk
  check (estado <> 'sem_resposta' or decidido_por_usuario_id is null);
create index pedido_remarcacao_sem_resposta_idx on cadastro.pedido_remarcacao (decidido_em)
  where estado = 'sem_resposta';

drop policy compromissos_pedido_decidir on cadastro.pedido_remarcacao;
create policy compromissos_pedido_decidir on cadastro.pedido_remarcacao for update
  to ffcmapp_compromissos_caso_owner using (estado = 'aberto')
  with check ((estado in ('expirado', 'sem_resposta') and decidido_por_usuario_id is null)
    or decidido_por_usuario_id = (select auth_privado.uid()));

-- Fila de avisos no aparelho: tipo novo.
alter table operacao.aviso_aparelho_fila drop constraint aviso_aparelho_fila_tipo_check;
alter table operacao.aviso_aparelho_fila add constraint aviso_aparelho_fila_tipo_check
  check (tipo in ('equipe_respondeu', 'relatorio_mes', 'compromisso_confirmado', 'compromisso_remarcado',
    'remarcacao_expirada', 'familia_relatou', 'caso_atencao', 'tarefa_atribuida', 'turno_aberto',
    'resumo_atencao'));

-- Sino da família: tipo novo na marca de leitura.
alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check
  check (tipo in ('passagem_sem_ciencia', 'pendencia_operacional', 'sinal_atencao_operacional',
    'relato_em_atencao', 'retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado',
    'relatorio_mensal', 'remarcacao_expirada'));
drop policy avisos_familia_leitura on cadastro.aviso_leitura;
drop policy avisos_familia_marcar on cadastro.aviso_leitura;
create policy avisos_familia_leitura on cadastro.aviso_leitura for select to ffcmapp_portal_familia_owner
  using (usuario_id = (select auth_privado.uid())
    and tipo in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado', 'relatorio_mensal',
      'remarcacao_expirada')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null));
create policy avisos_familia_marcar on cadastro.aviso_leitura for insert to ffcmapp_portal_familia_owner
  with check (usuario_id = (select auth_privado.uid())
    and tipo in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado', 'relatorio_mensal',
      'remarcacao_expirada')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null)
    and exists (select 1 from public.usuario u where u.id = aviso_leitura.usuario_id
      and u.ativo and u.perfil = 'familia'));

-- Donos temporários (mesmo padrão das fatias anteriores, inclusive sem SUPERUSER).
do $$
declare dono text; concedidos text[] := '{}';
begin
  foreach dono in array array['ffcmapp_compromissos_caso_owner', 'ffcmapp_avisos_aparelho_owner',
      'ffcmapp_portal_familia_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      if exists (select 1 from pg_auth_members m where m.roleid = dono::regrole
          and m.member = current_user::regrole and m.grantor = current_user::regrole) then
        raise exception 'MEMBERSHIP_REMARCACAO_PREEXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.remarcacao_sem_resposta_temporarios', concedidos::text, true);
end $$;
grant create on schema operacao to ffcmapp_compromissos_caso_owner, ffcmapp_avisos_aparelho_owner;
grant create on schema api to ffcmapp_portal_familia_owner;

set local role ffcmapp_compromissos_caso_owner;

-- Varredura: pedido aberto cujo compromisso (a versão pedida) já começou. A versão pedida é a
-- vigente: alterar o compromisso já tira o pedido de "aberto" (vira `expirado`).
create function operacao.remarcacoes_expirar() returns integer
language plpgsql volatile security definer set search_path = '' set row_security = on as $$
declare candidato record; total integer := 0;
begin
  for candidato in
    select r.id, r.compromisso_id from cadastro.pedido_remarcacao r
    join cadastro.compromisso_caso_versao v on v.compromisso_id = r.compromisso_id and v.versao = r.versao_compromisso
    where r.estado = 'aberto' and v.inicio <= clock_timestamp()
    order by r.id
  loop
    -- Mesma trava de quem grava, decide ou pede (J5): ocupada, fica para a próxima rodada; com
    -- ela, a decisão do CM que vier depois relê o pedido já fechado e devolve `conflito`.
    if pg_try_advisory_xact_lock(hashtextextended('ffcm.compromisso:' || candidato.compromisso_id::text, 0)) then
      update cadastro.pedido_remarcacao set estado = 'sem_resposta', decidido_em = clock_timestamp()
        where id = candidato.id and estado = 'aberto';
      if found then total := total + 1; end if;
    end if;
  end loop;
  return total;
end $$;

-- Origem do sino: só os pedidos da própria pessoa (quem pediu), no caso, nos últimos 30 dias.
create function operacao.remarcacoes_sem_resposta_familia(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language sql stable security definer set search_path = '' set row_security = on as $$
  select r.id, 1, r.decidido_em
  from cadastro.pedido_remarcacao r
  where operacao.compromisso_ativo(true) and r.paciente_id = p_caso and r.estado = 'sem_resposta'
    and r.solicitante_usuario_id = (select auth_privado.uid())
    and r.decidido_em > statement_timestamp() - interval '30 days'
$$;

-- Fila de quem gere o caso: abertos (como antes) e os que expiraram sem resposta em 7 dias.
create or replace function operacao.remarcacoes_listar(p_ator uuid, p_perfil text, e jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare itens jsonb; expirados jsonb; casos uuid[]; vencidos_casos uuid[];
begin
  if e - array['acao', 'request_id', 'atestado'] <> '{}'::jsonb then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  with abertos as materialized (
    select r.*, v.inicio, v.fim, v.tipo
    from cadastro.pedido_remarcacao r
    join cadastro.compromisso_caso_versao v on v.compromisso_id = r.compromisso_id and v.versao = r.versao_compromisso
    where r.estado = 'aberto' and v.inicio > statement_timestamp()
      and operacao.compromisso_gere(p_ator, p_perfil, r.paciente_id)
    order by v.inicio, r.id
    limit 100
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'compromisso_id', a.compromisso_id, 'paciente_id', a.paciente_id,
      'versao_compromisso', a.versao_compromisso, 'inicio', a.inicio, 'fim', a.fim, 'tipo', a.tipo,
      'sugestao_inicio', a.sugestao_inicio, 'motivo', a.motivo_cifrado, 'criado_em', a.criado_em
    ) order by a.inicio, a.id), '[]'::jsonb), coalesce(array_agg(distinct a.paciente_id), '{}')
  into itens, casos from abertos a;
  with vencidos as materialized (
    select r.id, r.compromisso_id, r.paciente_id, r.criado_em, r.decidido_em, v.inicio, v.tipo
    from cadastro.pedido_remarcacao r
    join cadastro.compromisso_caso_versao v on v.compromisso_id = r.compromisso_id and v.versao = r.versao_compromisso
    where r.estado = 'sem_resposta' and r.decidido_em > statement_timestamp() - interval '7 days'
      and operacao.compromisso_gere(p_ator, p_perfil, r.paciente_id)
    order by r.decidido_em desc, r.id
    limit 50
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'compromisso_id', x.compromisso_id, 'paciente_id', x.paciente_id, 'inicio', x.inicio,
      'tipo', x.tipo, 'criado_em', x.criado_em, 'expirado_em', x.decidido_em
    ) order by x.decidido_em desc, x.id), '[]'::jsonb), coalesce(array_agg(distinct x.paciente_id), '{}')
  into expirados, vencidos_casos from vencidos x;
  casos := array(select distinct c from unnest(casos || vencidos_casos) c);
  return jsonb_build_object('itens', itens, 'expirados', expirados,
    'pacientes', operacao.compromissos_pacientes(casos));
end $$;

revoke all on function operacao.remarcacoes_expirar(), operacao.remarcacoes_sem_resposta_familia(uuid)
  from public, anon, authenticated, service_role;
grant execute on function operacao.remarcacoes_sem_resposta_familia(uuid) to ffcmapp_portal_familia_owner;
do $$ begin
  execute format('grant execute on function operacao.remarcacoes_expirar() to %I',
    current_setting('ffcmapp.remarcacao_sem_resposta_migrador'));
end $$;

select set_config('role', current_setting('ffcmapp.remarcacao_sem_resposta_migrador'), true);
set local role ffcmapp_avisos_aparelho_owner;

create or replace function operacao.avisos_aparelho_perfil(p_tipo text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_tipo in ('equipe_respondeu', 'relatorio_mes', 'compromisso_confirmado', 'compromisso_remarcado',
      'remarcacao_expirada') then 'familia'
    when p_tipo in ('familia_relatou', 'caso_atencao', 'tarefa_atribuida', 'turno_aberto') then 'profissional'
    when p_tipo = 'resumo_atencao' then 'administrador'
  end
$$;

-- Pedido expirou sem resposta: aviso só a quem pediu (a regra de perfil e vínculo fica em
-- `avisos_aparelho_enfileirar`). Lê só a linha nova; a chave é o pedido (um aviso por pedido).
create function operacao.avisos_aparelho_remarcacao() returns trigger
language plpgsql security definer set search_path = '' set row_security = on as $$
begin
  if new.estado = 'sem_resposta' and old.estado = 'aberto'
    and operacao.avisos_aparelho_ligado(array['ffcm.agenda_caso.ativo', 'ffcm.portal_familia.ativo']) then
    perform operacao.avisos_aparelho_enfileirar(new.solicitante_usuario_id, 'remarcacao_expirada',
      '#paciente/' || new.paciente_id || '/agenda-familiar/' || new.compromisso_id, new.paciente_id,
      new.id::text);
  end if;
  return null;
exception when others then
  -- O aviso nunca desfaz a expiração. Só o código do erro vai ao log.
  raise warning 'AVISOS_APARELHO_REMARCACAO %', sqlstate;
  return null;
end $$;
revoke all on function operacao.avisos_aparelho_remarcacao() from public, anon, authenticated, service_role;
do $$ begin
  execute format('grant execute on function operacao.avisos_aparelho_remarcacao() to %I',
    current_setting('ffcmapp.remarcacao_sem_resposta_migrador'));
end $$;

select set_config('role', current_setting('ffcmapp.remarcacao_sem_resposta_migrador'), true);
set local role ffcmapp_portal_familia_owner;

create or replace function api.origens_avisos_familia(p_caso uuid, p_fontes text[])
returns table (tipo text, origem_id uuid, versao integer, instante timestamptz)
language sql stable security invoker set search_path = '' as $$
  select 'documento_publicado', v.documento_id, v.versao, v.criado_em
  from (
    select distinct on (x.documento_id) x.documento_id, x.versao, x.audiencia, x.estado, x.criado_em
    from cadastro.documento_caso_versao x
    where x.paciente_id = p_caso and 'ffcm.documentos.ativo' = any(p_fontes)
    order by x.documento_id, x.versao desc
  ) v
  where v.audiencia = 'equipe_e_familia' and v.estado = 'disponivel'
  union all
  select 'retorno_relato', r.id, v.versao, v.criado_em
  from cadastro.diario_registro r
  cross join lateral (
    select x.versao, x.audiencia, x.estado, x.responde_registro_id, x.criado_em
    from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
    order by x.versao desc limit 1
  ) v
  join cadastro.diario_registro original on original.id = v.responde_registro_id
    and original.paciente_id = p_caso and original.tipo = 'relato_familiar'
    and original.autor_usuario_id = (select auth_privado.uid())
  where r.paciente_id = p_caso and r.tipo = 'evolucao_profissional'
    and 'ffcm.diario.ativo' = any(p_fontes)
    and v.estado in ('publicado', 'retificado') and v.audiencia = 'equipe_e_familia'
  union all
  select 'plano_revisado', r.origem_id, r.versao, r.instante
  from api.origens_avisos_plano_familia(p_caso) r
  where 'ffcm.plano.ativo' = any(p_fontes)
  union all
  select 'compromisso', r.origem_id, r.versao, r.instante
  from api.origens_avisos_compromisso_familia(p_caso) r
  union all
  select 'relatorio_mensal', r.origem_id, r.versao, r.instante
  from api.origens_avisos_relatorio_familia(p_caso) r
  where 'ffcm.relatorio_mensal.ativo' = any(p_fontes)
  union all
  select 'remarcacao_expirada', r.origem_id, r.versao, r.instante
  from operacao.remarcacoes_sem_resposta_familia(p_caso) r;
$$;

create or replace function api.avisos_familia(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid,
  p_tipo text default null, p_origem_id uuid default null, p_versao integer default null,
  p_antes_instante timestamptz default null, p_antes_tipo text default null, p_antes_origem_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  tipos constant text[] := array['retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado',
    'relatorio_mensal', 'remarcacao_expirada'];
  ator uuid := auth_privado.uid();
  ator_auditado uuid;
  perfil text;
  sessao jsonb;
  fontes text[];
  erro text;
  resposta jsonb;
  gravar boolean := p_tipo is not null;
  gravou boolean := false;
  pode_marcar boolean;
  acao text := case when gravar then 'api.marcar_aviso_familia_lido' else 'api.listar_avisos_familia' end;
begin
  if p_request_id is null or p_paciente_id is null
    or (not gravar and (p_origem_id is not null or p_versao is not null))
    or (gravar and (p_tipo <> all(tipos) or p_origem_id is null or p_versao is null or p_versao < 1))
    or (p_antes_instante is null and (p_antes_tipo is not null or p_antes_origem_id is not null))
    or (p_antes_instante is not null and (not isfinite(p_antes_instante) or p_antes_tipo is null
      or p_antes_tipo <> all(tipos) or p_antes_origem_id is null)) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;

  select array_agg(chave) into fontes from identidade.configuracao_sistema where valor = 'true'::jsonb;
  if not coalesce('ffcm.portal_familia.ativo' = any(fontes), false) then
    return '{"erro":{"codigo":"nao_encontrado"}}';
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
    perform 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
      and a.usuario_id = ator and a.revogada_em is null for share;
    if not found then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    sessao := api.consultar_sessao_nativa(gen_random_uuid());
    if sessao is null then
      sessao := api.consultar_sessao_familiar_nativa(gen_random_uuid());
    end if;
    if sessao->>'session_id' is distinct from p_sessao_id::text
      or sessao#>>'{usuario,id}' is distinct from ator::text
      or sessao#>>'{usuario,perfil}' is distinct from 'familia' then
      erro := 'nao_autenticado';
    end if;
  end autorizar;

  if erro is null then
    -- A autorização da origem, a marca e a página usam o mesmo snapshot.
    with origens as materialized (
      select * from api.origens_avisos_familia(p_paciente_id, fontes)
    ), alvo as (
      select * from origens where gravar and tipo = p_tipo
        and origem_id = p_origem_id and versao = p_versao
    ), marca as (
      insert into cadastro.aviso_leitura (usuario_id, tipo, chave_origem, paciente_id)
        select ator, tipo, origem_id::text || ':' || versao::text, p_paciente_id from alvo
        on conflict (usuario_id, tipo, chave_origem) do nothing
        returning 1
    ), marcados as (
      select a.*, l.usuario_id is not null
        or coalesce((a.tipo, a.origem_id, a.versao) = (p_tipo, p_origem_id, p_versao), false) as lido
      from origens a
      left join cadastro.aviso_leitura l on l.usuario_id = ator and l.paciente_id = p_paciente_id
        and l.tipo = a.tipo and l.chave_origem = a.origem_id::text || ':' || a.versao::text
    ), pagina as (
      select m.*, row_number() over (order by instante desc, tipo desc, origem_id desc) as posicao
      from marcados m
      where p_antes_instante is null
        or (instante, tipo, origem_id) < (p_antes_instante, p_antes_tipo, p_antes_origem_id)
      order by instante desc, tipo desc, origem_id desc limit 51
    )
    select jsonb_build_object(
      'itens', coalesce(jsonb_agg(to_jsonb(pagina) - 'posicao' order by posicao)
        filter (where posicao <= 50), '[]'::jsonb),
      'nao_lidos', (select count(*) from marcados where not lido),
      'proximo_cursor', (select jsonb_build_object('instante', instante, 'tipo', tipo, 'origem_id', origem_id)
        from pagina where posicao = 50 and exists (select 1 from pagina where posicao = 51))
    ), exists(select 1 from marca), exists(select 1 from alvo)
    into resposta, gravou, pode_marcar from pagina;

    if gravar and not pode_marcar then erro := 'sem_permissao'; end if;

    -- A expiração natural não depende da trava de revogação. Uma escrita vencida reverte.
    if not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())) then
      if gravou then raise insufficient_privilege; end if;
      erro := 'nao_autenticado';
    end if;
  end if;

  if not gravar or gravou or erro is not null then
    select id into ator_auditado from public.usuario where id = ator;
    insert into auditoria.evento
      (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
        acao, 'paciente', case when erro is null then p_paciente_id end,
        case when erro is null then 'permitido' else 'negado' end, p_request_id);
  end if;
  if erro is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', erro)); end if;
  return resposta;
end $$;

select set_config('role', current_setting('ffcmapp.remarcacao_sem_resposta_migrador'), true);
create trigger avisos_aparelho_remarcacao after update of estado on cadastro.pedido_remarcacao
  for each row execute function operacao.avisos_aparelho_remarcacao();

revoke create on schema operacao from ffcmapp_compromissos_caso_owner, ffcmapp_avisos_aparelho_owner;
revoke create on schema api from ffcmapp_portal_familia_owner;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.remarcacao_sem_resposta_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
