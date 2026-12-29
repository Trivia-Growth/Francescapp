-- Anotações explicitamente compartilhadas na apresentação. O conteúdo chega cifrado
-- pela Edge Function; a auditoria só recebe a ação, o ator e o resultado.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.anotacoes_migrador', current_user, true);

create table operacao.anotacao_apresentacao (
  ordem bigint generated always as identity primary key,
  ator_usuario_id uuid not null references public.usuario(id),
  id uuid not null,
  perfil_autor text not null,
  criado_em timestamptz not null default statement_timestamp(),
  conteudo jsonb not null check (jsonb_typeof(conteudo) = 'object' and pg_column_size(conteudo) <= 16384),
  unique (ator_usuario_id, id)
);
alter table operacao.anotacao_apresentacao enable row level security;
alter table operacao.anotacao_apresentacao force row level security;
revoke all on operacao.anotacao_apresentacao from public, anon, authenticated, service_role;
revoke all on sequence operacao.anotacao_apresentacao_ordem_seq from public, anon, authenticated, service_role;

create role ffcmapp_anotacoes_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_anotacoes_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_anotacoes_owner;
grant usage on schema auth_privado, operacao, auditoria, public to ffcmapp_anotacoes_owner;
grant execute on function auth_privado.uid() to ffcmapp_anotacoes_owner;
grant select, insert on operacao.anotacao_apresentacao to ffcmapp_anotacoes_owner;
grant usage on sequence operacao.anotacao_apresentacao_ordem_seq to ffcmapp_anotacoes_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_anotacoes_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
  on auditoria.evento to ffcmapp_anotacoes_owner;

create policy anotacoes_usuario on public.usuario for select to ffcmapp_anotacoes_owner
  using (id = (select auth_privado.uid()) and ativo);
create policy anotacoes_leitura on operacao.anotacao_apresentacao for select to ffcmapp_anotacoes_owner
  using (exists (select 1 from public.usuario u where u.id = (select auth_privado.uid())
    and u.ativo and u.perfil = 'administrador'));
create policy anotacoes_insercao on operacao.anotacao_apresentacao for insert to ffcmapp_anotacoes_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and exists (
    select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo
    and u.perfil::text = perfil_autor));
create policy anotacoes_auditoria on auditoria.evento for insert to ffcmapp_anotacoes_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'usuario'
    and acao in ('api.anotacoes_apresentacao.gravar', 'api.anotacoes_apresentacao.listar'));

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
    perform set_config('ffcmapp.anotacoes_membro_temporario', 'true', true);
  end if;
end $$;
set local role ffcmapp_central_atencao_owner;
grant execute on function operacao.central_admitir(uuid,uuid,jsonb,text,text[]) to ffcmapp_anotacoes_owner;
select set_config('role', current_setting('ffcmapp.anotacoes_migrador'), true);
do $$
begin
  if current_setting('ffcmapp.anotacoes_membro_temporario', true) = 'true' then
    execute format('revoke ffcmapp_central_atencao_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;

set local role ffcmapp_anotacoes_owner;
create function api.anotacoes_apresentacao(
  p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  acao text := 'api.anotacoes_apresentacao.' || p_operacao;
  entrada jsonb := p_comando->'entrada';
  admissao jsonb;
  recusa text;
  perfil text;
  gravar boolean := p_operacao = 'gravar';
  nota_id uuid;
  antes bigint;
  resposta jsonb;
begin
  if p_operacao is null or p_operacao not in ('gravar','listar') then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  admissao := operacao.central_admitir(p_sessao_id, p_request_id, p_comando - 'conteudo', acao,
    case when gravar then array['id', 'resumo'] else array['antes'] end);
  recusa := admissao->>'erro';
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  perfil := admissao->>'perfil';
  if not gravar and perfil is distinct from 'administrador' then
    recusa := 'sem_permissao';
  elsif gravar then
    nota_id := (entrada->>'id')::uuid;
    if nota_id is null or jsonb_typeof(p_comando->'conteudo') is distinct from 'string'
      or octet_length(p_comando->>'conteudo') > 16384
      or entrada->>'resumo' is distinct from encode(sha256(convert_to(p_comando->>'conteudo', 'UTF8')), 'hex')
      or jsonb_typeof((p_comando->>'conteudo')::jsonb) is distinct from 'object' then
      recusa := 'entrada_invalida';
    end if;
  else
    antes := (entrada->>'antes')::bigint;
    if antes <= 0 then recusa := 'entrada_invalida'; end if;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
    values (gen_random_uuid(), ator, acao, 'usuario', ator,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id,
      case when gravar then 'POST' else 'GET' end || ' /api/perfil/anotacoes-ajustes');
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;

  if gravar then
    -- Um recibo perdido pode ser pedido de novo; nem a autoria nem a primeira versão mudam.
    insert into operacao.anotacao_apresentacao (ator_usuario_id, id, perfil_autor, conteudo)
      values (ator, nota_id, perfil, (p_comando->>'conteudo')::jsonb) on conflict do nothing;
    return jsonb_build_object('id', nota_id);
  end if;

  with pagina as (
    select n.* from operacao.anotacao_apresentacao n
    where antes is null or n.ordem < antes order by n.ordem desc limit 30
  )
  select jsonb_build_object(
    'itens', coalesce(jsonb_agg(jsonb_build_object(
      'ordem', p.ordem, 'id', p.id, 'data', p.criado_em,
      'autor', p.perfil_autor || ' · ' || left(p.ator_usuario_id::text, 8),
      'conteudo', p.conteudo
    ) order by p.ordem desc), '[]'::jsonb),
    'proxima', case when count(*) = 30 then min(p.ordem) end
  ) into resposta from pagina p;
  return resposta;
end $$;

revoke all on function api.anotacoes_apresentacao(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.anotacoes_apresentacao(uuid,uuid,text,jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.anotacoes_migrador'), true);
revoke create on schema api from ffcmapp_anotacoes_owner;
revoke ffcmapp_anotacoes_owner from current_user;
commit;
