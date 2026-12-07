-- Tarefas atribuídas por conta · decisões do dono de 06/12/2026 (revisão) e da coordenação.
--
-- 1. O responsável da tarefa passa a ser uma CONTA da equipe com vínculo vigente ao caso
--    (profissional; a Administradora só se tiver vínculo; Família e Financeiro nunca), escolhida
--    pelo CM responsável vigente (titular ou substituto, com vínculo) ou pela Administradora —
--    o gate único `cadastro.gere_caso`. Quem não gere o caso continua criando e editando o
--    conteúdo da tarefa como hoje, mas não escolhe nem troca o responsável.
-- 2. A atribuição vive em `cadastro.tarefa_atribuicao`, append-only e versionada por tarefa, e não
--    numa coluna da versão: o conteúdo da tarefa é cifrado com AAD amarrado a registro e versão, e
--    trocar o responsável não pode exigir recifrar. Tarefas antigas mantêm o responsável em texto
--    dentro do conteúdo cifrado, intocado; esta migration não lê nem reescreve conteúdo algum.
-- 3. Responsável que perde o vínculo: a atribuição fica (histórico), a leitura do caso marca
--    `com_acesso = false` para o CM reatribuir, e a tarefa sai de "Minhas tarefas" dele.
-- 4. A Administradora passa a LER as tarefas de qualquer caso (como a D5), com a leitura auditada
--    pelo mesmo evento `permitido` da listagem; gravar conteúdo continua só da profissional com
--    vínculo. Remendo por âncora única em `api.tarefa_cuidado_operacao_privada` e no bloco de
--    tarefas da tela agregada da ficha (`operacao.tela_ficha_bloco`), que acompanha a rota.
--
-- Operações de `api.tarefa_atribuicao` (admissão por `operacao.central_admitir`, atestado e
-- sessão; recusa e aceite auditados):
--   consultar(paciente_id): atribuições vigentes do caso, `pode_atribuir` e, para quem gere o
--     caso, as contas elegíveis. Profissional com vínculo vigente ou Administradora.
--   atribuir(paciente_id, tarefa_id, id, versao, responsavel_usuario_id): só quem gere o caso.
--   minhas(): tarefas atribuídas ao próprio profissional nos casos com vínculo vigente.
-- Rollback em supabase/drafts/20261214800000_tarefa_atribuicao_rollback.sql.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.tarefa_atribuicao_migrador', current_user, true);

-- 1. Tabela -------------------------------------------------------------------------------
create table cadastro.tarefa_atribuicao (
  id uuid not null unique,
  tarefa_id uuid not null references cadastro.tarefa_cuidado(id),
  paciente_id uuid not null references cadastro.paciente(id),
  versao integer not null check (versao > 0),
  responsavel_usuario_id uuid not null references public.usuario(id),
  ator_usuario_id uuid not null references public.usuario(id),
  atribuida_em timestamptz not null default statement_timestamp(),
  auditoria_id uuid not null references auditoria.evento(id),
  primary key (tarefa_id, versao)
);
create index tarefa_atribuicao_responsavel_idx on cadastro.tarefa_atribuicao (responsavel_usuario_id);
create index tarefa_atribuicao_paciente_idx on cadastro.tarefa_atribuicao (paciente_id);
alter table cadastro.tarefa_atribuicao enable row level security;
alter table cadastro.tarefa_atribuicao force row level security;
revoke all on cadastro.tarefa_atribuicao from public, anon, authenticated, service_role;

create function cadastro.tarefa_atribuicao_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '42501', message = 'TAREFA_ATRIBUICAO_IMUTAVEL';
end $$;
revoke all on function cadastro.tarefa_atribuicao_imutavel() from public, anon, authenticated, service_role;
create trigger tarefa_atribuicao_imutavel before update or delete on cadastro.tarefa_atribuicao
  for each row execute function cadastro.tarefa_atribuicao_imutavel();
create trigger tarefa_atribuicao_imutavel_truncate before truncate on cadastro.tarefa_atribuicao
  for each statement execute function cadastro.tarefa_atribuicao_imutavel();

-- Alcance de leitura do caso: Administradora ativa ou conta com vínculo vigente.
create function cadastro.alcanca_tarefas_caso(p_usuario uuid, p_paciente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_usuario is not null and p_paciente is not null and exists (
    select 1 from public.usuario u
    where u.id = p_usuario and u.ativo and (
      u.perfil = 'administrador'
      or (u.perfil = 'profissional' and exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = p_paciente and a.usuario_id = p_usuario and a.revogada_em is null))))
$$;
revoke all on function cadastro.alcanca_tarefas_caso(uuid, uuid) from public, anon, authenticated, service_role;

-- 2. Owner dedicado -----------------------------------------------------------------------
create role ffcmapp_tarefa_atribuicao_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_tarefa_atribuicao_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_tarefa_atribuicao_owner;
grant usage on schema auth_privado, operacao, cadastro, auditoria, identidade, public to ffcmapp_tarefa_atribuicao_owner;
grant execute on function auth_privado.uid(), cadastro.gere_caso(uuid, uuid),
  cadastro.alcanca_tarefas_caso(uuid, uuid) to ffcmapp_tarefa_atribuicao_owner;
grant select, insert on cadastro.tarefa_atribuicao to ffcmapp_tarefa_atribuicao_owner;
grant select (id, paciente_id) on cadastro.tarefa_cuidado to ffcmapp_tarefa_atribuicao_owner;
grant select (id), update (id) on cadastro.paciente to ffcmapp_tarefa_atribuicao_owner;
grant select (paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_tarefa_atribuicao_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_tarefa_atribuicao_owner;
grant select (id, usuario_id, email_cifrado, estado) on identidade.concessao_equipe to ffcmapp_tarefa_atribuicao_owner;
grant select (operacao_id, usuario_id, nome_cifrado, estado) on identidade.acesso_gerenciado
  to ffcmapp_tarefa_atribuicao_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
  on auditoria.evento to ffcmapp_tarefa_atribuicao_owner;

-- O papel não inicia sessão; a função confere admissão e alçada antes de cada leitura.
create policy atribuicao_paciente on cadastro.paciente for select to ffcmapp_tarefa_atribuicao_owner
  using (cadastro.alcanca_tarefas_caso((select auth_privado.uid()), id));
create policy atribuicao_paciente_trava on cadastro.paciente for update to ffcmapp_tarefa_atribuicao_owner
  using (true) with check (false);
create policy atribuicao_tarefa on cadastro.tarefa_cuidado for select to ffcmapp_tarefa_atribuicao_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy atribuicao_acesso on cadastro.acesso_paciente for select to ffcmapp_tarefa_atribuicao_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy atribuicao_acesso_trava on cadastro.acesso_paciente for update to ffcmapp_tarefa_atribuicao_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id)) with check (false);
create policy atribuicao_usuario on public.usuario for select to ffcmapp_tarefa_atribuicao_owner
  using (perfil in ('profissional', 'administrador'));
create policy atribuicao_concessao on identidade.concessao_equipe for select to ffcmapp_tarefa_atribuicao_owner
  using (perfil in ('profissional', 'administrador'));
create policy atribuicao_nome on identidade.acesso_gerenciado for select to ffcmapp_tarefa_atribuicao_owner
  using (estado = 'ativo');
create policy atribuicao_leitura on cadastro.tarefa_atribuicao for select to ffcmapp_tarefa_atribuicao_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy atribuicao_gravacao on cadastro.tarefa_atribuicao for insert to ffcmapp_tarefa_atribuicao_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and cadastro.gere_caso(ator_usuario_id, paciente_id));
create policy atribuicao_auditoria on auditoria.evento for insert to ffcmapp_tarefa_atribuicao_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto in ('paciente', 'usuario')
    and acao in ('api.tarefa_atribuicao.consultar', 'api.tarefa_atribuicao.atribuir', 'api.tarefa_atribuicao.minhas'));

-- Admissão compartilhada (dona: a Central de atenção).
do $$
begin
  if not pg_has_role(current_user, 'ffcmapp_central_atencao_owner', 'SET') then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_central_atencao_owner'::regrole
      and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_central_atencao_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
    perform set_config('ffcmapp.tarefa_atribuicao_membro_temporario', 'true', true);
  end if;
end $$;
set local role ffcmapp_central_atencao_owner;
grant execute on function operacao.central_admitir(uuid,uuid,jsonb,text,text[]) to ffcmapp_tarefa_atribuicao_owner;
select set_config('role', current_setting('ffcmapp.tarefa_atribuicao_migrador'), true);
do $$
begin
  if current_setting('ffcmapp.tarefa_atribuicao_membro_temporario', true) = 'true' then
    execute format('revoke ffcmapp_central_atencao_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;

-- 3. RPC ----------------------------------------------------------------------------------
set local role ffcmapp_tarefa_atribuicao_owner;

create function api.tarefa_atribuicao(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  acao text := 'api.tarefa_atribuicao.' || p_operacao;
  entrada jsonb := p_comando->'entrada';
  admissao jsonb;
  recusa text;
  perfil text;
  gravar boolean := p_operacao = 'atribuir';
  gestor boolean := false;
  paciente uuid;
  tarefa uuid;
  id_registro uuid;
  versao_esperada integer;
  responsavel uuid;
  atual cadastro.tarefa_atribuicao%rowtype;
  evento uuid := gen_random_uuid();
  resultado jsonb;
begin
  if p_operacao is null or p_operacao not in ('consultar', 'atribuir', 'minhas') then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  admissao := operacao.central_admitir(p_sessao_id, p_request_id, p_comando, acao,
    case p_operacao
      when 'atribuir' then array['paciente_id', 'tarefa_id', 'id', 'versao', 'responsavel_usuario_id']
      when 'consultar' then array['paciente_id']
      else array[]::text[] end);
  recusa := admissao->>'erro';
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  perfil := admissao->>'perfil';

  -- Minhas tarefas: só a profissional, só nos casos em que o vínculo segue vigente.
  if p_operacao = 'minhas' then
    if perfil is distinct from 'profissional' then recusa := 'sem_permissao'; end if;
    insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
      values (evento, ator, acao, 'usuario', ator, case when recusa is null then 'permitido' else 'negado' end,
        p_request_id, 'GET /api/meus-casos/tarefas');
    if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
    select coalesce(jsonb_agg(jsonb_build_object('paciente_id', m.paciente_id, 'tarefa_id', m.tarefa_id)
        order by m.paciente_id, m.tarefa_id), '[]'::jsonb)
      into resultado
    from (
      select v.paciente_id, v.tarefa_id
      from (select distinct on (x.tarefa_id) x.tarefa_id, x.paciente_id, x.responsavel_usuario_id
            from cadastro.tarefa_atribuicao x order by x.tarefa_id, x.versao desc) v
      where v.responsavel_usuario_id = ator
        and exists (select 1 from cadastro.acesso_paciente a
          where a.paciente_id = v.paciente_id and a.usuario_id = ator and a.revogada_em is null)
      order by v.paciente_id, v.tarefa_id
      limit 500
    ) m;
    return jsonb_build_object('tarefas', resultado);
  end if;

  begin
    paciente := (entrada->>'paciente_id')::uuid;
    if gravar then
      tarefa := (entrada->>'tarefa_id')::uuid;
      id_registro := (entrada->>'id')::uuid;
      versao_esperada := (entrada->>'versao')::integer;
      responsavel := (entrada->>'responsavel_usuario_id')::uuid;
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range then
    recusa := 'entrada_invalida';
  end;
  -- Entrada inválida depois da admissão também é recusa auditada.
  if recusa is null and (paciente is null or (gravar and (tarefa is null or id_registro is null
    or responsavel is null or versao_esperada is null or versao_esperada not between 0 and 2147483646))) then
    recusa := 'entrada_invalida';
  end if;

  if recusa is null and perfil not in ('administrador', 'profissional') then recusa := 'sem_permissao'; end if;
  if recusa is null then
    -- A gravação serializa as atribuições do caso pela linha do paciente.
    if gravar then
      perform 1 from cadastro.paciente p where p.id = paciente for update;
    else
      perform 1 from cadastro.paciente p where p.id = paciente;
    end if;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and perfil = 'profissional' then
    perform 1 from cadastro.acesso_paciente a
      where a.paciente_id = paciente and a.usuario_id = ator and a.revogada_em is null for share;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null then gestor := cadastro.gere_caso(ator, paciente); end if;
  if recusa is null and gravar then
    if not gestor then
      recusa := 'sem_permissao';
    elsif not exists (select 1 from cadastro.tarefa_cuidado t where t.id = tarefa and t.paciente_id = paciente) then
      recusa := 'entrada_invalida';
    else
      -- Responsável elegível: conta ativa da equipe com vínculo vigente, travado até o commit.
      perform 1 from public.usuario u where u.id = responsavel and u.ativo
        and u.perfil in ('profissional', 'administrador');
      if found then
        perform 1 from cadastro.acesso_paciente a
          where a.paciente_id = paciente and a.usuario_id = responsavel and a.revogada_em is null for share;
      end if;
      if not found then recusa := 'responsavel_invalido'; end if;
    end if;
    if recusa is null then
      select x.* into atual from cadastro.tarefa_atribuicao x where x.tarefa_id = tarefa order by x.versao desc limit 1;
      if versao_esperada <> coalesce(atual.versao, 0) then recusa := 'conflito_versao'; end if;
    end if;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
    values (evento, ator, acao, 'paciente', paciente,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id,
      case when gravar then 'POST' else 'GET' end || ' /api/pacientes/' || paciente || '/tarefas/responsaveis');
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;

  if gravar then
    insert into cadastro.tarefa_atribuicao (id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id)
      values (id_registro, tarefa, paciente, versao_esperada + 1, responsavel, ator, evento);
  end if;

  -- Projeção comum: atribuições vigentes do caso, com o nome cifrado da conta (decifrado na
  -- borda) e se ela ainda tem vínculo; as contas elegíveis só para quem gere o caso.
  with vigentes as (
    select distinct on (x.tarefa_id) x.tarefa_id, x.versao, x.responsavel_usuario_id, x.atribuida_em
    from cadastro.tarefa_atribuicao x where x.paciente_id = paciente
    order by x.tarefa_id, x.versao desc
  ), contas as (
    select u.id, (u.ativo and u.perfil in ('profissional', 'administrador')) as da_equipe,
      exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = paciente and a.usuario_id = u.id and a.revogada_em is null) as com_acesso,
      g.operacao_id, g.nome_cifrado, c.id as concessao_id, c.email_cifrado
    from public.usuario u
    left join lateral (select y.id, y.email_cifrado from identidade.concessao_equipe y
      where y.usuario_id = u.id order by y.estado = 'vinculada' desc, y.id limit 1) c on true
    left join lateral (select y.operacao_id, y.nome_cifrado from identidade.acesso_gerenciado y
      where y.usuario_id = u.id and y.estado = 'ativo' order by y.operacao_id limit 1) g on true
    where u.id in (select v.responsavel_usuario_id from vigentes v)
      or (gestor and u.ativo and u.perfil in ('profissional', 'administrador') and exists (
        select 1 from cadastro.acesso_paciente a
        where a.paciente_id = paciente and a.usuario_id = u.id and a.revogada_em is null))
  )
  select jsonb_build_object(
    'pode_atribuir', gestor,
    'atribuicoes', coalesce((select jsonb_agg(jsonb_build_object('tarefa_id', v.tarefa_id, 'versao', v.versao,
      'responsavel_usuario_id', v.responsavel_usuario_id, 'atribuida_em', v.atribuida_em,
      'com_acesso', coalesce(k.da_equipe and k.com_acesso, false)) order by v.tarefa_id)
      from vigentes v left join contas k on k.id = v.responsavel_usuario_id), '[]'::jsonb),
    'contas', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'elegivel', gestor and k.da_equipe and k.com_acesso,
      'nome', case when k.operacao_id is not null
        then jsonb_build_object('id', k.operacao_id, 'campo', 'nome', 'conteudo', k.nome_cifrado)
        when k.concessao_id is not null
        then jsonb_build_object('id', k.concessao_id, 'campo', 'email', 'conteudo', k.email_cifrado) end)
      order by k.id) from contas k), '[]'::jsonb))
  into resultado;
  return resultado;
end $$;

revoke all on function api.tarefa_atribuicao(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.tarefa_atribuicao(uuid,uuid,text,jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.tarefa_atribuicao_migrador'), true);
revoke create on schema api from ffcmapp_tarefa_atribuicao_owner;
revoke ffcmapp_tarefa_atribuicao_owner from current_user;

-- 4. A Administradora lê as tarefas (D5) ----------------------------------------------------
-- Defesa em profundidade: as policies de INSERT do conteúdo dependiam só da visibilidade do
-- paciente, que a policy da Administradora amplia. Estas restritivas exigem, no banco, que só a
-- profissional grave tarefa e versão, independentemente do corpo da função.
create policy tarefa_insert_so_profissional on cadastro.tarefa_cuidado as restrictive for insert
  to ffcmapp_tarefa_owner with check (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'profissional'));
create policy tarefa_versao_insert_so_profissional on cadastro.tarefa_cuidado_versao as restrictive for insert
  to ffcmapp_tarefa_owner with check (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'profissional'));
-- Política permissiva nova para o dono das tarefas: com ela a Administradora ativa enxerga o
-- caso; as políticas da profissional ficam intactas. A sessão e o perfil seguem conferidos no
-- corpo, e gravar continua recusado à Administradora pelo remendo abaixo.
-- A policy confere, ela mesma, a sessão do pedido (não revogada nem encerrada), como as demais
-- policies de domínio, sem depender só do corpo da função.
create policy tarefa_owner_paciente_administradora on cadastro.paciente for select to ffcmapp_tarefa_owner
  using (exists (select 1 from public.usuario u
    join identidade.sessao s on s.usuario_id = u.id
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'administrador'
      and s.session_id::text = (select auth_privado.jwt() ->> 'session_id')
      and s.revogada_em is null and s.encerrada_em is null));

create function pg_temp.remendar(p_assinatura text, p_antes text, p_depois text) returns void
language plpgsql as $$
declare
  alvo oid := to_regprocedure(p_assinatura);
  migrador text := current_setting('ffcmapp.tarefa_atribuicao_migrador');
  antes record; depois record; novo text; dono text; esquema text;
  tinha_set boolean := true; tinha_create boolean := true;
begin
  if alvo is null then raise exception 'FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, p.proowner, p.proacl, p.proconfig, p.prosecdef, r.rolname, n.nspname
    into antes from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  dono := antes.rolname; esquema := antes.nspname;
  if p_antes = '' or (length(antes.prosrc) - length(replace(antes.prosrc, p_antes, ''))) / length(p_antes) <> 1 then
    raise exception 'ANCORA_NAO_UNICA: %', p_assinatura;
  end if;
  novo := replace(antes.prosrc, p_antes, p_depois);
  if dono <> migrador then
    tinha_set := pg_has_role(migrador, dono, 'SET');
    if not tinha_set and exists (select 1 from pg_auth_members m where m.roleid = dono::regrole
      and m.member = migrador::regrole and m.grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET: %', dono;
    end if;
    if not tinha_set then
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
    end if;
    tinha_create := has_schema_privilege(dono, esquema, 'CREATE');
    if not tinha_create then execute format('grant create on schema %I to %I', esquema, dono); end if;
  end if;
  perform set_config('role', dono, true);
  execute replace(pg_get_functiondef(alvo), antes.prosrc, novo);
  perform set_config('role', migrador, true);
  if not tinha_create then execute format('revoke create on schema %I from %I', esquema, dono); end if;
  if not tinha_set then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
  select p.prosrc, p.proowner, p.proacl, p.proconfig, p.prosecdef into depois from pg_proc p where p.oid = alvo;
  if depois.prosrc is distinct from novo or depois.proowner <> antes.proowner
    or depois.proacl is distinct from antes.proacl or depois.proconfig is distinct from antes.proconfig
    or depois.prosecdef <> antes.prosecdef then
    raise exception 'REMENDO_NAO_PRESERVADO: %', p_assinatura;
  end if;
end $$;

select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
  $antes$  if contexto_gerenciado->>'perfil' in ('profissional') then$antes$,
  $depois$  if contexto_gerenciado->>'perfil' in ('profissional','administrador') then$depois$);
select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
  $antes$   if found and perfil = 'profissional' and sujeito=google.provider_id then$antes$,
  $depois$   if found and perfil in ('profissional','administrador') and sujeito=google.provider_id then$depois$);
select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
$antes$
 perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente and ap.usuario_id=ator and ap.revogada_em is null for share;
 if not found then$antes$,
$depois$
 -- 06/12/2026 (D5 e tarefas por conta): a Administradora lê as tarefas de qualquer caso, com a
 -- leitura auditada como as demais, e não grava conteúdo; gravar segue só da profissional com
 -- vínculo vigente travado.
 if perfil='administrador' then
  if acao='api.ler_tarefas_cuidado' then
   perform 1 from public.usuario u where u.id=ator and u.ativo and u.perfil='administrador';
  else
   perform 1 where false;
  end if;
 else
  perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente and ap.usuario_id=ator and ap.revogada_em is null for share;
 end if;
 if not found then$depois$);

-- A tela agregada da ficha (bff-ficha) decide o bloco de tarefas por perfil; acompanha a rota.
select pg_temp.remendar('operacao.tela_ficha_bloco(text,uuid,text,uuid,boolean,uuid)',
  $antes$    when 'tarefas' then p_perfil = 'profissional'$antes$,
  $depois$    when 'tarefas' then p_perfil in ('profissional', 'administrador')$depois$);

drop function pg_temp.remendar(text, text, text);
commit;
