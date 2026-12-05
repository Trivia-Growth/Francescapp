-- J11 · FR-109. Relatório mensal à família: rascunho (IA ou compilação), revisão do CM e
-- publicação. Decisões aplicadas (design §9 e coordenação de 05/12/2026):
-- 1. O pacote enviado ao modelo contém SÓ o publicável à família daquele caso e mês: objetivos
--    do plano com versão vigente pública, evoluções vigentes do Diário com audiência
--    `equipe_e_familia`, turnos com registro compartilhado e recados e compromissos do Portal. O papel dono não recebe
--    nenhum privilégio em Anamnese, Saúde, Plano de crise, ficha de plantão ou documentos.
-- 2. O banco recusa publicar sem uma versão revisada pelo CM vigente (titular ou substituto)
--    imediatamente anterior, e o publicador também precisa ser o CM vigente.
-- 3. A família lê só o publicado vigente; uma edição posterior retira o relatório do Portal
--    até nova publicação. A publicação gera aviso no Portal (J8, tipo `relatorio_mensal`).
-- 4. O texto é cifrado pela aplicação (AAD da versão). O banco não vê pacote nem texto em claro,
--    e a auditoria registra só operação, caso e resultado.
-- 5. pg_cron não decifra nem chama o provedor. No início de cada mês, a operação `lembretes`
--    oferece ao CM vigente o relatório do mês anterior de cada caso, e um clique gera.
begin;
set local lock_timeout = '5s';

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao, opcoes)
values
  (gen_random_uuid(), 'ffcm.relatorio_mensal.ativo', 'false'::jsonb, 'booleano',
   'Relatório mensal à família',
   'Permite ao case manager gerar, revisar e publicar o relatório do mês no Portal da família. Começa desligado.',
   'servidor', null),
  (gen_random_uuid(), 'ffcm.relatorio_mensal.ia_ativa', 'false'::jsonb, 'booleano',
   'Rascunho do relatório escrito por IA',
   'Quando ligado, o rascunho é escrito pelo modelo a partir só do conteúdo já publicado à família no mês. Desligado ou em falha, o rascunho é a compilação dos mesmos itens. Ligar só depois de conferir a política de retenção do provedor.',
   'servidor', null),
  (gen_random_uuid(), 'ffcm.relatorio_mensal.modelo', '"anthropic/claude-opus-5.5"'::jsonb, 'texto',
   'Modelo do rascunho do relatório',
   'Modelo Claude usado pelo OpenRouter para escrever o rascunho. Vale para os próximos rascunhos.',
   'servidor', jsonb_build_array('anthropic/claude-opus-5.5', 'anthropic/claude-sonnet-5.5'))
on conflict (chave) do nothing;

create table cadastro.relatorio_mensal_familia (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente (id),
  competencia date not null check (extract(day from competencia) = 1),
  criado_em timestamptz not null default statement_timestamp(),
  unique (paciente_id, competencia)
);
create table cadastro.relatorio_mensal_familia_versao (
  id uuid primary key,
  relatorio_id uuid not null references cadastro.relatorio_mensal_familia (id),
  versao integer not null check (versao > 0),
  estado text not null check (estado in ('rascunho', 'revisado', 'publicado')),
  origem text not null check (origem in ('ia', 'compilacao', 'case_manager')),
  conteudo_cifrado jsonb,
  conteudo_versao integer,
  modelo text check (modelo ~ '^[a-z0-9][a-z0-9._/:-]{0,159}$'),
  versao_prompt text check (versao_prompt ~ '^[a-z0-9.-]{1,40}$'),
  itens integer check (itens between 0 and 1000),
  autor_usuario_id uuid not null references public.usuario (id),
  auditoria_id uuid not null references auditoria.evento (id),
  criado_em timestamptz not null default statement_timestamp(),
  unique (relatorio_id, versao),
  check ((estado = 'rascunho') = (origem in ('ia', 'compilacao'))),
  check ((origem = 'ia') = (modelo is not null)),
  check ((estado = 'rascunho') = (versao_prompt is not null and itens is not null)),
  check ((estado = 'publicado') = (conteudo_cifrado is null)),
  check ((estado = 'publicado') = (conteudo_versao is not null)),
  check (conteudo_versao is null or conteudo_versao = versao - 1),
  check (conteudo_cifrado is null or (
    jsonb_typeof(conteudo_cifrado) = 'object'
    and conteudo_cifrado - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and conteudo_cifrado -> 'formato' = '1'::jsonb
    and nullif(conteudo_cifrado ->> 'key_id', '') is not null
    and nullif(conteudo_cifrado ->> 'nonce', '') is not null
    and nullif(conteudo_cifrado ->> 'ciphertext', '') is not null
    and nullif(conteudo_cifrado ->> 'tag', '') is not null
    and pg_column_size(conteudo_cifrado) <= 32768
  ))
);
alter table cadastro.relatorio_mensal_familia enable row level security;
alter table cadastro.relatorio_mensal_familia force row level security;
alter table cadastro.relatorio_mensal_familia_versao enable row level security;
alter table cadastro.relatorio_mensal_familia_versao force row level security;
revoke all on cadastro.relatorio_mensal_familia, cadastro.relatorio_mensal_familia_versao
  from public, anon, authenticated, service_role;

create role ffcmapp_relatorio_mensal_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_relatorio_mensal_owner to current_user with inherit false, set true;
grant usage, create on schema api, operacao, cadastro to ffcmapp_relatorio_mensal_owner;
grant usage on schema public, identidade, auth_privado, auditoria to ffcmapp_relatorio_mensal_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), cadastro.case_manager_atual(uuid)
  to ffcmapp_relatorio_mensal_owner;

-- Concessões emitidas pelos donos, inclusive no migrador sem SUPERUSER.
select set_config('ffcmapp.j11_migrador', current_user, true);
do $$
declare dono text;
  concedidos text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_sessao_familiar_owner',
    'ffcmapp_atestado_verificador_owner', 'ffcmapp_portal_familia_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      if exists (
        select 1 from pg_auth_members m where m.roleid = dono::regrole
          and m.member = current_user::regrole and m.grantor = current_user::regrole
      ) then
        raise exception 'MEMBERSHIP_J11_PREEXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
      concedidos := array_append(concedidos, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.j11_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_relatorio_mensal_owner;
select set_config('role', current_setting('ffcmapp.j11_migrador'), true);
set local role ffcmapp_sessao_familiar_owner;
grant execute on function api.consultar_sessao_familiar_nativa(uuid) to ffcmapp_relatorio_mensal_owner;
select set_config('role', current_setting('ffcmapp.j11_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text, text, jsonb, jsonb, text)
  to ffcmapp_relatorio_mensal_owner;
select set_config('role', current_setting('ffcmapp.j11_migrador'), true);

grant select (id, ativo, perfil) on public.usuario to ffcmapp_relatorio_mensal_owner;
grant select (id, nome_cifrado, nome_preferencia_cifrado, versao), update (versao)
  on cadastro.paciente to ffcmapp_relatorio_mensal_owner;
grant select (paciente_id, situacao, versao) on cadastro.acompanhamento_caso to ffcmapp_relatorio_mensal_owner;
grant select (id, paciente_id) on cadastro.objetivo_cuidado to ffcmapp_relatorio_mensal_owner;
grant select (id, objetivo_id, versao, visibilidade, conteudo_cifrado, criado_em)
  on cadastro.objetivo_cuidado_versao to ffcmapp_relatorio_mensal_owner;
grant select (paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_relatorio_mensal_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_relatorio_mensal_owner;
-- Fontes do pacote: só as colunas necessárias e só as linhas publicáveis.
grant select (id, paciente_id, tipo, criado_em) on cadastro.diario_registro to ffcmapp_relatorio_mensal_owner;
grant select (id, diario_registro_id, versao, estado, audiencia, responde_registro_id, conteudo_cifrado, criado_em)
  on cadastro.diario_registro_versao to ffcmapp_relatorio_mensal_owner;
grant select (id, paciente_id, aberto_em) on cadastro.turno to ffcmapp_relatorio_mensal_owner;
grant select (turno_id, tipo_atividade, descricao, compartilhar_com_familia, versao)
  on cadastro.turno_registro to ffcmapp_relatorio_mensal_owner;
grant select (id, paciente_id, revisao_id, tipo, visivel, inicio, publicado_em, conteudo)
  on cadastro.portal_familia_publicacao to ffcmapp_relatorio_mensal_owner;
grant select, insert on cadastro.relatorio_mensal_familia, cadastro.relatorio_mensal_familia_versao
  to ffcmapp_relatorio_mensal_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_relatorio_mensal_owner;

create policy j11_usuario on public.usuario for select to ffcmapp_relatorio_mensal_owner
  using (id = (select auth_privado.uid()) and ativo);
create policy j11_acesso on cadastro.acesso_paciente for select to ffcmapp_relatorio_mensal_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy j11_acesso_lock on cadastro.acesso_paciente for update to ffcmapp_relatorio_mensal_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);
create policy j11_paciente on cadastro.paciente for select to ffcmapp_relatorio_mensal_owner
  using (exists (select 1 from public.usuario u where u.perfil = 'administrador')
    or exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id));
create policy j11_paciente_lock on cadastro.paciente for update to ffcmapp_relatorio_mensal_owner
  using (true) with check (false);
create policy j11_flag on identidade.configuracao_sistema for select to ffcmapp_relatorio_mensal_owner
  using (chave in ('ffcm.relatorio_mensal.ativo', 'ffcm.plano.ativo', 'ffcm.diario.ativo',
    'ffcm.turno.ativo', 'ffcm.portal_familia.ativo'));
create policy j11_acompanhamento on cadastro.acompanhamento_caso for select to ffcmapp_relatorio_mensal_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
-- Objetivos: a versão vigente é escolhida antes do filtro de visibilidade, como na J9.
create policy j11_objetivo on cadastro.objetivo_cuidado for select to ffcmapp_relatorio_mensal_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j11_objetivo_versao on cadastro.objetivo_cuidado_versao for select to ffcmapp_relatorio_mensal_owner
  using (exists (select 1 from cadastro.objetivo_cuidado o where o.id = objetivo_id));
-- Rascunhos nunca. A versão vigente é escolhida antes do filtro de audiência, na RPC.
create policy j11_diario on cadastro.diario_registro for select to ffcmapp_relatorio_mensal_owner
  using (tipo = 'evolucao_profissional' and exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j11_diario_versao on cadastro.diario_registro_versao for select to ffcmapp_relatorio_mensal_owner
  using (estado <> 'rascunho' and exists (select 1 from cadastro.diario_registro r where r.id = diario_registro_id));
create policy j11_turno on cadastro.turno for select to ffcmapp_relatorio_mensal_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j11_turno_registro on cadastro.turno_registro for select to ffcmapp_relatorio_mensal_owner
  using (compartilhar_com_familia and exists (select 1 from cadastro.turno t where t.id = turno_id));
create policy j11_publicacao on cadastro.portal_familia_publicacao for select to ffcmapp_relatorio_mensal_owner
  using (visivel and tipo in ('recado', 'compromisso')
    and exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j11_relatorio_leitura on cadastro.relatorio_mensal_familia for select to ffcmapp_relatorio_mensal_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy j11_versao_leitura on cadastro.relatorio_mensal_familia_versao for select to ffcmapp_relatorio_mensal_owner
  using (exists (select 1 from cadastro.relatorio_mensal_familia r where r.id = relatorio_id));
create policy j11_relatorio_gravacao on cadastro.relatorio_mensal_familia for insert to ffcmapp_relatorio_mensal_owner
  with check (exists (select 1 from cadastro.paciente p where p.id = paciente_id)
    and exists (select 1 from cadastro.case_manager_atual(paciente_id) c where c.usuario_id = (select auth_privado.uid())));
create policy j11_versao_gravacao on cadastro.relatorio_mensal_familia_versao for insert to ffcmapp_relatorio_mensal_owner
  with check (autor_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.relatorio_mensal_familia r
      cross join lateral cadastro.case_manager_atual(r.paciente_id) c
      where r.id = relatorio_id and c.usuario_id = autor_usuario_id));
create policy j11_auditoria on auditoria.evento for insert to ffcmapp_relatorio_mensal_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'paciente'
    and acao in ('api.relatorio_mensal.listar', 'api.relatorio_mensal.lembretes',
                 'api.relatorio_mensal.pacote', 'api.relatorio_mensal.gerar',
                 'api.relatorio_mensal.revisar', 'api.relatorio_mensal.publicar', 'api.relatorio_mensal.familia'));

-- O Portal (J8) lê a flag para listar a nova origem de aviso.
create policy j11_flag_portal on identidade.configuracao_sistema for select to ffcmapp_portal_familia_owner
  using (chave = 'ffcm.relatorio_mensal.ativo');

set local role ffcmapp_relatorio_mensal_owner;

-- Guarda da tabela, independente da RPC: sequência, autoria do CM vigente e publicação só
-- depois de uma revisão do CM vigente imediatamente anterior.
create function cadastro.relatorio_mensal_familia_guarda()
returns trigger language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  caso uuid;
  anterior record;
begin
  select r.paciente_id into caso from cadastro.relatorio_mensal_familia r where r.id = new.relatorio_id;
  select x.versao, x.estado, x.autor_usuario_id into anterior
    from cadastro.relatorio_mensal_familia_versao x
    where x.relatorio_id = new.relatorio_id order by x.versao desc limit 1;
  if caso is null or new.versao is distinct from coalesce(anterior.versao, 0) + 1 then
    raise exception using errcode = '23514', message = 'RELATORIO_VERSAO_FORA_DE_SEQUENCIA';
  end if;
  if not exists (select 1 from cadastro.case_manager_atual(caso) c where c.usuario_id = new.autor_usuario_id) then
    raise exception using errcode = '42501', message = 'RELATORIO_AUTOR_NAO_E_CASE_MANAGER';
  end if;
  if new.estado = 'publicado' and (anterior.estado is distinct from 'revisado'
    or new.conteudo_versao is distinct from anterior.versao
    or not exists (select 1 from cadastro.case_manager_atual(caso) c where c.usuario_id = anterior.autor_usuario_id)) then
    raise exception using errcode = '42501', message = 'RELATORIO_PUBLICACAO_SEM_REVISAO_DO_CASE_MANAGER';
  end if;
  return new;
end $$;
revoke all on function cadastro.relatorio_mensal_familia_guarda() from public, anon, authenticated, service_role;
-- CREATE TRIGGER exige EXECUTE de quem cria a trigger: o migrador, dono da tabela.
do $$ begin
  execute format('grant execute on function cadastro.relatorio_mensal_familia_guarda() to %I',
    current_setting('ffcmapp.j11_migrador'));
end $$;

-- Versão vigente de cada relatório do caso, com o envelope do texto que ela exibe.
create function operacao.relatorios_mensais_vigentes(p_paciente uuid)
returns table (relatorio_id uuid, competencia date, versao integer, estado text, origem text,
  modelo text, itens integer, atualizado_em timestamptz, conteudo jsonb)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.competencia, v.versao, v.estado, coalesce(base.origem, v.origem),
    coalesce(base.modelo, v.modelo), coalesce(base.itens, v.itens), v.criado_em,
    jsonb_build_object('registro_id', c.id, 'versao', c.versao, 'envelope', c.conteudo_cifrado)
  from cadastro.relatorio_mensal_familia r
  cross join lateral (
    select x.* from cadastro.relatorio_mensal_familia_versao x
    where x.relatorio_id = r.id order by x.versao desc limit 1
  ) v
  join cadastro.relatorio_mensal_familia_versao c
    on c.relatorio_id = r.id and c.versao = coalesce(v.conteudo_versao, v.versao)
  left join lateral (
    select x.origem, x.modelo, x.itens from cadastro.relatorio_mensal_familia_versao x
    where x.relatorio_id = r.id and x.estado = 'rascunho' order by x.versao desc limit 1
  ) base on true
  where r.paciente_id = p_paciente
  order by r.competencia desc
  limit 24;
$$;

-- Pacote do mês: só o publicável a TODA a família do caso pedido, com os mesmos interruptores
-- que o Portal aplica a cada fonte. Retornos a relatos ficam fora: o Diário os mostra só ao
-- autor do relato (20261118210000), e o relatório é lido por todos os familiares vinculados.
create function operacao.pacote_relatorio_mensal(p_paciente uuid, p_competencia date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with ligadas as (
    select array_agg(chave) as chaves from identidade.configuracao_sistema where valor = 'true'::jsonb
  ), periodo as (
    select (p_competencia::timestamp at time zone 'America/Sao_Paulo') as inicio,
      ((p_competencia + interval '1 month')::timestamp at time zone 'America/Sao_Paulo') as fim
  ), evolucoes as (
    select r.id as diario_registro_id, v.id as registro_id, v.versao, r.criado_em as instante,
      v.conteudo_cifrado as conteudo
    from cadastro.diario_registro r cross join periodo cross join ligadas
    cross join lateral (
      select x.id, x.versao, x.estado, x.audiencia, x.responde_registro_id, x.conteudo_cifrado
      from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
      order by x.versao desc limit 1
    ) v
    where r.paciente_id = p_paciente and r.tipo = 'evolucao_profissional'
      and 'ffcm.diario.ativo' = any(ligadas.chaves)
      and r.criado_em >= periodo.inicio and r.criado_em < periodo.fim
      and v.estado in ('publicado', 'retificado') and v.audiencia = 'equipe_e_familia'
      and v.responde_registro_id is null
    order by r.criado_em, r.id limit 120
  ), turnos as (
    select t.id as turno_id, g.versao, t.aberto_em as instante, g.tipo_atividade, g.descricao
    from cadastro.turno t join cadastro.turno_registro g on g.turno_id = t.id
    cross join periodo cross join ligadas
    where t.paciente_id = p_paciente and g.compartilhar_com_familia
      and 'ffcm.turno.ativo' = any(ligadas.chaves)
      and t.aberto_em >= periodo.inicio and t.aberto_em < periodo.fim
    order by t.aberto_em, t.id limit 120
  ), objetivos as (
    -- O coração do relatório: objetivos do plano já publicados à família (vigente pública).
    select o.id as objetivo_id, v.id as registro_id, v.versao, v.criado_em as instante,
      v.conteudo_cifrado as conteudo
    from cadastro.objetivo_cuidado o cross join ligadas
    cross join lateral (
      select x.id, x.versao, x.visibilidade, x.conteudo_cifrado, x.criado_em
      from cadastro.objetivo_cuidado_versao x where x.objetivo_id = o.id
      order by x.versao desc limit 1
    ) v
    where o.paciente_id = p_paciente and v.visibilidade = 'publica'
      and 'ffcm.plano.ativo' = any(ligadas.chaves)
    order by o.id limit 30
  ), publicacoes as (
    select p.id, p.revisao_id, p.tipo, coalesce(p.inicio, p.publicado_em) as instante, p.conteudo
    from cadastro.portal_familia_publicacao p cross join periodo cross join ligadas
    where p.paciente_id = p_paciente and p.visivel and p.tipo in ('recado', 'compromisso')
      and 'ffcm.portal_familia.ativo' = any(ligadas.chaves)
      and coalesce(p.inicio, p.publicado_em) >= periodo.inicio
      and coalesce(p.inicio, p.publicado_em) < periodo.fim
    order by 4, p.id limit 120
  )
  select jsonb_build_object(
    'competencia', p_competencia,
    'evolucoes', coalesce((select jsonb_agg(to_jsonb(e) order by e.instante, e.diario_registro_id) from evolucoes e), '[]'),
    'turnos', coalesce((select jsonb_agg(to_jsonb(t) order by t.instante, t.turno_id) from turnos t), '[]'),
    'objetivos', coalesce((select jsonb_agg(to_jsonb(o) order by o.objetivo_id) from objetivos o), '[]'),
    'publicacoes', coalesce((select jsonb_agg(to_jsonb(p) order by p.instante, p.id) from publicacoes p), '[]')
  );
$$;

-- Origem de aviso para o Portal (J8): publicações vigentes do caso, para família vinculada.
create function operacao.relatorios_mensais_publicados(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language sql stable security definer set search_path = '' set row_security = on as $$
  select v.relatorio_id, v.versao, v.atualizado_em
  from operacao.relatorios_mensais_vigentes(p_caso) v
  where v.estado = 'publicado'
    and exists (select 1 from public.usuario u where u.perfil = 'familia')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = p_caso)
    and exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.relatorio_mensal.ativo' and valor = 'true');
$$;
revoke all on function operacao.relatorios_mensais_vigentes(uuid), operacao.pacote_relatorio_mensal(uuid, date),
  operacao.relatorios_mensais_publicados(uuid) from public, anon, authenticated, service_role;

create function api.relatorio_mensal_familia(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando;
  atestado jsonb;
  emitido timestamptz;
  expira timestamptz;
  paciente uuid;
  mes_pedido date;
  mes_atual date := date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date;
  versao integer;
  registro uuid;
  relatorio uuid;
  vigente record;
  cm boolean := false;
  auditoria_id uuid := gen_random_uuid();
  acao text := 'api.relatorio_mensal.' || p_operacao;
  resposta jsonb;
  recusa text;
  gravar boolean := p_operacao in ('gerar', 'revisar', 'publicar');
begin
  if not exists (select 1 from identidade.configuracao_sistema
    where chave = 'ffcm.relatorio_mensal.ativo' and valor = 'true') then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if ator is null or p_sessao_id is null or p_request_id is null
    or auth_privado.jwt()->>'session_id' is distinct from p_sessao_id::text then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if p_operacao is null or p_operacao not in ('listar', 'pacote', 'gerar', 'revisar', 'publicar', 'familia', 'lembretes')
    or jsonb_typeof(p_comando) is distinct from 'object' or pg_column_size(p_comando) > 65536 then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  sessao := coalesce(api.consultar_sessao_nativa(p_request_id), api.consultar_sessao_familiar_nativa(p_request_id));
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if perfil is null or (p_operacao = 'familia' and perfil <> 'familia')
    or (p_operacao <> 'familia' and perfil not in ('administrador', 'profissional')) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;

  begin
    if gravar then
      entrada := p_comando->'entrada';
      atestado := entrada->'atestado';
      emitido := (atestado->>'emitido_em')::timestamptz;
      expira := (atestado->>'expira_em')::timestamptz;
      if atestado->>'operacao' is distinct from acao or atestado->>'usuario_id' is distinct from ator::text
        or atestado->>'session_id' is distinct from p_sessao_id::text
        or atestado->>'request_id' is distinct from p_request_id::text
        or emitido is null or expira is null or emitido > clock_timestamp()
        or expira <= clock_timestamp() or expira <= emitido or expira - emitido > interval '30 seconds'
        or identidade.verificar_assinatura_atestado(
          p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
          entrada - 'atestado', atestado - 'mac', atestado->>'mac'
        ) is distinct from true then
        return '{"erro":{"codigo":"sem_permissao"}}';
      end if;
      versao := (entrada->>'versao')::integer;
      if versao is null or versao < 0 or versao = 2147483647 then
        return '{"erro":{"codigo":"entrada_invalida"}}';
      end if;
      if p_operacao in ('gerar', 'revisar') then
        registro := (entrada->>'registro_id')::uuid;
        if registro is null or jsonb_typeof(entrada->'conteudo') is distinct from 'object'
          or (p_operacao = 'gerar' and (entrada->>'origem' is null or entrada->>'origem' not in ('ia', 'compilacao')
            or jsonb_typeof(entrada->'itens') is distinct from 'number'
            or (entrada->>'origem' = 'ia') is distinct from (jsonb_typeof(entrada->'modelo') = 'string'))) then
          return '{"erro":{"codigo":"entrada_invalida"}}';
        end if;
      end if;
    end if;
    if p_operacao <> 'lembretes' then
      paciente := (entrada->>'paciente_id')::uuid;
      if paciente is null then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;
    end if;
    if p_operacao not in ('listar', 'familia', 'lembretes') then
      mes_pedido := (entrada->>'competencia')::date;
      if mes_pedido is null or extract(day from mes_pedido) <> 1
        or mes_pedido > mes_atual or mes_pedido < date '2020-01-01' then
        return '{"erro":{"codigo":"entrada_invalida"}}';
      end if;
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range
    or invalid_datetime_format or datetime_field_overflow then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end;

  -- Mesma ordem de bloqueio da mudança de responsável e da revogação de acesso.
  -- Os lembretes leem só os casos em que o próprio ator é o CM vigente.
  if p_operacao = 'lembretes' then
    null;
  elsif gravar then
    perform 1 from cadastro.paciente p where p.id = paciente for update;
    if not found then recusa := 'sem_permissao'; end if;
  else
    perform 1 from cadastro.paciente p where p.id = paciente;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and p_operacao <> 'lembretes' then
    if gravar then
      perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente for share;
    else
      perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente;
    end if;
    -- A Administradora lê a lista sem vínculo; tudo o mais exige o vínculo vigente.
    if not found and not (perfil = 'administrador' and p_operacao = 'listar') then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and p_operacao not in ('familia', 'lembretes') then
    cm := exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
      and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente);
    if not cm and not (perfil = 'administrador' and p_operacao = 'listar') then
      recusa := 'sem_permissao';
    end if;
  end if;
  if recusa is null and gravar then
    select r.id as relatorio_id, x.versao, x.estado into vigente
      from cadastro.relatorio_mensal_familia r
      left join lateral (
        select y.versao, y.estado from cadastro.relatorio_mensal_familia_versao y
        where y.relatorio_id = r.id order by y.versao desc limit 1
      ) x on true
      where r.paciente_id = paciente and r.competencia = mes_pedido;
    relatorio := vigente.relatorio_id;
    if expira <= clock_timestamp() then
      recusa := 'sem_permissao';
    elsif versao <> coalesce(vigente.versao, 0) then
      recusa := 'conflito_versao';
    elsif p_operacao = 'gerar' and vigente.estado = 'publicado' then
      recusa := 'conflito';
    elsif p_operacao in ('revisar', 'publicar') and relatorio is null then
      recusa := 'nao_encontrado';
    elsif p_operacao = 'publicar' and vigente.estado is distinct from 'revisado' then
      -- Publicar exige a revisão do CM imediatamente anterior; a guarda da tabela repete a regra.
      recusa := 'conflito';
    end if;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (auditoria_id, ator, acao, 'paciente', case when recusa is null then paciente end,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id);
  if not found then raise exception using errcode = '55000', message = 'AUDITORIA_INDISPONIVEL'; end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;

  if p_operacao = 'lembretes' then
    -- No início de cada mês: o relatório do mês anterior pronto para gerar (ou ainda a publicar).
    return coalesce((select jsonb_agg(jsonb_build_object(
        'caso', jsonb_build_object('paciente_id', l.id, 'nome', l.nome_cifrado,
          'nome_preferencia', l.nome_preferencia_cifrado, 'versao', l.versao),
        'competencia', l.mes, 'estado', l.estado) order by l.id)
      from (
        select p.id, p.nome_cifrado, p.nome_preferencia_cifrado, p.versao,
          (mes_atual - interval '1 month')::date as mes, v.estado
        from cadastro.acesso_paciente a join cadastro.paciente p on p.id = a.paciente_id
        left join lateral (
          select x.estado from cadastro.relatorio_mensal_familia r
          cross join lateral (
            select y.estado from cadastro.relatorio_mensal_familia_versao y
            where y.relatorio_id = r.id order by y.versao desc limit 1
          ) x
          where r.paciente_id = p.id and r.competencia = (mes_atual - interval '1 month')::date
        ) v on true
        where exists (select 1 from cadastro.case_manager_atual(p.id) c where c.usuario_id = ator)
          and coalesce((select s.situacao from cadastro.acompanhamento_caso s where s.paciente_id = p.id
            order by s.versao desc limit 1), 'ativo') not in ('encerrado', 'transferido')
          and v.estado is distinct from 'publicado'
        order by p.id limit 200
      ) l), '[]'::jsonb);
  elsif p_operacao = 'listar' then
    return jsonb_build_object(
      'pode_gerar', cm,
      'competencia_atual', mes_atual,
      'relatorios', coalesce((select jsonb_agg(to_jsonb(v) order by v.competencia desc)
        from operacao.relatorios_mensais_vigentes(paciente) v), '[]'::jsonb));
  elsif p_operacao = 'familia' then
    return coalesce((select jsonb_agg(jsonb_build_object('relatorio_id', v.relatorio_id,
        'competencia', v.competencia, 'versao', v.versao, 'publicado_em', v.atualizado_em,
        'conteudo', v.conteudo) order by v.competencia desc)
      from operacao.relatorios_mensais_vigentes(paciente) v where v.estado = 'publicado'), '[]'::jsonb);
  elsif p_operacao = 'pacote' then
    return operacao.pacote_relatorio_mensal(paciente, mes_pedido);
  end if;

  if relatorio is null then
    relatorio := gen_random_uuid();
    insert into cadastro.relatorio_mensal_familia (id, paciente_id, competencia) values (relatorio, paciente, mes_pedido);
  end if;
  begin
    insert into cadastro.relatorio_mensal_familia_versao
      (id, relatorio_id, versao, estado, origem, conteudo_cifrado, conteudo_versao, modelo, versao_prompt, itens,
       autor_usuario_id, auditoria_id)
    values (
      case when p_operacao = 'publicar' then gen_random_uuid() else registro end, relatorio, versao + 1,
      case p_operacao when 'gerar' then 'rascunho' when 'revisar' then 'revisado' else 'publicado' end,
      case when p_operacao = 'gerar' then entrada->>'origem' else 'case_manager' end,
      case when p_operacao <> 'publicar' then entrada->'conteudo' end,
      case when p_operacao = 'publicar' then versao end,
      case when p_operacao = 'gerar' then entrada->>'modelo' end,
      case when p_operacao = 'gerar' then entrada->>'versao_prompt' end,
      case when p_operacao = 'gerar' then (entrada->>'itens')::integer end,
      ator, auditoria_id);
  exception when check_violation or unique_violation or invalid_text_representation
    or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'RELATORIO_ENTRADA_RECUSADA';
  end;
  return jsonb_build_object('relatorio_id', relatorio, 'competencia', mes_pedido, 'versao', versao + 1,
    'estado', case p_operacao when 'gerar' then 'rascunho' when 'revisar' then 'revisado' else 'publicado' end);
end $$;
revoke all on function api.relatorio_mensal_familia(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.relatorio_mensal_familia(uuid, uuid, text, jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.j11_migrador'), true);
create trigger relatorio_mensal_familia_guarda before insert on cadastro.relatorio_mensal_familia_versao
  for each row execute function cadastro.relatorio_mensal_familia_guarda();

-- J8: nova origem de aviso no Portal. O tipo entra na marca de leitura e na projeção.
alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check
  check (tipo in ('passagem_sem_ciencia', 'pendencia_operacional', 'sinal_atencao_operacional',
    'relato_em_atencao', 'retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado',
    'relatorio_mensal'));
drop policy avisos_familia_leitura on cadastro.aviso_leitura;
drop policy avisos_familia_marcar on cadastro.aviso_leitura;
create policy avisos_familia_leitura on cadastro.aviso_leitura for select to ffcmapp_portal_familia_owner
  using (usuario_id = (select auth_privado.uid())
    and tipo in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado', 'relatorio_mensal')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null));
create policy avisos_familia_marcar on cadastro.aviso_leitura for insert to ffcmapp_portal_familia_owner
  with check (usuario_id = (select auth_privado.uid())
    and tipo in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado', 'relatorio_mensal')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null)
    and exists (select 1 from public.usuario u where u.id = aviso_leitura.usuario_id
      and u.ativo and u.perfil = 'familia'));

set local role ffcmapp_relatorio_mensal_owner;
grant execute on function operacao.relatorios_mensais_publicados(uuid) to ffcmapp_portal_familia_owner;
select set_config('role', current_setting('ffcmapp.j11_migrador'), true);
grant create on schema api to ffcmapp_portal_familia_owner;
set local role ffcmapp_portal_familia_owner;

create function api.origens_avisos_relatorio_familia(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language sql stable security invoker set search_path = '' as $$
  select r.origem_id, r.versao, r.instante from operacao.relatorios_mensais_publicados(p_caso) r;
$$;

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
  where 'ffcm.relatorio_mensal.ativo' = any(p_fontes);
$$;

create or replace function api.avisos_familia(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid,
  p_tipo text default null, p_origem_id uuid default null, p_versao integer default null,
  p_antes_instante timestamptz default null, p_antes_tipo text default null, p_antes_origem_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  tipos constant text[] := array['retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado',
    'relatorio_mensal'];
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
revoke all on function api.origens_avisos_relatorio_familia(uuid) from public, anon, authenticated, service_role;

select set_config('role', current_setting('ffcmapp.j11_migrador'), true);
revoke create on schema api from ffcmapp_portal_familia_owner;
revoke create on schema api, operacao, cadastro from ffcmapp_relatorio_mensal_owner;
revoke ffcmapp_relatorio_mensal_owner from current_user;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.j11_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
