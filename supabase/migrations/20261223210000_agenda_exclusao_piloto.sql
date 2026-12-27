-- Item 62. Sem inscrição inicial, acesso de runtime ou liberação hospedada.
begin;
set local lock_timeout = '5s';
do $$
declare dono text;
begin
  foreach dono in array array['ffcmapp_agenda_espelho_owner','ffcmapp_agenda_importacao_owner'] loop
    if not pg_has_role(current_user,dono,'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I',dono,current_user,current_user);
      perform set_config('ffcmapp.temporario_'||dono,'1',true);
    end if;
  end loop;
end $$;
grant create on schema operacao to ffcmapp_agenda_espelho_owner;
grant create on schema identidade to ffcmapp_agenda_importacao_owner;
grant create on schema identidade to ffcmapp_agenda_espelho_owner;
set local role ffcmapp_agenda_espelho_owner;

-- A própria linha travada por proximo() conserva a quarentena após revogação.
alter table operacao.agenda_espelho_profissional
  add column piloto_inscricao uuid,
  add column piloto_concessao uuid,
  add constraint agenda_piloto_isolado check (
    (piloto_inscricao is null and piloto_concessao is null) or
    (piloto_inscricao is not null and piloto_concessao is not null and pendente_em is null
      and agenda_id is null and concessao_compartilhada is null and not suspender and revogacao_desde is null));
create unique index agenda_espelho_unico_piloto on operacao.agenda_espelho_profissional ((true))
  where piloto_inscricao is not null;

create or replace view operacao.agenda_espelho_concessoes with (security_invoker = true) as
select c.usuario_id, c.id, c.email_cifrado
from identidade.concessao_equipe c
join public.usuario u on u.id = c.usuario_id
where c.estado = 'vinculada' and c.perfil = 'profissional' and u.ativo and u.perfil = c.perfil
  and (c.metodo = 'google_workspace' or (c.metodo = 'interno' and exists (
    select 1 from identidade.acesso_gerenciado a
    where a.usuario_id = u.id and a.concessao_id = c.id and a.estado = 'ativo'
      and a.metodo = 'interno' and a.funcao in ('case_manager', 'profissional')
  )))
  and not exists (
    select 1 from identidade.acesso_gerenciado a where a.usuario_id = u.id and a.estado = 'revogado'
  )
  and not exists (select from operacao.agenda_espelho_profissional p
    where p.usuario_id=u.id and p.piloto_inscricao is not null);

-- ON CONFLICT espera inclusive quando a seleção anterior à espera viu a conta elegível.
create or replace function operacao.agenda_espelho_enfileirar(p_usuario uuid,p_suspender boolean default false)
returns void language sql set search_path = '' as $$
  insert into operacao.agenda_espelho_profissional as d (usuario_id, suspender, revogacao_desde)
    values (p_usuario, p_suspender, case when p_suspender then clock_timestamp() end)
  on conflict (usuario_id) do update set
    suspender = d.suspender or excluded.suspender,
    revogacao_desde = coalesce(d.revogacao_desde, excluded.revogacao_desde),
    pendente_em = clock_timestamp(), tentativas = 0
  where d.piloto_inscricao is null
$$;

-- Itens e limpezas seguem o upsert da fila. O diário usa outra conexão e não pode
-- esperar a linha que o despacho já detém. Serializar só a reserva e a quarentena.
create function operacao.agenda_espelho_guardar_piloto() returns trigger
language plpgsql set search_path = '' as $$
declare diario boolean := tg_table_name in ('agenda_espelho_mutacao','agenda_espelho_retirada_acl');
begin
  if diario then
    perform pg_advisory_xact_lock(hashtextextended('agenda.diario.'||new.usuario_id::text,0));
  end if;
  if exists (select from operacao.agenda_espelho_profissional p
      where p.usuario_id=new.usuario_id and p.piloto_inscricao is not null) then
    if diario then
      raise exception using errcode='42501',message='AGENDA_PILOTO_SEM_DESPACHO';
    end if;
    -- Sem agenda, ACL, intenção ou item anterior. Nenhuma limpeza material a descartar.
    return null;
  end if;
  return new;
end $$;
revoke all on function operacao.agenda_espelho_guardar_piloto() from public,anon,authenticated,service_role;
create trigger agenda_guardar_piloto before insert on operacao.agenda_espelho_mutacao
  for each row execute function operacao.agenda_espelho_guardar_piloto();
create trigger agenda_guardar_piloto before insert on operacao.agenda_espelho_retirada_acl
  for each row execute function operacao.agenda_espelho_guardar_piloto();
create trigger agenda_guardar_piloto before insert on operacao.agenda_espelho_item
  for each row execute function operacao.agenda_espelho_guardar_piloto();
create trigger agenda_guardar_piloto before insert on operacao.agenda_espelho_limpeza
  for each row execute function operacao.agenda_espelho_guardar_piloto();

create function identidade.agenda_espelho_isolar_piloto(u uuid,c uuid,i uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare fila operacao.agenda_espelho_profissional;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode='42501',message='AGENDA_PILOTO_ISOLAMENTO';
  end if;
  insert into operacao.agenda_espelho_profissional(usuario_id,pendente_em) values (u,null)
    on conflict (usuario_id) do nothing;
  select * into strict fila from operacao.agenda_espelho_profissional where usuario_id=u for update;
  perform pg_advisory_xact_lock(hashtextextended('agenda.diario.'||u::text,0));
  if fila.piloto_inscricao is not null or fila.agenda_id is not null or fila.suspender
    or fila.revogacao_desde is not null or fila.concessao_compartilhada is not null
    or fila.tentativas <> 0 or fila.ultimo_resultado not in ('pendente','confirmado')
    or not exists (select from operacao.agenda_espelho_concessoes where usuario_id=u and id=c)
    or exists (select from cadastro.acesso_paciente where usuario_id=u)
    or exists (select from operacao.agenda_espelho_item where usuario_id=u)
    or exists (select from operacao.agenda_espelho_limpeza where usuario_id=u)
    or exists (select from operacao.agenda_espelho_mutacao where usuario_id=u)
    or exists (select from operacao.agenda_espelho_retirada_acl where usuario_id=u)
    or exists (select from operacao.agenda_espelho_criacao_abandonada where usuario_id=u)
    then raise exception using errcode='42501',message='AGENDA_PILOTO_NAO_ISOLAVEL'; end if;
  update operacao.agenda_espelho_profissional
    set pendente_em=null,piloto_inscricao=i,piloto_concessao=c where usuario_id=u;
end $$;
revoke all on function identidade.agenda_espelho_isolar_piloto(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function identidade.agenda_espelho_isolar_piloto(uuid,uuid,uuid) to ffcmapp_agenda_importacao_owner;

set local role ffcmapp_agenda_importacao_owner;
-- Atestado explícito do operador para o trio exato. Nenhum dado do Portal.
create function identidade.agenda_importacao_isolar_teste(u uuid,c uuid,i uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare sujeito text;
begin
  perform pg_advisory_xact_lock(hashtextextended('ffcmapp.agenda_importacao.'||u::text,0));
  sujeito := identidade.agenda_importacao_identidade(u,c);
  perform 1 from identidade.agenda_importacao_inscricao s
    where s.id=i and s.usuario_id=u and s.concessao_id=c and s.subject=sujeito
      and s.revogada_em is null and s.alvo_ref is not null
      and exists (select from identidade.agenda_importacao_trilha t where t.inscricao_id=s.id
        and t.acao='inscrever' and t.motivo='prova_ficticia')
    for share of s;
  if not found then raise exception using errcode='42501',message='AGENDA_PILOTO_VINCULO'; end if;
  perform identidade.agenda_espelho_isolar_piloto(u,c,i);
end $$;
revoke all on function identidade.agenda_importacao_isolar_teste(uuid,uuid,uuid)
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_executor;
grant execute on function identidade.agenda_importacao_isolar_teste(uuid,uuid,uuid)
  to ffcmapp_agenda_importacao_operador;
reset role;
revoke create on schema operacao from ffcmapp_agenda_espelho_owner;
revoke create on schema identidade from ffcmapp_agenda_importacao_owner,ffcmapp_agenda_espelho_owner;
do $$
declare dono text;
begin
  foreach dono in array array['ffcmapp_agenda_espelho_owner','ffcmapp_agenda_importacao_owner'] loop
    if current_setting('ffcmapp.temporario_'||dono,true)='1' then
      execute format('revoke %I from %I granted by %I',dono,current_user,current_user);
    end if;
  end loop;
end $$;
commit;
