-- Item 62. Não cria inscrição nem libera alvo hospedado.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.piloto_precisa_set',
    (not pg_has_role(current_user,'ffcmapp_agenda_importacao_owner','SET'))::text, true);
do $$
begin
  if current_setting('ffcmapp.piloto_precisa_set')::boolean then
    execute format('grant ffcmapp_agenda_importacao_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
end $$;
grant create on schema identidade to ffcmapp_agenda_importacao_owner;
set local role ffcmapp_agenda_importacao_owner;

-- O operador insere uma identidade de teste verificada fora do Portal.
-- A troca exige revogar e criar outra inscrição. O histórico impede reutilizar o ID.
create table identidade.agenda_importacao_inscricao (
  id uuid primary key default gen_random_uuid(),
  origem text not null check (origem ~ '^https://(localhost|127[.]0[.]0[.]1):554(27|47|67|87)$'),
  usuario_id uuid not null,
  concessao_id uuid not null,
  subject text not null check (length(subject) between 1 and 255 and subject !~ '[[:space:]]'),
  revogada_em timestamptz
);
create unique index agenda_importacao_unica_ativa
  on identidade.agenda_importacao_inscricao ((true)) where revogada_em is null;
alter table identidade.agenda_importacao_inscricao enable row level security;
alter table identidade.agenda_importacao_inscricao force row level security;
create policy agenda_importacao_inscricao_owner on identidade.agenda_importacao_inscricao
  to ffcmapp_agenda_importacao_owner using (true) with check (true);
revoke all on identidade.agenda_importacao_inscricao
  from public, anon, authenticated, service_role, ffcmapp_agenda_importacao_executor;

create function identidade.agenda_importacao_so_revogar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.revogada_em is null and new.revogada_em is not null
    and (to_jsonb(old) - 'revogada_em') = (to_jsonb(new) - 'revogada_em') then
    return new;
  end if;
  raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA';
end $$;
revoke all on function identidade.agenda_importacao_so_revogar() from public, anon, authenticated, service_role;
create trigger agenda_importacao_so_revogar before update or delete on identidade.agenda_importacao_inscricao
  for each row execute function identidade.agenda_importacao_so_revogar();

alter table identidade.agenda_importacao_state add column inscricao_id uuid references identidade.agenda_importacao_inscricao(id);
alter table identidade.agenda_importacao_conta add column inscricao_id uuid references identidade.agenda_importacao_inscricao(id);

-- A função original continua executando a autorização da Agenda e as escritas.
-- Apenas a função restrita abaixo pode chamá-la em nome do executor.
revoke execute on function identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)
  from ffcmapp_agenda_importacao_executor;
create function identidade.agenda_importacao_piloto(p_usuario uuid, p_sessao uuid, p_acao text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  inscricao identidade.agenda_importacao_inscricao;
  conta identidade.agenda_importacao_conta;
  concessao uuid;
  resultado jsonb;
begin
  if p_acao in ('listar','desconectar','retirar','lista_local') then
    if p_acao = 'lista_local' then
      resultado := identidade.agenda_importacao_comando(p_usuario,p_sessao,'listar',p_dados);
      return jsonb_build_object('lista',resultado,'geracao',(
        select c.geracao::text from identidade.agenda_importacao_conta c where c.usuario_id = p_usuario));
    end if;
    return identidade.agenda_importacao_comando(p_usuario,p_sessao,p_acao,p_dados);
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ffcmapp.agenda_importacao.' || p_usuario::text, 0));
  perform set_config('request.jwt.claims', jsonb_build_object('sub',p_usuario,'session_id',p_sessao)::text, true);
  select s.concessao_id into concessao from identidade.sessao s
    join public.usuario u on u.id = s.usuario_id
    join identidade.concessao_equipe c on c.id = s.concessao_id and c.usuario_id = u.id
    where s.session_id = p_sessao and s.usuario_id = p_usuario
      and s.revogada_em is null and s.encerrada_em is null
      and u.ativo and u.perfil = 'profissional' and c.perfil = u.perfil and c.estado = 'vinculada'
      and not exists (select 1 from identidade.acesso_gerenciado a where a.usuario_id = u.id and a.estado = 'revogado')
    for share of s, u, c;
  if not found or not exists (
    select 1 from auth_privado.sessoes() a where a.id = p_sessao and a.user_id = p_usuario
      and (a.not_after is null or a.not_after > clock_timestamp())
  ) then raise exception using errcode = '28000', message = 'AGENDA_IMPORTACAO_SESSAO_ENCERRADA'; end if;

  select i.* into inscricao from identidade.agenda_importacao_inscricao i
    where i.revogada_em is null and i.usuario_id = p_usuario and i.concessao_id = concessao
      and i.origem = p_dados->>'origem' for share;
  select c.* into conta from identidade.agenda_importacao_conta c where c.usuario_id = p_usuario;
  if inscricao.id is null or (conta.usuario_id is not null and
    (conta.inscricao_id is distinct from inscricao.id or conta.subject is distinct from inscricao.subject)) then
    if p_acao = 'evidencias' then return null; end if;
    raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA';
  end if;
  if p_acao = 'evidencias' then
    return jsonb_build_object(
      'inscricao',jsonb_build_object('inscricaoId',inscricao.id,'ativa',true,'origem',inscricao.origem,
        'usuarioId',inscricao.usuario_id,'concessaoId',inscricao.concessao_id,'subject',inscricao.subject),
      'sessao',jsonb_build_object('usuarioId',p_usuario,'sessaoId',p_sessao,'concessaoId',concessao,
        'perfil','profissional','vigente',true,'vinculada',true),
      'conta',case when conta.usuario_id is not null then
        jsonb_build_object('subject',conta.subject,'geracao',conta.geracao::text) end);
  end if;
  if inscricao.id::text is distinct from p_dados->>'inscricaoId'
    or (p_acao = 'conectar' and inscricao.subject is distinct from p_dados->>'subject')
    or (p_acao in ('consumir','conectar') and not exists (
      select 1 from identidade.agenda_importacao_state e where e.usuario_id = p_usuario
        and e.sessao_id = p_sessao and e.inscricao_id = inscricao.id))
  then raise exception using errcode = '42501', message = 'AGENDA_IMPORTACAO_RECUSADA'; end if;

  resultado := identidade.agenda_importacao_comando(p_usuario,p_sessao,p_acao,p_dados);
  if p_acao = 'registrar' then
    update identidade.agenda_importacao_state set inscricao_id = inscricao.id where usuario_id = p_usuario;
  elsif p_acao = 'conectar' then
    update identidade.agenda_importacao_conta set inscricao_id = inscricao.id where usuario_id = p_usuario;
  end if;
  return resultado;
end $$;
revoke all on function identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb) to ffcmapp_agenda_importacao_executor;
reset role;
revoke create on schema identidade from ffcmapp_agenda_importacao_owner;
do $$
begin
  if current_setting('ffcmapp.piloto_precisa_set')::boolean then
    execute format('revoke ffcmapp_agenda_importacao_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
