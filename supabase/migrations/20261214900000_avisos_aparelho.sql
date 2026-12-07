-- Item 36 (06/12/2026): avisos no aparelho pelo PWA (Web Push). Nada de e-mail nem WhatsApp.
--
-- Decisões do dono aplicadas aqui:
-- 1. A tela bloqueada mostra só o TIPO. A fila guarda tipo e rota; o caso fica numa coluna que
--    nunca sai do banco e serve só para conferir o vínculo na hora do envio. Nome, texto do
--    Diário, motivo ou qualquer conteúdo clínico não entram em nenhuma tabela desta fatia.
-- 2. Sem configurações por tipo nem horário de silêncio: quem recebe é decidido aqui, por perfil,
--    e a pessoa só escolhe ativar ou desligar no próprio aparelho.
-- 3. Eventos fixos por perfil:
--    Família       equipe_respondeu, relatorio_mes, compromisso_confirmado, compromisso_remarcado
--    Case Manager  familia_relatou, caso_atencao, tarefa_atribuida (inclusive a Administradora
--                  que é CM daquele caso)
--    Profissional  tarefa_atribuida, turno_aberto
--    Administradora resumo_atencao (uma vez por dia)
--    Financeiro    nada
-- 4. Só quem ainda tem perfil ativo e vínculo vigente recebe: a regra vale ao enfileirar e de
--    novo ao enviar (`operacao.avisos_aparelho_reservar`). Conta desativada perde as inscrições.
--
-- "Tarefa atribuída a ele" é a atribuição por conta de `cadastro.tarefa_atribuicao`, criada pela
-- fatia `tarefas-por-conta` (PR #300, migration 20261214800000). Até ela existir, a tarefa guarda
-- o responsável como texto cifrado e não há destinatário a conferir: o trigger só é criado se a
-- tabela já existir. Se aquela fatia for aplicada depois desta, o trigger precisa ser criado na
-- migration dela (registrado em `openspec/changes/avisos-no-aparelho/estado.md`).
--
-- "Caso passou a pedir atenção" usa a regra única da Central (J3, `operacao.motivos_atencao`).
-- Para a varredura sem pessoa autenticada, a regra é separada do alcance: o núcleo
-- `operacao.motivos_atencao_casos` recebe os casos e o envoltório antigo continua aplicando o
-- alcance do chamador, com o mesmo texto e os mesmos grants.
--
-- Reversão: drop dos triggers `avisos_aparelho_*`, das funções `api.avisos_aparelho`,
-- `operacao.avisos_aparelho_*`, `identidade.inscricao_aparelho_liberar`, das tabelas
-- `identidade.inscricao_aparelho`, `operacao.aviso_aparelho_fila`, `operacao.aviso_aparelho_atencao`
-- e dos papéis; `operacao.motivos_atencao` volta ao corpo de 20261208100000. A chave de
-- configuração pode ficar. Preparação local, sem operação remota.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.avisos_aparelho_migrador', current_user, true);

-- Nasce desligado: nada é enfileirado nem enviado até a Administradora ligar em Configuração.
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (gen_random_uuid(), 'ffcm.avisos_aparelho.ativo', 'false'::jsonb, 'booleano',
  'Avisos no aparelho',
  'Permite que cada pessoa receba no celular ou no computador um aviso curto, só com o tipo do acontecimento (sem nome nem conteúdo). Quem quiser silencia pelo próprio aparelho.',
  'administracao')
on conflict (chave) do nothing;

create role ffcmapp_avisos_aparelho_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
-- Dono só da RPC da pessoa: a RLS dele só enxerga as inscrições de `auth_privado.uid()`.
create role ffcmapp_avisos_aparelho_api_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
-- O envio da Edge assume este papel com SET LOCAL ROLE: só reserva a fila e limpa inscrição vencida.
create role ffcmapp_avisos_aparelho_executor nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_avisos_aparelho_owner to current_user with inherit false, set true granted by current_user;
grant usage on schema api, public, cadastro, identidade, operacao, auditoria, auth_privado, bloqueios_auth
  to ffcmapp_avisos_aparelho_owner;
grant create on schema api, operacao to ffcmapp_avisos_aparelho_owner;
grant usage on schema operacao to ffcmapp_avisos_aparelho_executor;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(),
  bloqueios_auth.travar(uuid, uuid), cadastro.case_manager_atual(uuid) to ffcmapp_avisos_aparelho_owner;

-- Inscrição: uma por aparelho (endpoint do serviço de push). O endpoint e as chaves só servem
-- para entregar a este aparelho; não identificam a pessoa fora daqui e não são devolvidos ao
-- navegador. O endereço precisa ser de um serviço de push conhecido: a Edge faz POST nele, e um
-- endereço arbitrário viraria requisição forjada a partir do servidor.
create table identidade.inscricao_aparelho (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuario (id) on delete no action,
  -- A inscrição vale enquanto a sessão que a criou valer: sessão encerrada, revogada ou vencida
  -- não recebe nada e a inscrição sai na varredura (troca de conta sem "Sair" no mesmo aparelho).
  sessao_id uuid not null,
  endpoint text not null unique check (length(endpoint) <= 1024 and endpoint ~ (
    '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com'
    || '|[a-z0-9-]{1,63}\.notify\.windows\.com)/[A-Za-z0-9._~:/?&=%+-]+$')),
  -- P-256 não comprimida (65 bytes) e segredo de 16 bytes, em base64url sem preenchimento.
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  segredo text not null check (segredo ~ '^[A-Za-z0-9_-]{22}$'),
  criado_em timestamptz not null default clock_timestamp()
);
create index inscricao_aparelho_usuario_idx on identidade.inscricao_aparelho (usuario_id, criado_em);
alter table identidade.inscricao_aparelho enable row level security;
revoke all on identidade.inscricao_aparelho from public, anon, authenticated, service_role;

-- Fila: só tipo e rota viajam. `paciente_id` nunca sai do banco; serve para refazer o vínculo.
create table operacao.aviso_aparelho_fila (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references public.usuario (id) on delete no action,
  tipo text not null check (tipo in ('equipe_respondeu', 'relatorio_mes', 'compromisso_confirmado',
    'compromisso_remarcado', 'familia_relatou', 'caso_atencao', 'tarefa_atribuida', 'turno_aberto',
    'resumo_atencao')),
  rota text not null check (rota ~ '^#[a-z0-9/-]{1,120}$'),
  paciente_id uuid references cadastro.paciente (id) on delete no action,
  chave text not null check (length(chave) between 1 and 200),
  criado_em timestamptz not null default clock_timestamp(),
  enviado_em timestamptz,
  unique (usuario_id, tipo, chave)
);
create index aviso_aparelho_fila_pendente_idx on operacao.aviso_aparelho_fila (id) where enviado_em is null;
alter table operacao.aviso_aparelho_fila enable row level security;
revoke all on operacao.aviso_aparelho_fila from public, anon, authenticated, service_role;

-- Último estado observado de "pede atenção" por caso. Só um booleano e o instante da mudança.
create table operacao.aviso_aparelho_atencao (
  paciente_id uuid primary key references cadastro.paciente (id) on delete no action,
  em_atencao boolean not null,
  mudou_em timestamptz not null
);
alter table operacao.aviso_aparelho_atencao enable row level security;
revoke all on operacao.aviso_aparelho_atencao from public, anon, authenticated, service_role;

grant select, insert, update (p256dh, segredo), delete on identidade.inscricao_aparelho
  to ffcmapp_avisos_aparelho_owner;
grant select, insert, update (enviado_em), delete on operacao.aviso_aparelho_fila to ffcmapp_avisos_aparelho_owner;
grant select, insert, update (em_atencao, mudou_em), delete on operacao.aviso_aparelho_atencao
  to ffcmapp_avisos_aparelho_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_avisos_aparelho_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_avisos_aparelho_owner;
grant select (paciente_id, versao, situacao) on cadastro.acompanhamento_caso to ffcmapp_avisos_aparelho_owner;
grant select (id, paciente_id, tipo, autor_usuario_id) on cadastro.diario_registro to ffcmapp_avisos_aparelho_owner;
grant select (diario_registro_id, versao, estado, audiencia, responde_registro_id)
  on cadastro.diario_registro_versao to ffcmapp_avisos_aparelho_owner;
grant select (id, paciente_id) on cadastro.relatorio_mensal_familia to ffcmapp_avisos_aparelho_owner;
grant select (compromisso_id, versao, inicio, fim, audiencia, situacao)
  on cadastro.compromisso_caso_versao to ffcmapp_avisos_aparelho_owner;
grant select (id, paciente_id, profissional_usuario_id, aberto_em, situacao, parametros) on cadastro.turno
  to ffcmapp_avisos_aparelho_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_avisos_aparelho_owner;
grant ffcmapp_avisos_aparelho_api_owner to current_user with inherit false, set true granted by current_user;
grant usage on schema api, public, identidade, operacao, auditoria, auth_privado, bloqueios_auth
  to ffcmapp_avisos_aparelho_api_owner;
grant create on schema api to ffcmapp_avisos_aparelho_api_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(),
  bloqueios_auth.travar(uuid, uuid) to ffcmapp_avisos_aparelho_api_owner;
grant select, insert, update (sessao_id, p256dh, segredo), delete on identidade.inscricao_aparelho
  to ffcmapp_avisos_aparelho_api_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_avisos_aparelho_api_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_avisos_aparelho_api_owner;
grant insert (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_avisos_aparelho_api_owner;

-- As funções internas desta fatia (triggers, varredura, reserva) leem as inscrições e a fila de
-- todos para entregar. A RPC da pessoa tem outro dono, com RLS só das próprias linhas.
create policy avisos_aparelho_inscricao on identidade.inscricao_aparelho for all to ffcmapp_avisos_aparelho_owner
  using (true) with check (exists (select 1 from public.usuario u where u.id = usuario_id and u.ativo));
create policy avisos_aparelho_fila on operacao.aviso_aparelho_fila for all to ffcmapp_avisos_aparelho_owner
  using (true) with check (true);
create policy avisos_aparelho_atencao on operacao.aviso_aparelho_atencao for all to ffcmapp_avisos_aparelho_owner
  using (true) with check (true);
create policy avisos_aparelho_usuario on public.usuario for select to ffcmapp_avisos_aparelho_owner using (true);
create policy avisos_aparelho_vinculo on cadastro.acesso_paciente for select to ffcmapp_avisos_aparelho_owner
  using (revogada_em is null);
create policy avisos_aparelho_acompanhamento on cadastro.acompanhamento_caso for select
  to ffcmapp_avisos_aparelho_owner using (true);
create policy avisos_aparelho_diario on cadastro.diario_registro for select to ffcmapp_avisos_aparelho_owner using (true);
create policy avisos_aparelho_diario_versao on cadastro.diario_registro_versao for select
  to ffcmapp_avisos_aparelho_owner using (true);
create policy avisos_aparelho_relatorio on cadastro.relatorio_mensal_familia for select
  to ffcmapp_avisos_aparelho_owner using (true);
create policy avisos_aparelho_compromisso on cadastro.compromisso_caso_versao for select
  to ffcmapp_avisos_aparelho_owner using (true);
create policy avisos_aparelho_turno on cadastro.turno for select to ffcmapp_avisos_aparelho_owner
  using (situacao = 'aberto');
create policy avisos_aparelho_config on identidade.configuracao_sistema for select to ffcmapp_avisos_aparelho_owner
  using (chave in ('ffcm.avisos_aparelho.ativo', 'ffcm.portal_familia.ativo', 'ffcm.diario.ativo',
    'ffcm.relatorio_mensal.ativo', 'ffcm.agenda_caso.ativo'));
-- RLS da RPC: a pessoa só alcança as próprias inscrições, a própria conta e o interruptor.
create policy avisos_aparelho_inscricao_propria on identidade.inscricao_aparelho for all
  to ffcmapp_avisos_aparelho_api_owner
  using (usuario_id = (select auth_privado.uid()))
  with check (usuario_id = (select auth_privado.uid())
    and exists (select 1 from public.usuario u where u.id = usuario_id and u.ativo));
create policy avisos_aparelho_api_usuario on public.usuario for select to ffcmapp_avisos_aparelho_api_owner
  using (id = (select auth_privado.uid()));
create policy avisos_aparelho_api_config on identidade.configuracao_sistema for select
  to ffcmapp_avisos_aparelho_api_owner using (chave = 'ffcm.avisos_aparelho.ativo');
create policy avisos_aparelho_auditoria on auditoria.evento for insert to ffcmapp_avisos_aparelho_api_owner
  with check (tipo_objeto = 'usuario' and acao = 'api.avisos_aparelho'
    and ((ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null)
      or (ator_usuario_id is null and operador_restrito = 'sistema.auth_nativo' and resultado = 'negado')));

-- Regra de atenção da Central separada do alcance (ver cabeçalho). Mesmo texto da J3; só a
-- delimitação por `auth_privado.uid()` passa para o envoltório.
select set_config('ffcmapp.avisos_aparelho_tinha_central',
  pg_has_role(current_user, 'ffcmapp_central_atencao_owner', 'SET')::text, true);
do $$ begin
  if current_setting('ffcmapp.avisos_aparelho_tinha_central') = 'false' then
    execute format('grant ffcmapp_central_atencao_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
end $$;
grant create on schema operacao to ffcmapp_central_atencao_owner;
set local role ffcmapp_central_atencao_owner;

create function operacao.motivos_atencao_casos(p_paciente_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' set row_security = on as $$
with parametros as (
  select (statement_timestamp() at time zone 'America/Sao_Paulo')::date as hoje,
    coalesce((select (c.valor #>> '{}')::integer from identidade.configuracao_sistema c
      where c.chave = 'ffcm.atencao.dias_sem_registro' and jsonb_typeof(c.valor) = 'number'
        and (c.valor #>> '{}') ~ '^[1-9][0-9]{0,2}$'), 7) as dias
), casos as materialized (
  select p.id, p.criado_em from cadastro.paciente p
  where p.id = any (p_paciente_ids) and cardinality(p_paciente_ids) <= 2000
    and coalesce((select s.situacao from cadastro.acompanhamento_caso s where s.paciente_id = p.id
      order by s.versao desc limit 1), 'ativo') not in ('encerrado', 'transferido')
), vigentes as materialized (
  select r.id, r.paciente_id, r.tipo, r.criado_em as registrado_em, v.criado_em as vigente_em,
    v.audiencia, v.retorno_solicitado, v.responde_registro_id
  from cadastro.diario_registro r
  cross join lateral (
    select x.estado, x.audiencia, x.retorno_solicitado, x.responde_registro_id, x.criado_em
    from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
    order by x.versao desc limit 1
  ) v
  where r.paciente_id in (select c.id from casos c) and v.estado in ('publicado', 'retificado')
), pendencia as (
  select c.id as paciente_id, min(case
      when d->>'tipo' = 'revisao_proxima' then substr(d->>'chave_origem', 9)::date
      when d->>'tipo' = 'tarefa_atrasada'
        then ((d->>'tratada_em')::timestamptz at time zone 'America/Sao_Paulo')::date
      else nullif(d->>'desde', '')::date end) as desde
  from casos c
  cross join lateral jsonb_array_elements(cadastro.sinal_operacional_caso(c.id)->'pendencias') d
  where d->>'estado' <> 'resolvida'
    and case when d->>'tipo' = 'revisao_proxima'
      then substr(d->>'chave_origem', 9)::date < (select hoje from parametros) else true end
  group by c.id
), familia as (
  select f.paciente_id, min(f.registrado_em) as desde from vigentes f
  where f.tipo = 'relato_familiar' and f.retorno_solicitado
    and not exists (select 1 from vigentes e where e.responde_registro_id = f.id
      and e.tipo = 'evolucao_profissional' and e.audiencia = 'equipe_e_familia')
  group by f.paciente_id
), registro as (
  select c.id as paciente_id, c.criado_em, greatest(
    (select max(v.vigente_em) from vigentes v where v.paciente_id = c.id and v.tipo = 'evolucao_profissional'),
    (select max(t.encerrado_em) from cadastro.turno t where t.paciente_id = c.id)) as ultimo
  from casos c
), motivos as (
  select p.paciente_id, 'pendencia_vencida' as motivo, p.desde from pendencia p
  union all
  select f.paciente_id, 'familia_sem_retorno', (f.desde at time zone 'America/Sao_Paulo')::date from familia f
  union all
  select r.paciente_id, 'sem_registro', (r.ultimo at time zone 'America/Sao_Paulo')::date from registro r
  where (select hoje from parametros)
    - (coalesce(r.ultimo, r.criado_em) at time zone 'America/Sao_Paulo')::date > (select dias from parametros)
  union all
  select e.paciente_id, e.motivo, e.desde
  from operacao.motivos_atencao_extensao(array(select c.id from casos c)) e
  where e.paciente_id in (select c.id from casos c)
)
select coalesce(jsonb_agg(jsonb_build_object('paciente_id', m.paciente_id, 'motivos', m.lista)
  order by m.quantidade desc, m.mais_antigo nulls first, m.paciente_id), '[]'::jsonb)
from (
  select x.paciente_id, count(*) as quantidade, min(x.desde) as mais_antigo,
    jsonb_agg(jsonb_build_object('motivo', x.motivo, 'desde', to_char(x.desde, 'YYYY-MM-DD'))
      order by x.motivo) as lista
  from motivos x group by x.paciente_id
) m
$$;
revoke all on function operacao.motivos_atencao_casos(uuid[]) from public, anon, authenticated, service_role;
grant execute on function operacao.motivos_atencao_casos(uuid[]) to ffcmapp_avisos_aparelho_owner;

-- Envoltório com o alcance de sempre (Administradora ativa: todos; demais: vínculo vigente).
create or replace function operacao.motivos_atencao(p_paciente_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' set row_security = on as $$
  with administradora as (
    select exists (select 1 from public.usuario u
      where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'administrador') as e
  )
  select operacao.motivos_atencao_casos(array(
    select p.id from unnest(p_paciente_ids) p(id), administradora
    where cardinality(p_paciente_ids) <= 2000
      and (administradora.e or exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = p.id and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null))))
$$;

select set_config('role', current_setting('ffcmapp.avisos_aparelho_migrador'), true);
revoke create on schema operacao from ffcmapp_central_atencao_owner;
do $$ begin
  if current_setting('ffcmapp.avisos_aparelho_tinha_central') = 'false' then
    execute format('revoke ffcmapp_central_atencao_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;

-- Transferência de aparelho: o mesmo navegador entregue por outra conta não pode continuar
-- recebendo os avisos da anterior. Quem apresenta o endpoint prova estar no aparelho (o
-- endpoint é uma URL de capacidade). Dona da tabela, sem grant a ninguém além do owner.
create function identidade.inscricao_aparelho_liberar(p_endpoint text, p_usuario uuid) returns void
language sql security definer set search_path = '' as $$
  delete from identidade.inscricao_aparelho where endpoint = p_endpoint and usuario_id <> p_usuario
$$;
revoke all on function identidade.inscricao_aparelho_liberar(text, uuid) from public, anon, authenticated, service_role;
grant execute on function identidade.inscricao_aparelho_liberar(text, uuid) to ffcmapp_avisos_aparelho_api_owner;

-- Sessão ainda vigente: existe no Auth, não venceu e não foi revogada nem encerrada no app.
create function identidade.sessao_aparelho_vigente(p_sessao uuid, p_usuario uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions s where s.id = p_sessao and s.user_id = p_usuario
      and (s.not_after is null or s.not_after > clock_timestamp()))
    and not exists (select 1 from identidade.sessao x where x.session_id = p_sessao
      and (x.revogada_em is not null or x.encerrada_em is not null))
$$;
revoke all on function identidade.sessao_aparelho_vigente(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function identidade.sessao_aparelho_vigente(uuid, uuid) to ffcmapp_avisos_aparelho_owner;

set local role ffcmapp_avisos_aparelho_owner;

-- Perfil que pode receber cada tipo. Fonte única para enfileirar e para enviar.
create function operacao.avisos_aparelho_perfil(p_tipo text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_tipo in ('equipe_respondeu', 'relatorio_mes', 'compromisso_confirmado', 'compromisso_remarcado')
      then 'familia'
    when p_tipo in ('familia_relatou', 'caso_atencao', 'tarefa_atribuida', 'turno_aberto') then 'profissional'
    when p_tipo = 'resumo_atencao' then 'administrador'
  end
$$;

-- Quem pode receber agora: perfil do tipo e vínculo vigente com o caso. A Administradora que é
-- CM (titular ou substituta) de um caso recebe também os avisos de CM daquele caso (decisão do
-- dono, 06/12/2026). Fonte única para enfileirar e para enviar.
create function operacao.avisos_aparelho_pode_receber(p_usuario uuid, p_tipo text, p_paciente uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.usuario u where u.id = p_usuario and u.ativo and (
    (u.perfil = operacao.avisos_aparelho_perfil(p_tipo)
      and (p_paciente is null or exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = p_paciente and a.usuario_id = p_usuario and a.revogada_em is null)))
    or (u.perfil = 'administrador' and p_paciente is not null
      and p_tipo in ('familia_relatou', 'caso_atencao', 'tarefa_atribuida')
      and exists (select 1 from cadastro.case_manager_atual(p_paciente) c where c.usuario_id = p_usuario))))
$$;

create function operacao.avisos_aparelho_ligado(p_chaves text[]) returns boolean
language sql stable set search_path = '' as $$
  select count(*) = cardinality(p_chaves) + 1 from identidade.configuracao_sistema c
  where c.valor = 'true'::jsonb and (c.chave = 'ffcm.avisos_aparelho.ativo' or c.chave = any (p_chaves))
$$;

-- Enfileira um aviso se a pessoa ainda pode recebê-lo e tem ao menos um aparelho inscrito.
create function operacao.avisos_aparelho_enfileirar(
  p_usuario uuid, p_tipo text, p_rota text, p_paciente uuid, p_chave text
) returns void language sql security definer set search_path = '' set row_security = on as $$
  insert into operacao.aviso_aparelho_fila (usuario_id, tipo, rota, paciente_id, chave)
  select p_usuario, p_tipo, p_rota, p_paciente, p_chave
  where operacao.avisos_aparelho_pode_receber(p_usuario, p_tipo, p_paciente)
    and exists (select 1 from identidade.inscricao_aparelho i where i.usuario_id = p_usuario)
  on conflict (usuario_id, tipo, chave) do nothing
$$;

-- Diário: relato da família publicado vai ao CM (titular e substituto vigente); evolução da equipe
-- que responde a um relato, com audiência familiar, vai a quem escreveu o relato. A chave é o
-- registro: retificar não avisa de novo.
create function operacao.avisos_aparelho_diario() returns trigger
language plpgsql security definer set search_path = '' set row_security = on as $$
declare r record; original record;
begin
  if new.estado not in ('publicado', 'retificado') or not operacao.avisos_aparelho_ligado(array['ffcm.diario.ativo']) then
    return null;
  end if;
  select d.id, d.paciente_id, d.tipo into r from cadastro.diario_registro d where d.id = new.diario_registro_id;
  if r.tipo = 'relato_familiar' then
    perform operacao.avisos_aparelho_enfileirar(c.usuario_id, 'familia_relatou',
      '#paciente/' || r.paciente_id || '/diario', r.paciente_id, r.id::text)
    from cadastro.case_manager_atual(r.paciente_id) c;
  elsif r.tipo = 'evolucao_profissional' and new.audiencia = 'equipe_e_familia'
    and new.responde_registro_id is not null
    and operacao.avisos_aparelho_ligado(array['ffcm.diario.ativo', 'ffcm.portal_familia.ativo']) then
    select o.autor_usuario_id into original from cadastro.diario_registro o
      where o.id = new.responde_registro_id and o.paciente_id = r.paciente_id and o.tipo = 'relato_familiar';
    if found then
      perform operacao.avisos_aparelho_enfileirar(original.autor_usuario_id, 'equipe_respondeu',
        '#paciente/' || r.paciente_id || '/diario', r.paciente_id, r.id::text);
    end if;
  end if;
  return null;
exception when others then
  -- O aviso nunca desfaz o registro clínico. Só o código do erro vai ao log.
  raise warning 'AVISOS_APARELHO_DIARIO %', sqlstate;
  return null;
end $$;

-- Relatório do mês publicado: família com vínculo vigente, uma vez por relatório.
create function operacao.avisos_aparelho_relatorio() returns trigger
language plpgsql security definer set search_path = '' set row_security = on as $$
declare caso uuid;
begin
  if new.estado <> 'publicado'
    or not operacao.avisos_aparelho_ligado(array['ffcm.relatorio_mensal.ativo', 'ffcm.portal_familia.ativo']) then
    return null;
  end if;
  select r.paciente_id into caso from cadastro.relatorio_mensal_familia r where r.id = new.relatorio_id;
  perform operacao.avisos_aparelho_enfileirar(a.usuario_id, 'relatorio_mes',
    '#paciente/' || caso || '/relatorio-mensal', caso, new.relatorio_id::text)
  from (select distinct x.usuario_id from cadastro.acesso_paciente x
    where x.paciente_id = caso and x.revogada_em is null) a;
  return null;
exception when others then
  raise warning 'AVISOS_APARELHO_RELATORIO %', sqlstate;
  return null;
end $$;

-- Compromisso visível à família: passou a valer para ela (confirmado) ou mudou de horário
-- (remarcado). Cancelamento e mudança de outro campo não avisam.
create function operacao.avisos_aparelho_compromisso() returns trigger
language plpgsql security definer set search_path = '' set row_security = on as $$
declare anterior record; tipo text;
begin
  if new.situacao <> 'previsto' or new.audiencia <> 'equipe_e_familia'
    or not operacao.avisos_aparelho_ligado(array['ffcm.agenda_caso.ativo', 'ffcm.portal_familia.ativo']) then
    return null;
  end if;
  select v.inicio, v.fim, v.audiencia, v.situacao into anterior from cadastro.compromisso_caso_versao v
    where v.compromisso_id = new.compromisso_id and v.versao = new.versao - 1;
  if not found or anterior.audiencia <> 'equipe_e_familia' or anterior.situacao <> 'previsto' then
    tipo := 'compromisso_confirmado';
  elsif (anterior.inicio, anterior.fim) is distinct from (new.inicio, new.fim) then
    tipo := 'compromisso_remarcado';
  else
    return null;
  end if;
  perform operacao.avisos_aparelho_enfileirar(a.usuario_id, tipo,
    '#paciente/' || new.paciente_id || '/agenda-familiar/' || new.compromisso_id, new.paciente_id,
    new.compromisso_id || ':' || new.versao)
  from (select distinct x.usuario_id from cadastro.acesso_paciente x
    where x.paciente_id = new.paciente_id and x.revogada_em is null) a;
  return null;
exception when others then
  raise warning 'AVISOS_APARELHO_COMPROMISSO %', sqlstate;
  return null;
end $$;

-- Tarefa atribuída por conta a outra pessoa. Atribuir a si não avisa. Lê só a linha nova.
create function operacao.avisos_aparelho_tarefa() returns trigger
language plpgsql security definer set search_path = '' set row_security = on as $$
begin
  if new.responsavel_usuario_id is distinct from new.ator_usuario_id and operacao.avisos_aparelho_ligado('{}') then
    perform operacao.avisos_aparelho_enfileirar(new.responsavel_usuario_id, 'tarefa_atribuida',
      '#paciente/' || new.paciente_id || '/tarefas', new.paciente_id, new.tarefa_id || ':' || new.versao);
  end if;
  return null;
exception when others then
  raise warning 'AVISOS_APARELHO_TAREFA %', sqlstate;
  return null;
end $$;

-- Conta desativada (revogação de conta gerenciada, desligamento): perde os aparelhos e a fila.
create function operacao.avisos_aparelho_conta() returns trigger
language plpgsql security definer set search_path = '' set row_security = on as $$
begin
  if old.ativo and not new.ativo then
    delete from identidade.inscricao_aparelho where usuario_id = new.id;
    delete from operacao.aviso_aparelho_fila where usuario_id = new.id;
  end if;
  return null;
end $$;

-- Varredura periódica (pg_cron): turno aberto além da duração prevista e da tolerância, e caso
-- que passou a pedir atenção. Na primeira observação de um caso, só registra o estado.
create function operacao.avisos_aparelho_varrer() returns void
language plpgsql security definer set search_path = '' set row_security = on as $$
declare caso record; lote uuid[]; pedem_atencao uuid[] := '{}';
begin
  delete from operacao.aviso_aparelho_fila where criado_em < clock_timestamp() - interval '7 days';
  delete from identidade.inscricao_aparelho i
    where not identidade.sessao_aparelho_vigente(i.sessao_id, i.usuario_id);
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

-- Resumo diário da Administradora: um aviso por dia se algum caso passou a pedir atenção nas
-- últimas 24 horas. Nem a quantidade viaja; a Central mostra o detalhe.
create function operacao.avisos_aparelho_resumo_diario() returns void
language sql security definer set search_path = '' set row_security = on as $$
  select operacao.avisos_aparelho_enfileirar(u.id, 'resumo_atencao', '#home', null,
    to_char(clock_timestamp() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'))
  from public.usuario u
  where u.ativo and u.perfil = 'administrador' and operacao.avisos_aparelho_ligado('{}')
    and exists (select 1 from operacao.aviso_aparelho_atencao a
      where a.em_atencao and a.mudou_em > clock_timestamp() - interval '24 hours')
$$;

-- Envio: reserva até `p_limite` avisos pendentes e devolve o que entregar. A elegibilidade é
-- conferida de novo aqui: perfil ativo, vínculo vigente e interruptor. Aviso reservado sai da
-- fila de pendentes mesmo se não houver a quem entregar (entrega no máximo uma vez).
create function operacao.avisos_aparelho_reservar(p_limite integer) returns jsonb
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
    and identidade.sessao_aparelho_vigente(i.sessao_id, i.usuario_id)
  where operacao.avisos_aparelho_ligado('{}')
    and operacao.avisos_aparelho_pode_receber(m.usuario_id, m.tipo, m.paciente_id)
$$;

-- O serviço de push respondeu 404/410: a inscrição venceu e sai.
create function operacao.avisos_aparelho_vencidas(p_inscricoes uuid[]) returns integer
language sql volatile security definer set search_path = '' set row_security = on as $$
  with removidas as (
    delete from identidade.inscricao_aparelho where id = any (p_inscricoes[1:500]) returning 1
  ) select count(*)::integer from removidas
$$;

revoke all on function operacao.avisos_aparelho_perfil(text), operacao.avisos_aparelho_ligado(text[]),
  operacao.avisos_aparelho_pode_receber(uuid, text, uuid),
  operacao.avisos_aparelho_enfileirar(uuid, text, text, uuid, text), operacao.avisos_aparelho_diario(),
  operacao.avisos_aparelho_relatorio(), operacao.avisos_aparelho_compromisso(),
  operacao.avisos_aparelho_tarefa(), operacao.avisos_aparelho_conta(), operacao.avisos_aparelho_varrer(),
  operacao.avisos_aparelho_resumo_diario(), operacao.avisos_aparelho_reservar(integer),
  operacao.avisos_aparelho_vencidas(uuid[]) from public, anon, authenticated, service_role;
grant execute on function operacao.avisos_aparelho_ligado(text[]) to ffcmapp_avisos_aparelho_api_owner;
grant execute on function operacao.avisos_aparelho_reservar(integer), operacao.avisos_aparelho_vencidas(uuid[])
  to ffcmapp_avisos_aparelho_executor;
-- O migrador agenda a varredura e o resumo (migration seguinte) e cria os triggers abaixo.
do $$ begin
  execute format('grant execute on function operacao.avisos_aparelho_varrer(), '
    || 'operacao.avisos_aparelho_resumo_diario(), operacao.avisos_aparelho_diario(), '
    || 'operacao.avisos_aparelho_relatorio(), operacao.avisos_aparelho_compromisso(), '
    || 'operacao.avisos_aparelho_tarefa(), operacao.avisos_aparelho_conta() to %I',
    current_setting('ffcmapp.avisos_aparelho_migrador'));
end $$;

select set_config('role', current_setting('ffcmapp.avisos_aparelho_migrador'), true);
set local role ffcmapp_avisos_aparelho_api_owner;

-- API da própria pessoa: consultar se está ligado, inscrever este aparelho e desligá-lo.
create function api.avisos_aparelho(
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
      or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
        and (s.not_after is null or s.not_after > clock_timestamp())) then
      erro := 'nao_autenticado'; exit autorizar;
    end if;
    select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo;
    -- Desligar é sempre permitido à própria conta autenticada; ligar exige perfil que recebe algo.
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
revoke all on function api.avisos_aparelho(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.avisos_aparelho(uuid, uuid, text, jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.avisos_aparelho_migrador'), true);

create trigger avisos_aparelho_diario after insert on cadastro.diario_registro_versao
  for each row execute function operacao.avisos_aparelho_diario();
create trigger avisos_aparelho_relatorio after insert on cadastro.relatorio_mensal_familia_versao
  for each row execute function operacao.avisos_aparelho_relatorio();
create trigger avisos_aparelho_compromisso after insert on cadastro.compromisso_caso_versao
  for each row execute function operacao.avisos_aparelho_compromisso();
do $$ begin
  if to_regclass('cadastro.tarefa_atribuicao') is not null then
    create trigger avisos_aparelho_tarefa after insert on cadastro.tarefa_atribuicao
      for each row execute function operacao.avisos_aparelho_tarefa();
  end if;
end $$;
create trigger avisos_aparelho_conta after update of ativo on public.usuario
  for each row execute function operacao.avisos_aparelho_conta();

revoke create on schema api, operacao from ffcmapp_avisos_aparelho_owner;
revoke create on schema api from ffcmapp_avisos_aparelho_api_owner;
revoke ffcmapp_avisos_aparelho_owner from current_user granted by current_user;
revoke ffcmapp_avisos_aparelho_api_owner from current_user granted by current_user;
commit;
