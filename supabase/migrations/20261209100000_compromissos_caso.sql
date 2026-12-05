-- J5 e J6 (FR-104, FR-105): compromissos do caso nascidos no sistema e remarcação pedida pela família.
-- Rollback operacional: desligar ffcm.agenda_caso.ativo (as RPCs passam a responder nao_encontrado).
-- Remoção completa: supabase/drafts/20261209100000_compromissos_caso_rollback.sql.
-- Texto livre (local, motivos) chega cifrado pela Edge; o banco guarda só envelopes e metadados.
-- O local é ligado ao compromisso (AAD registro = id do compromisso), para atravessar versões.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.compromissos_migrador', current_user, true);

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (
  gen_random_uuid(), 'ffcm.agenda_caso.ativo', 'false'::jsonb, 'booleano',
  'Compromissos do caso',
  'Permite à equipe criar e alterar compromissos do caso na Agenda, leva à família os compromissos visíveis a ela e recebe pedidos de remarcação.',
  'administracao'
);

create table cadastro.compromisso_caso (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente (id) on delete no action,
  criado_por_usuario_id uuid not null references public.usuario (id) on delete no action,
  criado_em timestamptz not null default clock_timestamp(),
  unique (id, paciente_id)
);
create index compromisso_caso_paciente_idx on cadastro.compromisso_caso (paciente_id);
create index compromisso_caso_criador_idx on cadastro.compromisso_caso (criado_por_usuario_id);

create table cadastro.compromisso_caso_versao (
  id uuid primary key,
  compromisso_id uuid not null,
  paciente_id uuid not null,
  versao integer not null check (versao between 1 and 100000),
  tipo text not null check (tipo in ('sessao', 'consulta', 'visita', 'reuniao')),
  profissional_usuario_id uuid not null references public.usuario (id) on delete no action,
  inicio timestamptz not null,
  fim timestamptz not null,
  modalidade text not null check (modalidade in ('presencial', 'online', 'telefone')),
  local_cifrado jsonb,
  audiencia text not null check (audiencia in ('equipe', 'equipe_e_familia')),
  situacao text not null check (situacao in ('previsto', 'cancelado')),
  pedido_remarcacao_id uuid,
  autor_usuario_id uuid not null references public.usuario (id) on delete no action,
  criado_em timestamptz not null default clock_timestamp(),
  foreign key (compromisso_id, paciente_id) references cadastro.compromisso_caso (id, paciente_id),
  unique (compromisso_id, versao),
  check (inicio > '2000-01-01'::timestamptz and fim > inicio and fim <= inicio + interval '24 hours'),
  check (local_cifrado is null or (
    jsonb_typeof(local_cifrado) = 'object'
    and local_cifrado - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and local_cifrado ->> 'formato' = '1'
    and nullif(local_cifrado ->> 'key_id', '') is not null
    and nullif(local_cifrado ->> 'nonce', '') is not null
    and nullif(local_cifrado ->> 'ciphertext', '') is not null
    and nullif(local_cifrado ->> 'tag', '') is not null
  ) is true)
);
create index compromisso_versao_paciente_inicio_idx on cadastro.compromisso_caso_versao (paciente_id, inicio);
create index compromisso_versao_profissional_idx on cadastro.compromisso_caso_versao (profissional_usuario_id);
create index compromisso_versao_autor_idx on cadastro.compromisso_caso_versao (autor_usuario_id);

create table cadastro.pedido_remarcacao (
  id uuid primary key,
  compromisso_id uuid not null,
  paciente_id uuid not null,
  versao_compromisso integer not null check (versao_compromisso > 0),
  solicitante_usuario_id uuid not null references public.usuario (id) on delete no action,
  motivo_cifrado jsonb not null,
  sugestao_inicio timestamptz,
  criado_em timestamptz not null default clock_timestamp(),
  estado text not null default 'aberto' check (estado in ('aberto', 'aceito', 'recusado', 'expirado')),
  decidido_por_usuario_id uuid references public.usuario (id) on delete no action,
  decidido_em timestamptz,
  motivo_decisao_cifrado jsonb,
  versao_resultante integer,
  foreign key (compromisso_id, paciente_id) references cadastro.compromisso_caso (id, paciente_id),
  foreign key (compromisso_id, versao_compromisso)
    references cadastro.compromisso_caso_versao (compromisso_id, versao),
  check (sugestao_inicio is null or sugestao_inicio > '2000-01-01'::timestamptz),
  check ((estado = 'aberto') = (decidido_em is null)),
  check (estado <> 'aceito' or (decidido_por_usuario_id is not null and versao_resultante > versao_compromisso)),
  check (estado <> 'recusado' or (decidido_por_usuario_id is not null and motivo_decisao_cifrado is not null)),
  check (estado = 'aceito' or versao_resultante is null),
  check (estado = 'recusado' or motivo_decisao_cifrado is null),
  check ((
    jsonb_typeof(motivo_cifrado) = 'object'
    and motivo_cifrado - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and motivo_cifrado ->> 'formato' = '1'
  ) is true),
  check (motivo_decisao_cifrado is null or (
    jsonb_typeof(motivo_decisao_cifrado) = 'object'
    and motivo_decisao_cifrado - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and motivo_decisao_cifrado ->> 'formato' = '1'
  ) is true)
);
-- Um pedido aberto por compromisso: a fila do CM não acumula duplicatas da mesma família.
create unique index pedido_remarcacao_aberto_idx on cadastro.pedido_remarcacao (compromisso_id)
  where estado = 'aberto';
create index pedido_remarcacao_paciente_idx on cadastro.pedido_remarcacao (paciente_id, estado);
create index pedido_remarcacao_solicitante_idx on cadastro.pedido_remarcacao (solicitante_usuario_id);
create index pedido_remarcacao_decisor_idx on cadastro.pedido_remarcacao (decidido_por_usuario_id)
  where decidido_por_usuario_id is not null;
create index pedido_remarcacao_versao_idx on cadastro.pedido_remarcacao (compromisso_id, versao_compromisso);

alter table cadastro.compromisso_caso_versao add constraint compromisso_versao_pedido_fk
  foreign key (pedido_remarcacao_id) references cadastro.pedido_remarcacao (id);
create index compromisso_versao_pedido_idx on cadastro.compromisso_caso_versao (pedido_remarcacao_id)
  where pedido_remarcacao_id is not null;

-- Versões e cabeças são append-only. O pedido só sai de "aberto" uma vez, sem trocar o conteúdo.
create function cadastro.compromisso_caso_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '42501', message = 'REGISTRO_IMUTAVEL';
end $$;
create function cadastro.pedido_remarcacao_transicao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.estado <> 'aberto' or new.estado = 'aberto'
    or (new.id, new.compromisso_id, new.paciente_id, new.versao_compromisso, new.solicitante_usuario_id,
      new.motivo_cifrado, new.sugestao_inicio, new.criado_em)
      is distinct from (old.id, old.compromisso_id, old.paciente_id, old.versao_compromisso,
      old.solicitante_usuario_id, old.motivo_cifrado, old.sugestao_inicio, old.criado_em) then
    raise exception using errcode = '42501', message = 'REGISTRO_IMUTAVEL';
  end if;
  return new;
end $$;
revoke all on function cadastro.compromisso_caso_imutavel(), cadastro.pedido_remarcacao_transicao()
  from public, anon, authenticated, service_role;
create trigger compromisso_caso_imutavel before update or delete on cadastro.compromisso_caso
  for each row execute function cadastro.compromisso_caso_imutavel();
create trigger compromisso_caso_versao_imutavel before update or delete on cadastro.compromisso_caso_versao
  for each row execute function cadastro.compromisso_caso_imutavel();
create trigger pedido_remarcacao_transicao before update or delete on cadastro.pedido_remarcacao
  for each row execute function cadastro.pedido_remarcacao_transicao();

alter table cadastro.compromisso_caso enable row level security;
alter table cadastro.compromisso_caso_versao enable row level security;
alter table cadastro.pedido_remarcacao enable row level security;
revoke all on cadastro.compromisso_caso, cadastro.compromisso_caso_versao, cadastro.pedido_remarcacao
  from public, anon, authenticated, service_role;

-- Owner exclusivo das funções abaixo: sem login, sem bypass de RLS e sem membros.
create role ffcmapp_compromissos_caso_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_compromissos_caso_owner to current_user with inherit false, set true;
grant usage on schema public, cadastro, identidade, auditoria, auth_privado to ffcmapp_compromissos_caso_owner;
grant usage, create on schema api, operacao to ffcmapp_compromissos_caso_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), cadastro.case_manager_atual(uuid)
  to ffcmapp_compromissos_caso_owner;

do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner',
    'ffcmapp_sessao_familiar_owner'] loop
    if not pg_has_role(current_user, papel, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
      concedidos := array_append(concedidos, papel);
    end if;
  end loop;
  perform set_config('ffcmapp.compromissos_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_compromissos_caso_owner;
select set_config('role', current_setting('ffcmapp.compromissos_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_compromissos_caso_owner;
select set_config('role', current_setting('ffcmapp.compromissos_migrador'), true);
set local role ffcmapp_sessao_familiar_owner;
grant execute on function api.consultar_sessao_familiar_nativa(uuid) to ffcmapp_compromissos_caso_owner;
select set_config('role', current_setting('ffcmapp.compromissos_migrador'), true);

grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_compromissos_caso_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_compromissos_caso_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_compromissos_caso_owner;
grant select (id, nome_cifrado, nome_preferencia_cifrado, versao) on cadastro.paciente
  to ffcmapp_compromissos_caso_owner;
grant select (operacao_id, usuario_id, nome_cifrado, estado) on identidade.acesso_gerenciado
  to ffcmapp_compromissos_caso_owner;
grant select (id, usuario_id, email_cifrado, metodo, estado) on identidade.concessao_equipe
  to ffcmapp_compromissos_caso_owner;
grant select, insert on cadastro.compromisso_caso, cadastro.compromisso_caso_versao
  to ffcmapp_compromissos_caso_owner;
grant select, insert, update (estado, decidido_por_usuario_id, decidido_em, motivo_decisao_cifrado, versao_resultante)
  on cadastro.pedido_remarcacao to ffcmapp_compromissos_caso_owner;
grant insert (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, paciente_id,
  versao_objeto, resultado, request_id)
  on auditoria.evento to ffcmapp_compromissos_caso_owner;

create policy compromissos_configuracao on identidade.configuracao_sistema for select
  to ffcmapp_compromissos_caso_owner using (chave in ('ffcm.agenda_caso.ativo', 'ffcm.portal_familia.ativo'));
create policy compromissos_usuario on public.usuario for select to ffcmapp_compromissos_caso_owner using (true);
-- Vínculos vigentes de qualquer pessoa: o profissional indicado precisa estar no caso.
create policy compromissos_vinculo on cadastro.acesso_paciente for select to ffcmapp_compromissos_caso_owner
  using (revogada_em is null);
create policy compromissos_paciente on cadastro.paciente for select to ffcmapp_compromissos_caso_owner using (true);
create policy compromissos_nome on identidade.acesso_gerenciado for select to ffcmapp_compromissos_caso_owner
  using (estado = 'ativo');
create policy compromissos_email on identidade.concessao_equipe for select to ffcmapp_compromissos_caso_owner
  using (estado = 'vinculada' and metodo = 'google_workspace');
create policy compromissos_cabeca_ler on cadastro.compromisso_caso for select
  to ffcmapp_compromissos_caso_owner using (true);
create policy compromissos_cabeca_criar on cadastro.compromisso_caso for insert
  to ffcmapp_compromissos_caso_owner with check (criado_por_usuario_id = (select auth_privado.uid()));
create policy compromissos_versao_ler on cadastro.compromisso_caso_versao for select
  to ffcmapp_compromissos_caso_owner using (true);
create policy compromissos_versao_criar on cadastro.compromisso_caso_versao for insert
  to ffcmapp_compromissos_caso_owner with check (autor_usuario_id = (select auth_privado.uid()));
create policy compromissos_pedido_ler on cadastro.pedido_remarcacao for select
  to ffcmapp_compromissos_caso_owner using (true);
create policy compromissos_pedido_criar on cadastro.pedido_remarcacao for insert
  to ffcmapp_compromissos_caso_owner with check (solicitante_usuario_id = (select auth_privado.uid()));
-- A expiração automática (alteração pela equipe) não tem decisor; a decisão registra quem decidiu.
create policy compromissos_pedido_decidir on cadastro.pedido_remarcacao for update
  to ffcmapp_compromissos_caso_owner using (estado = 'aberto')
  with check ((estado = 'expirado' and decidido_por_usuario_id is null)
    or decidido_por_usuario_id = (select auth_privado.uid()));
create policy compromissos_auditoria on auditoria.evento for insert to ffcmapp_compromissos_caso_owner with check (
  acao in ('api.listar_compromissos_caso', 'api.criar_compromisso_caso', 'api.alterar_compromisso_caso',
    'api.listar_remarcacoes_caso', 'api.decidir_remarcacao', 'api.listar_compromissos_familia',
    'api.pedir_remarcacao')
  and tipo_objeto in ('agenda', 'compromisso_caso', 'pedido_remarcacao')
  and ((ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null)
    or (ator_usuario_id is null and operador_restrito = 'sistema.auth_nativo' and resultado = 'negado'))
);

set local role ffcmapp_compromissos_caso_owner;

-- Sessão nativa, atestado da Edge (30 s) e identidade do pedido. Mesmo contrato de api.agenda_periodo.
create function operacao.compromissos_autenticar(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb, p_operacao text, p_familia boolean,
  out ator uuid, out perfil text, out erro text
) language plpgsql set search_path = '' as $$
declare
  sessao jsonb;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
begin
  ator := auth_privado.uid();
  if p_sessao_id is null or p_request_id is null or ator is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    erro := 'nao_autenticado'; return;
  end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  if sessao is null and p_familia then
    sessao := api.consultar_sessao_familiar_nativa(p_request_id);
  end if;
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    erro := 'nao_autenticado'; return;
  end if;
  if pg_column_size(p_comando) > 16384
    or jsonb_typeof(entrada) is distinct from 'object'
    or jsonb_typeof(atestado) is distinct from 'object'
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from p_operacao
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    erro := 'sem_permissao'; return;
  end if;
  begin
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
  exception when others then
    erro := 'sem_permissao'; return;
  end;
  if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
    or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
    or expira - emitido > interval '30 seconds' then
    erro := 'sem_permissao';
  end if;
end $$;

create function operacao.compromisso_ativo(p_familia boolean) returns boolean
language sql stable set search_path = '' as $$
  select count(*) = case when p_familia then 2 else 1 end
  from identidade.configuracao_sistema c
  where c.valor = 'true'::jsonb
    and (c.chave = 'ffcm.agenda_caso.ativo' or (p_familia and c.chave = 'ffcm.portal_familia.ativo'))
$$;

-- Quem gere o caso: Administradora, CM titular ou substituto vigente.
create function operacao.compromisso_gere(p_ator uuid, p_perfil text, p_caso uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_perfil = 'administrador'
    or (p_perfil = 'profissional' and exists (
      select 1 from cadastro.case_manager_atual(p_caso) c where c.usuario_id = p_ator)
      and exists (select 1 from cadastro.acesso_paciente a
        where a.paciente_id = p_caso and a.usuario_id = p_ator and a.revogada_em is null))
$$;

create function operacao.compromisso_vinculado(p_ator uuid, p_perfil text, p_caso uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_perfil = 'administrador' or (p_perfil = 'profissional' and exists (
    select 1 from cadastro.acesso_paciente a
    where a.paciente_id = p_caso and a.usuario_id = p_ator and a.revogada_em is null))
$$;

create function operacao.compromisso_envelope_valido(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p) = 'object'
    and p - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and p->>'formato' = '1'
    and nullif(p->>'key_id', '') is not null and nullif(p->>'nonce', '') is not null
    and nullif(p->>'ciphertext', '') is not null and nullif(p->>'tag', '') is not null, false)
$$;

-- Versão vigente de cada compromisso. A seleção precede qualquer filtro de audiência ou situação.
create function operacao.compromissos_vigentes(p_casos uuid[])
returns setof cadastro.compromisso_caso_versao
language sql stable set search_path = '' as $$
  select distinct on (v.compromisso_id) v.*
  from cadastro.compromisso_caso_versao v
  where v.paciente_id = any(p_casos)
  order by v.compromisso_id, v.versao desc
$$;

create function operacao.compromissos_nomes_equipe(p_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ids.id,
    'nome', case when g.operacao_id is not null
      then jsonb_build_object('id', g.operacao_id, 'campo', 'nome', 'conteudo', g.nome_cifrado)
      when c.id is not null then jsonb_build_object('id', c.id, 'campo', 'email', 'conteudo', c.email_cifrado) end
  )), '[]'::jsonb)
  from (select distinct unnest(p_ids) as id) ids
  left join lateral (
    select x.operacao_id, x.nome_cifrado from identidade.acesso_gerenciado x
    where x.usuario_id = ids.id and x.estado = 'ativo' order by x.operacao_id limit 1
  ) g on true
  left join lateral (
    select x.id, x.email_cifrado from identidade.concessao_equipe x
    where g.operacao_id is null and x.usuario_id = ids.id
      and x.estado = 'vinculada' and x.metodo = 'google_workspace'
    order by x.id limit 1
  ) c on true
$$;

create function operacao.compromissos_pacientes(p_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'paciente_id', p.id, 'nome', p.nome_cifrado,
    'nome_preferencia', p.nome_preferencia_cifrado, 'versao', p.versao
  ) order by p.id), '[]'::jsonb)
  from cadastro.paciente p where p.id = any(p_ids)
$$;

-- Leitura da equipe. Quem gere o caso, o profissional do compromisso e a Administradora veem tudo;
-- os colegas do caso veem só início, fim, tipo e situação (decisão 14).
create function operacao.compromissos_listar(p_ator uuid, p_perfil text, e jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  periodo_inicio timestamptz := (e->>'inicio')::timestamptz;
  periodo_fim timestamptz := (e->>'fim')::timestamptz;
  filtro uuid := (e->>'paciente_id')::uuid;
  casos uuid[];
  itens jsonb;
  total integer;
begin
  if e - array['acao', 'inicio', 'fim', 'paciente_id', 'request_id', 'atestado'] <> '{}'::jsonb
    or periodo_inicio is null or periodo_fim is null or not isfinite(periodo_inicio) or not isfinite(periodo_fim)
    or periodo_fim <= periodo_inicio or periodo_fim > periodo_inicio + interval '32 days' then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if filtro is not null and not operacao.compromisso_vinculado(p_ator, p_perfil, filtro) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  select coalesce(array_agg(x.id), '{}') into casos from (
    select p.id from cadastro.paciente p
    where p_perfil = 'administrador' and (filtro is null or p.id = filtro)
    union
    select a.paciente_id from cadastro.acesso_paciente a
    where p_perfil = 'profissional' and a.usuario_id = p_ator and a.revogada_em is null
      and (filtro is null or a.paciente_id = filtro)
  ) x;

  with gestao as materialized (
    select c.id as paciente_id, operacao.compromisso_gere(p_ator, p_perfil, c.id) as gere
    from unnest(casos) as c(id)
  ), vigentes as materialized (
    select v.*, (g.gere or v.profissional_usuario_id = p_ator) as completo
    from operacao.compromissos_vigentes(casos) v
    join gestao g on g.paciente_id = v.paciente_id
    where v.inicio < periodo_fim and v.fim > periodo_inicio
    order by v.inicio, v.compromisso_id
    limit 501
  )
  select count(*), coalesce(jsonb_agg(case when v.completo then jsonb_build_object(
      'id', v.compromisso_id, 'paciente_id', v.paciente_id, 'versao', v.versao, 'versao_id', v.id,
      'inicio', v.inicio, 'fim', v.fim, 'tipo', v.tipo, 'situacao', v.situacao, 'completo', true,
      'profissional_id', v.profissional_usuario_id, 'modalidade', v.modalidade,
      'local', v.local_cifrado, 'audiencia', v.audiencia,
      'remarcacao_aberta', exists (select 1 from cadastro.pedido_remarcacao r
        where r.compromisso_id = v.compromisso_id and r.estado = 'aberto'))
    else jsonb_build_object(
      'id', v.compromisso_id, 'paciente_id', v.paciente_id, 'versao', v.versao,
      'inicio', v.inicio, 'fim', v.fim, 'tipo', v.tipo, 'situacao', v.situacao, 'completo', false)
    end order by v.inicio, v.compromisso_id), '[]'::jsonb)
  into total, itens from vigentes v;
  if total > 500 then return '{"erro":{"codigo":"limite_excedido"}}'; end if;

  return jsonb_build_object(
    'itens', itens,
    'casos', (select coalesce(jsonb_agg(jsonb_build_object(
        'paciente_id', g.paciente_id, 'gere', g.gere,
        'equipe', case when g.gere then (
          select coalesce(jsonb_agg(distinct a.usuario_id), '[]'::jsonb)
          from cadastro.acesso_paciente a join public.usuario u on u.id = a.usuario_id
          where a.paciente_id = g.paciente_id and a.revogada_em is null
            and u.ativo and u.perfil = 'profissional') else '[]'::jsonb end
      ) order by g.paciente_id), '[]'::jsonb)
      from (select c.id as paciente_id, operacao.compromisso_gere(p_ator, p_perfil, c.id) as gere
        from unnest(casos[1:500]) as c(id)) g),
    'pacientes', operacao.compromissos_pacientes(casos[1:500]),
    'profissionais', operacao.compromissos_nomes_equipe(array(
      select (i->>'profissional_id')::uuid from jsonb_array_elements(itens) i where i ? 'profissional_id'
      union
      select a.usuario_id from cadastro.acesso_paciente a join public.usuario u on u.id = a.usuario_id
      where a.paciente_id = any(casos[1:500]) and a.revogada_em is null and u.ativo and u.perfil = 'profissional'
        and operacao.compromisso_gere(p_ator, p_perfil, a.paciente_id)
      union select p_ator))
  );
end $$;

-- Criar e alterar. A versão anterior permanece; a vigente é a de maior número.
create function operacao.compromissos_gravar(p_ator uuid, p_perfil text, e jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  criar boolean := e->>'acao' = 'criar';
  alvo uuid := (e->>'id')::uuid;
  versao_id uuid := (e->>'versao_id')::uuid;
  caso uuid;
  atual cadastro.compromisso_caso_versao;
  nova integer;
  profissional uuid := (e->>'profissional_id')::uuid;
  inicio timestamptz := (e->>'inicio')::timestamptz;
  fim timestamptz := (e->>'fim')::timestamptz;
  situacao text := coalesce(e->>'situacao', 'previsto');
  local jsonb := nullif(e->'local', 'null'::jsonb);
  gere boolean;
begin
  if e - array['acao', 'id', 'versao_id', 'paciente_id', 'versao_esperada', 'tipo', 'profissional_id',
      'inicio', 'fim', 'modalidade', 'local', 'audiencia', 'situacao', 'request_id', 'atestado'] <> '{}'::jsonb
    or alvo is null or versao_id is null or profissional is null or inicio is null or fim is null
    or not isfinite(inicio) or not isfinite(fim) or fim <= inicio or fim > inicio + interval '24 hours'
    or inicio < '2000-01-02'::timestamptz
    or (local is not null and not operacao.compromisso_envelope_valido(local))
    or (criar and (e ? 'versao_esperada' or e ? 'situacao' or e->>'paciente_id' is null))
    or (not criar and (e ? 'paciente_id' or jsonb_typeof(e->'versao_esperada') is distinct from 'number'))
    or situacao not in ('previsto', 'cancelado') then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;

  if criar then
    caso := (e->>'paciente_id')::uuid;
    if not operacao.compromisso_vinculado(p_ator, p_perfil, caso) then
      return '{"erro":{"codigo":"sem_permissao"}}';
    end if;
    -- Reenvio da mesma criação devolve o recibo; outro conteúdo com o mesmo id é conflito.
    perform pg_advisory_xact_lock(hashtextextended('ffcm.compromisso:' || alvo::text, 0));
    perform 1 from cadastro.compromisso_caso c where c.id = alvo;
    if found then
      if exists (select 1 from cadastro.compromisso_caso_versao v where v.id = versao_id
          and v.compromisso_id = alvo and v.versao = 1 and v.autor_usuario_id = p_ator and v.paciente_id = caso) then
        return jsonb_build_object('id', alvo, 'paciente_id', caso, 'versao', 1);
      end if;
      return '{"erro":{"codigo":"conflito_idempotencia"}}';
    end if;
    nova := 1;
  else
    -- Serializa as escritas do mesmo compromisso sem exigir UPDATE numa tabela append-only.
    perform pg_advisory_xact_lock(hashtextextended('ffcm.compromisso:' || alvo::text, 0));
    select c.paciente_id into caso from cadastro.compromisso_caso c where c.id = alvo;
    if caso is null or not operacao.compromisso_vinculado(p_ator, p_perfil, caso) then
      return '{"erro":{"codigo":"sem_permissao"}}';
    end if;
    select v.* into atual from cadastro.compromisso_caso_versao v
      where v.compromisso_id = alvo order by v.versao desc limit 1;
    if exists (select 1 from cadastro.compromisso_caso_versao v where v.id = versao_id
        and v.compromisso_id = alvo and v.autor_usuario_id = p_ator) then
      return jsonb_build_object('id', alvo, 'paciente_id', caso,
        'versao', (select v.versao from cadastro.compromisso_caso_versao v where v.id = versao_id));
    end if;
    -- O colega que só vê horário e tipo também não altera.
    if not (operacao.compromisso_gere(p_ator, p_perfil, caso) or atual.profissional_usuario_id = p_ator) then
      return '{"erro":{"codigo":"sem_permissao"}}';
    end if;
    if (e->>'versao_esperada')::integer is distinct from atual.versao then
      return jsonb_build_object('erro', jsonb_build_object('codigo', 'conflito_versao', 'versao_atual', atual.versao));
    end if;
    nova := atual.versao + 1;
  end if;

  gere := operacao.compromisso_gere(p_ator, p_perfil, caso);
  -- Quem não gere o caso agenda só para si. O profissional indicado precisa atuar no caso.
  if (not gere and profissional is distinct from p_ator)
    or not exists (select 1 from public.usuario u
      join cadastro.acesso_paciente a on a.usuario_id = u.id and a.paciente_id = caso and a.revogada_em is null
      where u.id = profissional and u.ativo and u.perfil = 'profissional')
      and not exists (select 1 from public.usuario u where u.id = profissional and u.ativo
        and u.perfil = 'administrador' and profissional = p_ator) then
    return '{"erro":{"codigo":"responsavel_invalido"}}';
  end if;

  if criar then
    insert into cadastro.compromisso_caso (id, paciente_id, criado_por_usuario_id) values (alvo, caso, p_ator);
  else
    -- Pedido aberto sobre a versão anterior perde o objeto: a família vê o novo horário.
    update cadastro.pedido_remarcacao set estado = 'expirado', decidido_em = clock_timestamp()
      where compromisso_id = alvo and estado = 'aberto';
  end if;
  insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo,
    profissional_usuario_id, inicio, fim, modalidade, local_cifrado, audiencia, situacao, autor_usuario_id)
    values (versao_id, alvo, caso, nova, e->>'tipo', profissional, inicio, fim, e->>'modalidade', local,
      e->>'audiencia', situacao, p_ator);
  return jsonb_build_object('id', alvo, 'paciente_id', caso, 'versao', nova);
end $$;

-- Fila de pedidos abertos de quem gere o caso.
create function operacao.remarcacoes_listar(p_ator uuid, p_perfil text, e jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare itens jsonb; casos uuid[];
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
  return jsonb_build_object('itens', itens, 'pacientes', operacao.compromissos_pacientes(casos));
end $$;

-- O CM aceita (nova versão com o horário decidido) ou recusa com motivo.
create function operacao.remarcacao_decidir(p_ator uuid, p_perfil text, e jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  pedido cadastro.pedido_remarcacao;
  atual cadastro.compromisso_caso_versao;
  aceitar boolean := e->>'decisao' = 'aceitar';
  inicio timestamptz := (e->>'inicio')::timestamptz;
  fim timestamptz := (e->>'fim')::timestamptz;
  motivo jsonb := nullif(e->'motivo', 'null'::jsonb);
  versao_id uuid := (e->>'versao_id')::uuid;
begin
  if e - array['acao', 'pedido_id', 'decisao', 'versao_id', 'inicio', 'fim', 'motivo', 'request_id', 'atestado'] <> '{}'::jsonb
    or e->>'pedido_id' is null or e->>'decisao' not in ('aceitar', 'recusar')
    or (aceitar and (versao_id is null or inicio is null or fim is null or not isfinite(inicio) or not isfinite(fim)
      or fim <= inicio or fim > inicio + interval '24 hours' or inicio <= statement_timestamp() or motivo is not null))
    or (not aceitar and (not operacao.compromisso_envelope_valido(motivo) or e ? 'inicio' or e ? 'fim' or e ? 'versao_id')) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  select r.* into pedido from cadastro.pedido_remarcacao r where r.id = (e->>'pedido_id')::uuid;
  if pedido.id is null or not operacao.compromisso_gere(p_ator, p_perfil, pedido.paciente_id) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ffcm.compromisso:' || pedido.compromisso_id::text, 0));
  select r.* into pedido from cadastro.pedido_remarcacao r where r.id = pedido.id;
  -- Reenvio da mesma decisão devolve o recibo.
  if pedido.estado <> 'aberto' then
    if pedido.decidido_por_usuario_id = p_ator
      and pedido.estado = (case when aceitar then 'aceito' else 'recusado' end) then
      return jsonb_build_object('id', pedido.id, 'estado', pedido.estado, 'versao', pedido.versao_resultante,
        'paciente_id', pedido.paciente_id);
    end if;
    return '{"erro":{"codigo":"conflito"}}';
  end if;
  select v.* into atual from cadastro.compromisso_caso_versao v
    where v.compromisso_id = pedido.compromisso_id order by v.versao desc limit 1;
  if atual.versao <> pedido.versao_compromisso then
    return jsonb_build_object('erro', jsonb_build_object('codigo', 'conflito_versao', 'versao_atual', atual.versao));
  end if;
  if aceitar then
    insert into cadastro.compromisso_caso_versao (id, compromisso_id, paciente_id, versao, tipo,
      profissional_usuario_id, inicio, fim, modalidade, local_cifrado, audiencia, situacao,
      pedido_remarcacao_id, autor_usuario_id)
      values (versao_id, atual.compromisso_id, atual.paciente_id, atual.versao + 1, atual.tipo,
        atual.profissional_usuario_id, inicio, fim, atual.modalidade, atual.local_cifrado, atual.audiencia,
        'previsto', pedido.id, p_ator);
    update cadastro.pedido_remarcacao set estado = 'aceito', decidido_por_usuario_id = p_ator,
      decidido_em = clock_timestamp(), versao_resultante = atual.versao + 1 where id = pedido.id;
    return jsonb_build_object('id', pedido.id, 'estado', 'aceito', 'versao', atual.versao + 1,
      'paciente_id', pedido.paciente_id);
  end if;
  update cadastro.pedido_remarcacao set estado = 'recusado', decidido_por_usuario_id = p_ator,
    decidido_em = clock_timestamp(), motivo_decisao_cifrado = motivo where id = pedido.id;
  return jsonb_build_object('id', pedido.id, 'estado', 'recusado', 'versao', null,
    'paciente_id', pedido.paciente_id);
end $$;

create function api.compromissos_caso(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  ator uuid;
  ator_auditado uuid;
  perfil text;
  recusa text;
  entrada jsonb := p_comando->'entrada';
  acao text := entrada->>'acao';
  dados jsonb;
  acao_auditada text := case entrada->>'acao'
    when 'criar' then 'api.criar_compromisso_caso' when 'alterar' then 'api.alterar_compromisso_caso'
    when 'remarcacoes' then 'api.listar_remarcacoes_caso' when 'decidir' then 'api.decidir_remarcacao'
    else 'api.listar_compromissos_caso' end;
begin
  select a.ator, a.perfil, a.erro into ator, perfil, recusa
    from operacao.compromissos_autenticar(p_sessao_id, p_request_id, p_comando, 'api.compromissos_caso', false) a;
  if recusa is null and perfil not in ('administrador', 'profissional') then recusa := 'sem_permissao'; end if;
  if recusa is null and not operacao.compromisso_ativo(false) then recusa := 'nao_encontrado'; end if;
  if recusa is null then
    begin
      dados := case acao
        when 'listar' then operacao.compromissos_listar(ator, perfil, entrada)
        when 'criar' then operacao.compromissos_gravar(ator, perfil, entrada)
        when 'alterar' then operacao.compromissos_gravar(ator, perfil, entrada)
        when 'remarcacoes' then operacao.remarcacoes_listar(ator, perfil, entrada)
        when 'decidir' then operacao.remarcacao_decidir(ator, perfil, entrada)
        else '{"erro":{"codigo":"entrada_invalida"}}'::jsonb end;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or numeric_value_out_of_range or check_violation or not_null_violation or foreign_key_violation then
      dados := '{"erro":{"codigo":"entrada_invalida"}}';
    when unique_violation then
      dados := '{"erro":{"codigo":"conflito"}}';
    end;
    recusa := dados#>>'{erro,codigo}';
  end if;

  select u.id into ator_auditado from public.usuario u where u.id = ator;
  insert into auditoria.evento (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id,
    paciente_id, versao_objeto, resultado, request_id)
  values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
    acao_auditada,
    case when acao in ('criar', 'alterar') then 'compromisso_caso' when acao = 'decidir' then 'pedido_remarcacao'
      else 'agenda' end,
    case when recusa is null and acao in ('criar', 'alterar') then (dados->>'id')::uuid
      when recusa is null and acao = 'decidir' then (dados->>'id')::uuid end,
    case when recusa is null and acao in ('criar', 'alterar', 'decidir') then (dados->>'paciente_id')::uuid end,
    case when recusa is null and acao in ('criar', 'alterar', 'decidir') then (dados->>'versao')::integer end,
    case when recusa is null then 'permitido' else 'negado' end, p_request_id);
  if recusa is not null then
    -- O conflito de versão leva a versão vigente a quem já passou pela alçada do caso.
    if dados ? 'erro' then return dados; end if;
    return jsonb_build_object('erro', jsonb_build_object('codigo', recusa));
  end if;
  return dados;
end $$;

-- Leitura familiar e pedido de remarcação (decisão 15: 24 horas ou mais antes do início).
create function api.compromissos_familia(p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  ator uuid;
  ator_auditado uuid;
  perfil text;
  recusa text;
  e jsonb := p_comando->'entrada';
  pedir boolean := e->>'acao' = 'pedir';
  dados jsonb;
  vigente cadastro.compromisso_caso_versao;
  pedido uuid;
  sugestao timestamptz;
begin
  select a.ator, a.perfil, a.erro into ator, perfil, recusa
    from operacao.compromissos_autenticar(p_sessao_id, p_request_id, p_comando, 'api.compromissos_familia', true) a;
  if recusa is null and (perfil is distinct from 'familia' or p_paciente_id is null
    or e->>'paciente_id' is distinct from p_paciente_id::text
    or not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
      and a.usuario_id = ator and a.revogada_em is null)) then
    recusa := 'sem_permissao';
  end if;
  if recusa is null and not operacao.compromisso_ativo(true) then recusa := 'nao_encontrado'; end if;

  if recusa is null and not pedir then
    if e - array['acao', 'paciente_id', 'request_id', 'atestado'] <> '{}'::jsonb or e->>'acao' is distinct from 'listar' then
      recusa := 'entrada_invalida';
    else
      with visiveis as (
        select v.* from operacao.compromissos_vigentes(array[p_paciente_id]) v
        where v.audiencia = 'equipe_e_familia' and v.fim > statement_timestamp()
        order by v.inicio, v.compromisso_id limit 60
      )
      select jsonb_build_object('itens', coalesce(jsonb_agg(jsonb_build_object(
          'id', v.compromisso_id, 'versao', v.versao, 'versao_id', v.id, 'inicio', v.inicio, 'fim', v.fim,
          'tipo', v.tipo, 'modalidade', v.modalidade, 'local', v.local_cifrado, 'situacao', v.situacao,
          'pode_pedir', v.situacao = 'previsto' and v.inicio - statement_timestamp() >= interval '24 hours'
            and not exists (select 1 from cadastro.pedido_remarcacao r
              where r.compromisso_id = v.compromisso_id and r.estado = 'aberto'),
          'pedido', (select jsonb_build_object('id', r.id, 'estado', r.estado, 'sugestao_inicio', r.sugestao_inicio,
              'criado_em', r.criado_em, 'motivo_decisao', r.motivo_decisao_cifrado)
            from cadastro.pedido_remarcacao r
            where r.compromisso_id = v.compromisso_id and r.solicitante_usuario_id = ator
            order by r.criado_em desc limit 1)
        ) order by v.inicio, v.compromisso_id), '[]'::jsonb))
      into dados from visiveis v;
    end if;
  elsif recusa is null then
    begin
      pedido := (e->>'pedido_id')::uuid;
      sugestao := (e->>'sugestao_inicio')::timestamptz;
      if e - array['acao', 'paciente_id', 'compromisso_id', 'versao', 'pedido_id', 'motivo', 'sugestao_inicio',
          'request_id', 'atestado'] <> '{}'::jsonb
        or pedido is null or jsonb_typeof(e->'versao') is distinct from 'number'
        or not operacao.compromisso_envelope_valido(e->'motivo')
        or (sugestao is not null and (not isfinite(sugestao) or sugestao <= statement_timestamp())) then
        recusa := 'entrada_invalida';
      else
        perform pg_advisory_xact_lock(hashtextextended('ffcm.compromisso:' || (e->>'compromisso_id')::uuid::text, 0));
        select v.* into vigente from operacao.compromissos_vigentes(array[p_paciente_id]) v
          where v.compromisso_id = (e->>'compromisso_id')::uuid;
        if exists (select 1 from cadastro.pedido_remarcacao r where r.id = pedido) then
          -- Reenvio do mesmo pedido devolve o recibo.
          if exists (select 1 from cadastro.pedido_remarcacao r where r.id = pedido and r.solicitante_usuario_id = ator
              and r.compromisso_id = vigente.compromisso_id) then
            dados := jsonb_build_object('id', pedido, 'compromisso_id', vigente.compromisso_id);
          else
            recusa := 'conflito_idempotencia';
          end if;
        elsif vigente.id is null or vigente.audiencia <> 'equipe_e_familia' then
          recusa := 'sem_permissao';
        elsif vigente.versao <> (e->>'versao')::integer then
          recusa := 'conflito_versao';
        elsif vigente.situacao <> 'previsto' or vigente.inicio - statement_timestamp() < interval '24 hours' then
          -- Menos de 24 horas: a família fala com a equipe pelo Diário.
          recusa := 'conflito';
        elsif exists (select 1 from cadastro.pedido_remarcacao r
            where r.compromisso_id = vigente.compromisso_id and r.estado = 'aberto') then
          recusa := 'conflito';
        else
          insert into cadastro.pedido_remarcacao (id, compromisso_id, paciente_id, versao_compromisso,
            solicitante_usuario_id, motivo_cifrado, sugestao_inicio)
            values (pedido, vigente.compromisso_id, p_paciente_id, vigente.versao, ator, e->'motivo', sugestao);
          dados := jsonb_build_object('id', pedido, 'compromisso_id', vigente.compromisso_id);
        end if;
      end if;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or numeric_value_out_of_range or check_violation or not_null_violation then
      recusa := 'entrada_invalida';
    when unique_violation then
      recusa := 'conflito';
    end;
  end if;

  select u.id into ator_auditado from public.usuario u where u.id = ator;
  insert into auditoria.evento (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id,
    paciente_id, resultado, request_id)
  values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
    case when pedir then 'api.pedir_remarcacao' else 'api.listar_compromissos_familia' end,
    case when pedir then 'pedido_remarcacao' else 'agenda' end,
    case when recusa is null and pedir then pedido end,
    case when recusa is null then p_paciente_id end,
    case when recusa is null then 'permitido' else 'negado' end, p_request_id);
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return dados;
end $$;

-- Origem dos avisos da família (J8, FR-106). Chamada só pela projeção privada do Portal, que já
-- confere sessão, perfil familiar e vínculo vigente. Novo ou alterado: versão vigente com audiência
-- familiar. Recusa de remarcação: o próprio pedido, só para quem pediu.
create function operacao.compromissos_avisos_familia(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language sql stable security definer set search_path = '' set row_security = on as $$
  select v.compromisso_id, v.versao, v.criado_em
  from operacao.compromissos_vigentes(array[p_caso]) v
  where operacao.compromisso_ativo(false) and v.audiencia = 'equipe_e_familia'
    and v.fim > statement_timestamp() - interval '30 days'
  union all
  select r.id, 1, r.decidido_em
  from cadastro.pedido_remarcacao r
  where operacao.compromisso_ativo(false) and r.paciente_id = p_caso and r.estado = 'recusado'
    and r.solicitante_usuario_id = (select auth_privado.uid())
    and r.decidido_em > statement_timestamp() - interval '30 days'
$$;

revoke all on function operacao.compromissos_autenticar(uuid,uuid,jsonb,text,boolean),
  operacao.compromisso_ativo(boolean), operacao.compromisso_gere(uuid,text,uuid),
  operacao.compromisso_vinculado(uuid,text,uuid), operacao.compromisso_envelope_valido(jsonb),
  operacao.compromissos_vigentes(uuid[]), operacao.compromissos_nomes_equipe(uuid[]),
  operacao.compromissos_pacientes(uuid[]), operacao.compromissos_listar(uuid,text,jsonb),
  operacao.compromissos_gravar(uuid,text,jsonb), operacao.remarcacoes_listar(uuid,text,jsonb),
  operacao.remarcacao_decidir(uuid,text,jsonb), operacao.compromissos_avisos_familia(uuid),
  api.compromissos_caso(uuid,uuid,jsonb), api.compromissos_familia(uuid,uuid,uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function api.compromissos_caso(uuid,uuid,jsonb), api.compromissos_familia(uuid,uuid,uuid,jsonb)
  to authenticated;
grant execute on function operacao.compromissos_avisos_familia(uuid) to ffcmapp_portal_familia_owner;

select set_config('role', current_setting('ffcmapp.compromissos_migrador'), true);
grant usage on schema operacao to ffcmapp_portal_familia_owner;
revoke create on schema api, operacao from ffcmapp_compromissos_caso_owner;
revoke ffcmapp_compromissos_caso_owner from current_user;
do $$
declare papel text;
begin
  foreach papel in array current_setting('ffcmapp.compromissos_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
