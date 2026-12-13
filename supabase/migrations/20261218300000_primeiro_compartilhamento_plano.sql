begin;
set local lock_timeout = '5s';

-- A adoção é explícita por caso. A linha só vira origem de aviso após a publicação.
create table cadastro.primeiro_plano_familiar (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null unique references cadastro.paciente(id),
  preparado_por uuid not null references public.usuario(id),
  preparado_em timestamptz not null default clock_timestamp(),
  aprovacao_id uuid references cadastro.objetivo_cuidado_aprovacao(id),
  registro_publicado_id uuid unique references cadastro.objetivo_cuidado_versao(id),
  publicado_por uuid references public.usuario(id),
  publicado_em timestamptz,
  check (num_nonnulls(aprovacao_id, registro_publicado_id, publicado_por, publicado_em) in (0, 4))
);
create table cadastro.primeiro_plano_destinatario (
  primeiro_plano_id uuid not null references cadastro.primeiro_plano_familiar(id),
  acesso_id uuid not null references cadastro.acesso_paciente(id),
  primary key (primeiro_plano_id, acesso_id)
);
alter table cadastro.primeiro_plano_familiar enable row level security;
alter table cadastro.primeiro_plano_familiar force row level security;
alter table cadastro.primeiro_plano_destinatario enable row level security;
alter table cadastro.primeiro_plano_destinatario force row level security;
revoke all on cadastro.primeiro_plano_familiar, cadastro.primeiro_plano_destinatario
  from public, anon, authenticated, service_role;

create role ffcmapp_primeiro_plano_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
select set_config('ffcmapp.primeiro_plano_migrador', current_user, true);
do $$
declare dono text; temporarios text[] := '{}';
begin
  foreach dono in array array['ffcmapp_primeiro_plano_owner', 'ffcmapp_auth_nativo_owner',
    'ffcmapp_plano_owner', 'ffcmapp_portal_familia_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true', dono, current_user);
      temporarios := array_append(temporarios, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.primeiro_plano_temporarios', temporarios::text, true);
end $$;

grant usage, create on schema api, operacao to ffcmapp_primeiro_plano_owner;
grant usage on schema cadastro, identidade, public, auditoria, auth_privado, bloqueios_auth
  to ffcmapp_primeiro_plano_owner;
grant usage on schema operacao to ffcmapp_portal_familia_owner;
grant create on schema api to ffcmapp_portal_familia_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(),
  bloqueios_auth.travar(uuid, uuid), cadastro.case_manager_atual(uuid)
  to ffcmapp_primeiro_plano_owner;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_primeiro_plano_owner;
select set_config('role', current_setting('ffcmapp.primeiro_plano_migrador'), true);

grant select (id, perfil, ativo) on public.usuario to ffcmapp_primeiro_plano_owner;
grant select (id), update (versao) on cadastro.paciente to ffcmapp_primeiro_plano_owner;
grant select (id, paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente
  to ffcmapp_primeiro_plano_owner;
grant select (usuario_id, ativo), update (ativo) on identidade.aprovador_plano_cuidado
  to ffcmapp_primeiro_plano_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_primeiro_plano_owner;
grant select (id, paciente_id) on cadastro.objetivo_cuidado to ffcmapp_primeiro_plano_owner;
grant select (id, objetivo_id, versao, visibilidade) on cadastro.objetivo_cuidado_versao
  to ffcmapp_primeiro_plano_owner;
grant select (id, registro_id, aprovado_em) on cadastro.objetivo_cuidado_aprovacao
  to ffcmapp_primeiro_plano_owner;
grant select, insert (paciente_id, preparado_por),
  update (aprovacao_id, registro_publicado_id, publicado_por, publicado_em)
  on cadastro.primeiro_plano_familiar to ffcmapp_primeiro_plano_owner;
grant select, insert on cadastro.primeiro_plano_destinatario to ffcmapp_primeiro_plano_owner;
grant select (paciente_id) on cadastro.primeiro_plano_familiar to ffcmapp_plano_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_primeiro_plano_owner;

create policy primeiro_plano_usuario on public.usuario for select to ffcmapp_primeiro_plano_owner
  using (ativo and (id = (select auth_privado.uid()) or perfil = 'familia'));
create policy primeiro_plano_acesso on cadastro.acesso_paciente for select to ffcmapp_primeiro_plano_owner
  using (revogada_em is null);
create policy primeiro_plano_paciente on cadastro.paciente for select to ffcmapp_primeiro_plano_owner
  using (
    exists (select 1 from public.usuario u where u.id = (select auth_privado.uid())
      and u.ativo and u.perfil = 'administrador')
    or exists (select 1 from cadastro.acesso_paciente a where a.usuario_id = (select auth_privado.uid())
      and a.paciente_id = paciente.id and a.revogada_em is null));
create policy primeiro_plano_paciente_trava on cadastro.paciente for update to ffcmapp_primeiro_plano_owner
  using (true) with check (false);
create policy primeiro_plano_aprovador on identidade.aprovador_plano_cuidado
  for select to ffcmapp_primeiro_plano_owner using (usuario_id = (select auth_privado.uid()));
create policy primeiro_plano_aprovador_trava on identidade.aprovador_plano_cuidado
  for update to ffcmapp_primeiro_plano_owner using (usuario_id = (select auth_privado.uid())) with check (false);
create policy primeiro_plano_flags on identidade.configuracao_sistema
  for select to ffcmapp_primeiro_plano_owner using (chave in ('ffcm.plano.ativo','ffcm.portal_familia.ativo'));
create policy primeiro_plano_objetivo on cadastro.objetivo_cuidado
  for select to ffcmapp_primeiro_plano_owner using (true);
create policy primeiro_plano_versao on cadastro.objetivo_cuidado_versao
  for select to ffcmapp_primeiro_plano_owner using (true);
create policy primeiro_plano_aprovacao on cadastro.objetivo_cuidado_aprovacao
  for select to ffcmapp_primeiro_plano_owner using (true);
create policy primeiro_plano_leitura on cadastro.primeiro_plano_familiar
  for select to ffcmapp_primeiro_plano_owner using (true);
create policy primeiro_plano_criar on cadastro.primeiro_plano_familiar
  for insert to ffcmapp_primeiro_plano_owner with check (
    preparado_por = (select auth_privado.uid()) and publicado_em is null);
create policy primeiro_plano_gravar on cadastro.primeiro_plano_familiar
  for update to ffcmapp_primeiro_plano_owner using (publicado_em is null)
  with check (publicado_por = (select auth_privado.uid()) and publicado_em is not null);
create policy primeiro_plano_destinos on cadastro.primeiro_plano_destinatario
  for all to ffcmapp_primeiro_plano_owner using (true) with check (true);
create policy primeiro_plano_adocao on cadastro.primeiro_plano_familiar
  for select to ffcmapp_plano_owner using (
    exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy primeiro_plano_auditoria on auditoria.evento
  for insert to ffcmapp_primeiro_plano_owner with check (
    ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'paciente'
    and acao in ('api.preparar_primeiro_compartilhamento_plano', 'api.publicar_primeiro_compartilhamento_plano'));

set local role ffcmapp_primeiro_plano_owner;
create function operacao.alcada_primeiro_plano(p_paciente uuid, p_travar boolean) returns boolean
language plpgsql set search_path = '' as $$
declare ator uuid := auth_privado.uid(); perfil text;
begin
  select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo;
  if perfil = 'administrador' then return true; end if;
  if perfil is distinct from 'profissional'
    or not exists (select 1 from cadastro.case_manager_atual(p_paciente) c
      where c.usuario_id = ator and c.papel = 'titular')
    or not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente
      and a.usuario_id = ator and a.revogada_em is null)
  then return false; end if;

  if p_travar then
    perform 1 from identidade.aprovador_plano_cuidado a where a.usuario_id = ator and a.ativo for share;
  else
    perform 1 from identidade.aprovador_plano_cuidado a where a.usuario_id = ator and a.ativo;
  end if;
  return found;
end $$;

create function api.primeiro_compartilhamento_plano(
  p_paciente_id uuid, p_sessao_id uuid, p_request_id uuid, p_preparar boolean
) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  estado text;
  pode_publicar boolean;
  erro text;
begin
  if p_paciente_id is null or p_sessao_id is null or p_request_id is null or p_preparar is null
    or ator is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
    or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id
      and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if perfil is null or perfil not in ('administrador','profissional')
    or not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.plano.ativo' and valor = 'true'::jsonb)
  then return '{"erro":{"codigo":"sem_permissao"}}'; end if;

  if p_preparar then
    perform 1 from cadastro.paciente p where p.id = p_paciente_id for update;
  else
    perform 1 from cadastro.paciente p where p.id = p_paciente_id;
  end if;
  if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;
  pode_publicar := operacao.alcada_primeiro_plano(p_paciente_id, p_preparar);

  select case when x.publicado_em is null then 'preparando' else 'compartilhado' end
    into estado from cadastro.primeiro_plano_familiar x where x.paciente_id = p_paciente_id;
  if estado is null then
    select case when exists (select 1 from cadastro.objetivo_cuidado o
      join cadastro.objetivo_cuidado_versao v on v.objetivo_id = o.id
      where o.paciente_id = p_paciente_id and v.visibilidade = 'publica')
      then 'legado' else 'disponivel' end into estado;
  end if;

  if p_preparar then
    if not pode_publicar then
      erro := 'sem_permissao';
    elsif estado = 'disponivel' then
      insert into cadastro.primeiro_plano_familiar (paciente_id, preparado_por)
        values (p_paciente_id, ator);
      estado := 'preparando';
    end if;
    if not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id
      and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
      raise insufficient_privilege;
    end if;
    insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'api.preparar_primeiro_compartilhamento_plano', 'paciente',
        case when erro is null then p_paciente_id end, case when erro is null then 'permitido' else 'negado' end,
        p_request_id);
  end if;
  if erro is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', erro)); end if;
  return jsonb_build_object('estado', estado, 'pode_publicar', pode_publicar);
end $$;

-- Chamadas internas do Plano, sob sua trava de caso e sessão/atestado já conferidos.
create function operacao.validar_primeiro_plano(
  p_paciente uuid, p_objetivo uuid, p_registro uuid, p_versao integer
) returns table (aprovacao_id uuid, erro text)
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  publicado timestamptz;
  vigente record;
  aprovacao uuid;
begin
  select x.publicado_em into publicado from cadastro.primeiro_plano_familiar x
  join cadastro.objetivo_cuidado o on o.paciente_id = x.paciente_id and o.id = p_objetivo
  join cadastro.objetivo_cuidado_versao fonte on fonte.objetivo_id = o.id
    and fonte.id = p_registro and fonte.versao = p_versao
  where x.paciente_id = p_paciente;
  if not found or not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.plano.ativo' and valor = 'true'::jsonb)
    or not operacao.alcada_primeiro_plano(p_paciente, true) then
    return query select null::uuid, 'sem_permissao'::text;
    return;
  end if;

  select v.id, v.visibilidade into vigente from cadastro.objetivo_cuidado_versao v
    where v.objetivo_id = p_objetivo order by v.versao desc limit 1;
  if publicado is null and vigente.id = p_registro and vigente.visibilidade = 'interna' then
    select ap.id into aprovacao from cadastro.objetivo_cuidado_aprovacao ap
      where ap.registro_id = p_registro order by ap.aprovado_em desc, ap.id limit 1;
  end if;
  return query select aprovacao, case when aprovacao is null then 'conflito'::text end;
end;
$$;

create function operacao.registrar_primeiro_plano(
  p_paciente uuid, p_aprovacao uuid, p_publicado uuid, p_request uuid
) returns void language plpgsql security definer set search_path = '' set row_security = on as $$
declare evento uuid; ator uuid := auth_privado.uid();
begin
  update cadastro.primeiro_plano_familiar
    set aprovacao_id = p_aprovacao, registro_publicado_id = p_publicado,
        publicado_por = ator, publicado_em = clock_timestamp()
    where paciente_id = p_paciente and publicado_em is null returning id into evento;
  if evento is null then raise exception using errcode = '23514', message = 'PRIMEIRO_PLANO_INELEGIVEL'; end if;
  insert into cadastro.primeiro_plano_destinatario (primeiro_plano_id, acesso_id)
    select evento, a.id from cadastro.acesso_paciente a
    join public.usuario u on u.id = a.usuario_id and u.ativo and u.perfil = 'familia'
    where a.paciente_id = p_paciente and a.revogada_em is null;
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, 'api.publicar_primeiro_compartilhamento_plano', 'paciente',
      p_paciente, 'permitido', p_request);
end $$;

create function operacao.origem_primeiro_plano(p_paciente uuid)
returns table (tipo text, origem_id uuid, versao integer, instante timestamptz)
language sql stable security definer set search_path = '' set row_security = on as $$
  select 'plano_compartilhado', x.id, atual.versao, x.publicado_em
  from cadastro.primeiro_plano_familiar x
  join cadastro.primeiro_plano_destinatario d on d.primeiro_plano_id = x.id
  join cadastro.acesso_paciente a on a.id = d.acesso_id and a.paciente_id = x.paciente_id
    and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null
  join public.usuario u on u.id = a.usuario_id and u.ativo and u.perfil = 'familia'
  join cadastro.objetivo_cuidado_versao publicado on publicado.id = x.registro_publicado_id
  join cadastro.objetivo_cuidado o on o.id = publicado.objetivo_id and o.paciente_id = x.paciente_id
  join lateral (
    select v.id, v.versao, v.visibilidade from cadastro.objetivo_cuidado_versao v
    where v.objetivo_id = o.id order by v.versao desc limit 1
  ) atual on atual.id = publicado.id and atual.visibilidade = 'publica'
  where x.paciente_id = p_paciente and x.publicado_em is not null
$$;

revoke all on function operacao.alcada_primeiro_plano(uuid,boolean),
  operacao.validar_primeiro_plano(uuid,uuid,uuid,integer),
  operacao.registrar_primeiro_plano(uuid,uuid,uuid,uuid), operacao.origem_primeiro_plano(uuid),
  api.primeiro_compartilhamento_plano(uuid,uuid,uuid,boolean)
  from public, anon, authenticated, service_role;
grant execute on function api.primeiro_compartilhamento_plano(uuid,uuid,uuid,boolean) to authenticated;
grant execute on function operacao.validar_primeiro_plano(uuid,uuid,uuid,integer),
  operacao.registrar_primeiro_plano(uuid,uuid,uuid,uuid) to ffcmapp_plano_owner;
grant execute on function operacao.origem_primeiro_plano(uuid) to ffcmapp_portal_familia_owner;
select set_config('role', current_setting('ffcmapp.primeiro_plano_migrador'), true);
-- Manter o resolvedor da escrita original e o recibo de idempotência do Plano.
-- As âncoras tornam uma divergência da função-base erro de migration.
grant create on schema api to ffcmapp_plano_owner;
set local role ffcmapp_plano_owner;
do $$
declare
  definicao text := pg_get_functiondef('api.plano_cuidado_operacao_privada(jsonb)'::regprocedure);
  antes text;
  depois text;
  ajustes jsonb := jsonb_build_array(
    jsonb_build_object('antes', ' papel text; visibilidade text;', 'depois',
      ' papel text; visibilidade text; primeira_aprovacao uuid; erro_publicacao text;'),
    jsonb_build_object('antes', $a$'campos_extras_catalogo','registro_id_exportacao','versao_exportacao']$a$,
      'depois', $b$'campos_extras_catalogo','registro_id_exportacao','versao_exportacao','registro_aprovado_id']$b$),
    jsonb_build_object('antes', $a$  repeticao:=found;
  if not found then
   select v.versao into atual from cadastro.objetivo_cuidado_versao$a$, 'depois', $b$  repeticao:=found;
  if not found then
   if e ? 'registro_aprovado_id' then
    if esperada = 0 or visibilidade <> 'publica' or e->>'registro_aprovado_id' is null
      or (e->>'registro_aprovado_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
     raise exception using errcode='22023', message='ENTRADA_INVALIDA';
    end if;
    select v.aprovacao_id, v.erro into primeira_aprovacao, erro_publicacao
      from operacao.validar_primeiro_plano(paciente, objetivo, (e->>'registro_aprovado_id')::uuid, esperada) v;
    if primeira_aprovacao is null then
     insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
       values(gen_random_uuid(),ator,acao,'paciente',paciente,'negado',req);
     return jsonb_build_object('ok',false,'erro',
       jsonb_build_object('codigo',coalesce(erro_publicacao,'sem_permissao')),'request_id',req);
    end if;
   elsif visibilidade = 'publica' and exists (
      select 1 from cadastro.primeiro_plano_familiar x where x.paciente_id = paciente) then
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values(gen_random_uuid(),ator,acao,'paciente',paciente,'negado',req);
    return jsonb_build_object('ok',false,'erro',jsonb_build_object('codigo','sem_permissao'),'request_id',req);
   end if;
   select v.versao into atual from cadastro.objetivo_cuidado_versao$b$),
    jsonb_build_object('antes',
      '     values(registro,objetivo,esperada+1,nullif(esperada,0),envelope,ator,visibilidade);',
      'depois', $b$     values(registro,objetivo,esperada+1,nullif(esperada,0),envelope,ator,visibilidade);
    if primeira_aprovacao is not null then
     perform operacao.registrar_primeiro_plano(paciente, primeira_aprovacao, registro, req);
    end if;$b$)
  );
  ajuste jsonb;
begin
  for ajuste in select value from jsonb_array_elements(ajustes) loop
    antes := ajuste->>'antes';
    depois := ajuste->>'depois';
    if length(definicao) - length(replace(definicao, antes, '')) <> length(antes) then
      raise exception 'ANCORA_PRIMEIRO_PLANO_DIVERGENTE: %', left(antes, 80);
    end if;
    definicao := replace(definicao, antes, depois);
  end loop;
  execute definicao;
end $$;
select set_config('role', current_setting('ffcmapp.primeiro_plano_migrador'), true);

-- Marca individual no sino, sem candidatar o evento a aviso no aparelho.
alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check check (tipo in (
  'passagem_sem_ciencia', 'pendencia_operacional', 'sinal_atencao_operacional', 'relato_em_atencao',
  'retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado', 'relatorio_mensal',
  'remarcacao_expirada', 'plano_compartilhado'));
create policy primeiro_plano_aviso_ler on cadastro.aviso_leitura for select to ffcmapp_portal_familia_owner
  using (tipo = 'plano_compartilhado' and usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null));
create policy primeiro_plano_aviso_marcar on cadastro.aviso_leitura for insert to ffcmapp_portal_familia_owner
  with check (tipo = 'plano_compartilhado' and usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null)
    and exists (select 1 from public.usuario u where u.id = aviso_leitura.usuario_id
      and u.ativo and u.perfil = 'familia'));

set local role ffcmapp_portal_familia_owner;
do $$
declare corpo text;
  tipos text := $a$    'relatorio_mensal', 'remarcacao_expirada'];$a$;
  origens text := '      select * from api.origens_avisos_familia(p_paciente_id, fontes)';
begin
  select p.prosrc into strict corpo from pg_proc p
    where p.oid = 'api.avisos_familia(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,uuid)'::regprocedure;
  if length(corpo) - length(replace(corpo, tipos, '')) <> length(tipos)
    or length(corpo) - length(replace(corpo, origens, '')) <> length(origens)
  then raise exception 'ANCORA_AVISOS_PRIMEIRO_PLANO_DIVERGENTE'; end if;
  corpo := replace(corpo, tipos, $b$    'relatorio_mensal', 'remarcacao_expirada']
      || case when p_incluir_plano then array['plano_compartilhado'] else array[]::text[] end;$b$);
  corpo := replace(corpo, origens, origens || $b$
      union all
      select * from operacao.origem_primeiro_plano(p_paciente_id)
      where p_incluir_plano and 'ffcm.plano.ativo' = any(fontes)$b$);
  execute format($b$
    create function api.avisos_familia(
      p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid,
      p_tipo text, p_origem_id uuid, p_versao integer,
      p_antes_instante timestamptz, p_antes_tipo text, p_antes_origem_id uuid, p_incluir_plano boolean
    ) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
    set timezone = 'UTC' set lock_timeout = '5s' as %L
  $b$, corpo);
end $$;
revoke all on function api.avisos_familia(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,uuid,boolean)
  from public, anon, authenticated, service_role;
grant execute on function api.avisos_familia(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,uuid,boolean)
  to authenticated;

create or replace function api.avisos_familia(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid,
  p_tipo text default null, p_origem_id uuid default null, p_versao integer default null,
  p_antes_instante timestamptz default null, p_antes_tipo text default null, p_antes_origem_id uuid default null
) returns jsonb language sql set search_path = '' as $$
  select api.avisos_familia(p_sessao_id, p_request_id, p_paciente_id, p_tipo, p_origem_id, p_versao,
    p_antes_instante, p_antes_tipo, p_antes_origem_id, false);
$$;
select set_config('role', current_setting('ffcmapp.primeiro_plano_migrador'), true);

revoke create on schema api, operacao from ffcmapp_primeiro_plano_owner;
revoke create on schema api from ffcmapp_plano_owner, ffcmapp_portal_familia_owner;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.primeiro_plano_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
