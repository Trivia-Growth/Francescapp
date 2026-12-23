-- Item 62. Sem concessão a logins de runtime, inscrição inicial ou autorização de hospedagem.
begin;
set local lock_timeout = '5s';
create role ffcmapp_agenda_importacao_operador nologin noinherit nobypassrls;
grant usage on schema identidade to ffcmapp_agenda_importacao_operador;
grant select (metodo,subject_google) on identidade.concessao_equipe to ffcmapp_agenda_importacao_owner;
grant select (metodo) on identidade.sessao to ffcmapp_agenda_importacao_owner;
grant select (dominio_workspace,google_unico_oauth_confirmado) on identidade.configuracao_auth_nativo
  to ffcmapp_agenda_importacao_owner;
create policy agenda_importacao_config on identidade.configuracao_auth_nativo
  for select to ffcmapp_agenda_importacao_owner using (true);
grant execute on function auth_privado.identidades() to ffcmapp_agenda_importacao_owner;
select set_config('ffcmapp.adm_importacao_set',
  (not pg_has_role(current_user,'ffcmapp_agenda_importacao_owner','SET'))::text,true);
do $$ begin
  if current_setting('ffcmapp.adm_importacao_set')::boolean then
    execute format('grant ffcmapp_agenda_importacao_owner to %I with inherit false, set true granted by %I',current_user,current_user);
  end if;
end $$;
grant create on schema identidade to ffcmapp_agenda_importacao_owner;
set local role ffcmapp_agenda_importacao_owner;

-- Mesmo índice parcial de unicidade e mesma imutabilidade do ID nas duas modalidades.
alter table identidade.agenda_importacao_inscricao
  add column alvo_ref text, add column revisao text,
  drop constraint agenda_importacao_inscricao_origem_check,
  add constraint agenda_importacao_inscricao_alvo check (
    (alvo_ref is null and revisao is null and origem ~ '^https://(localhost|127[.]0[.]0[.]1):554(27|47|67|87)$')
    or (alvo_ref is not null and revisao is not null and alvo_ref ~ '^[a-z]{20}$'
      and revisao ~ '^[A-Za-z0-9_-]{1,160}$' and origem ~ '^https://([a-z0-9-]+[.])+[a-z]{2,63}$'
      and origem !~ '(--|[.]localhost$)'));

create table identidade.agenda_importacao_trilha (
  inscricao_id uuid not null references identidade.agenda_importacao_inscricao(id),
  acao text not null check (acao in ('inscrever','revogar')),
  operador oid not null default (session_user::regrole::oid),
  instante timestamptz not null default clock_timestamp(),
  motivo text not null check (motivo in ('prova_ficticia','encerramento','interrupcao')),
  primary key (inscricao_id,acao)
);
alter table identidade.agenda_importacao_trilha enable row level security;
alter table identidade.agenda_importacao_trilha force row level security;
create policy agenda_importacao_trilha_inserir on identidade.agenda_importacao_trilha
  for insert to ffcmapp_agenda_importacao_owner with check (true);
create policy agenda_importacao_trilha_atestado on identidade.agenda_importacao_trilha
  for select to ffcmapp_agenda_importacao_owner using (acao='inscrever');
revoke all on identidade.agenda_importacao_trilha, identidade.agenda_importacao_inscricao
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_executor,ffcmapp_agenda_importacao_operador;

-- Identidade já conferida pelo Auth para a mesma concessão. Não aceitar sub do operador.
create function identidade.agenda_importacao_identidade(p_usuario uuid,p_concessao uuid)
returns text language plpgsql set search_path = '' as $$
declare anterior text := current_setting('request.jwt.claims',true); sujeito text;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',p_usuario)::text,true);
  -- Aguardar a concessão antes de obter o snapshot de Auth e domínio.
  -- Estas fontes externas ainda podem mudar depois da leitura.
  perform 1 from identidade.concessao_equipe c join public.usuario u on u.id=c.usuario_id
    where c.id=p_concessao and u.id=p_usuario for share of c,u;
  if not found then raise no_data_found; end if;
  select c.subject_google into strict sujeito
    from identidade.concessao_equipe c join public.usuario u on u.id = c.usuario_id
    join auth_privado.identidades() i on i.user_id = u.id and i.provider = 'google'
      and i.provider_id = c.subject_google and i.identity_data->>'sub' = i.provider_id
      and i.identity_data->>'email_verified' = 'true'
    join identidade.configuracao_auth_nativo conf on conf.google_unico_oauth_confirmado
      and i.identity_data#>>'{custom_claims,hd}' = conf.dominio_workspace
    where (select count(*) from auth_privado.identidades() j where j.user_id=p_usuario and j.provider='google')=1
      and c.id = p_concessao and u.id = p_usuario and c.estado = 'vinculada'
      and c.metodo = 'google_workspace' and u.ativo and u.perfil = 'profissional' and c.perfil = u.perfil
      and not exists (select 1 from identidade.acesso_gerenciado a where a.usuario_id = u.id and a.estado = 'revogado');
  perform set_config('request.jwt.claims',coalesce(anterior,''),true);
  return sujeito;
exception when no_data_found or too_many_rows then
  raise exception using errcode='42501', message='AGENDA_IMPORTACAO_IDENTIDADE_RECUSADA';
end $$;
revoke all on function identidade.agenda_importacao_identidade(uuid,uuid)
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_executor,ffcmapp_agenda_importacao_operador;

-- O operador atesta a dedicação da conta ao teste. Não há interface no Portal.
create function identidade.agenda_importacao_inscrever_teste(
  p_usuario uuid,p_concessao uuid,p_origem text,p_ref text,p_revisao text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare novo uuid; sujeito text;
begin
  if p_origem is null or p_ref is null or p_revisao is null then
    raise exception using errcode='42501', message='AGENDA_IMPORTACAO_ALVO_AUSENTE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ffcmapp.agenda_importacao.' || p_usuario::text,0));
  sujeito := identidade.agenda_importacao_identidade(p_usuario,p_concessao);
  insert into identidade.agenda_importacao_inscricao(origem,alvo_ref,revisao,usuario_id,concessao_id,subject)
    values (p_origem,p_ref,p_revisao,p_usuario,p_concessao,sujeito) returning id into novo;
  insert into identidade.agenda_importacao_trilha(inscricao_id,acao,motivo) values (novo,'inscrever','prova_ficticia');
  return novo;
exception when check_violation or not_null_violation then
  raise exception using errcode='42501', message='AGENDA_IMPORTACAO_ALVO_RECUSADO';
end $$;

create function identidade.agenda_importacao_revogar_teste(p_id uuid,p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_motivo is null or p_motivo not in ('encerramento','interrupcao') then
    raise exception using errcode='42501', message='AGENDA_IMPORTACAO_MOTIVO_RECUSADO';
  end if;
  update identidade.agenda_importacao_inscricao set revogada_em=clock_timestamp()
    where id=p_id and alvo_ref is not null and revogada_em is null;
  if not found then raise exception using errcode='42501', message='AGENDA_IMPORTACAO_REVOGACAO_RECUSADA'; end if;
  insert into identidade.agenda_importacao_trilha(inscricao_id,acao,motivo) values (p_id,'revogar',p_motivo);
end $$;
revoke all on function identidade.agenda_importacao_inscrever_teste(uuid,uuid,text,text,text),
  identidade.agenda_importacao_revogar_teste(uuid,text)
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_executor;
grant execute on function identidade.agenda_importacao_inscrever_teste(uuid,uuid,text,text,text),
  identidade.agenda_importacao_revogar_teste(uuid,text) to ffcmapp_agenda_importacao_operador;

-- Preservar a implementação revisada, fechando o acesso pelo OID antigo inclusive em planos preparados.
alter function identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb) rename to agenda_importacao_piloto_interno;
revoke all on function identidade.agenda_importacao_piloto_interno(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_executor,ffcmapp_agenda_importacao_operador;

-- Interface privada. Sem política institucional aprovada, a única resposta é ausência de prova.
-- Nenhum campo da requisição, flag ou GUC substitui a futura fonte sob trava.
create function identidade.agenda_importacao_exclusao_espelho(uuid,uuid,uuid)
returns jsonb language sql volatile set search_path = '' as $$ select null::jsonb $$;
revoke all on function identidade.agenda_importacao_exclusao_espelho(uuid,uuid,uuid)
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_executor,ffcmapp_agenda_importacao_operador;

create function identidade.agenda_importacao_piloto(p_usuario uuid,p_sessao uuid,p_acao text,p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  i identidade.agenda_importacao_inscricao;
  titular jsonb;
  exclusao jsonb;
  vinculo jsonb;
begin
  -- O comando legado recebe somente as revisões do evento e do item local.
  -- Manter também os payloads de manutenção sem objeto JSON.
  if p_acao in ('listar','lista_local','retirar','desconectar') then
    return identidade.agenda_importacao_piloto_interno(p_usuario,p_sessao,p_acao,p_dados);
  end if;
  if p_dados->>'origem' ~ '^https://(localhost|127[.]0[.]0[.]1):554(27|47|67|87)$' then
    return identidade.agenda_importacao_piloto_interno(p_usuario,p_sessao,p_acao,p_dados - 'revisaoDeploy');
  end if;
  -- A interna trava sessão, usuário, concessão e inscrição até o fim desta transação.
  titular := identidade.agenda_importacao_piloto_interno(p_usuario,p_sessao,'evidencias',p_dados);
  select * into i from identidade.agenda_importacao_inscricao
    where id=(titular #>> '{inscricao,inscricaoId}')::uuid and revogada_em is null and alvo_ref is not null
      and alvo_ref=p_dados->>'ref' and jsonb_typeof(p_dados->'revisaoDeploy')='string'
      and revisao=p_dados->>'revisaoDeploy' and origem=p_dados->>'origem'
      and usuario_id=p_usuario for share;
  if not found then
    raise exception using errcode='42501', message='AGENDA_IMPORTACAO_FONTE_RECUSADA';
  end if;
  if (p_acao in ('importar','atualizar') and (jsonb_typeof(p_dados->'revisao') is distinct from 'string'
      or length(p_dados->>'revisao') not between 1 and 256))
    or (p_acao='atualizar' and (jsonb_typeof(p_dados->'revisaoLocal') is distinct from 'string'
      or length(p_dados->>'revisaoLocal') not between 1 and 256)) then
    raise exception using errcode='42501', message='AGENDA_IMPORTACAO_REVISAO_RECUSADA';
  end if;
  -- A dedicação é atestada pelo operador na inscrição, não inferida da aparência da conta.
  if not exists (select 1 from identidade.agenda_importacao_trilha t
      where t.inscricao_id=i.id and t.acao='inscrever' and t.motivo='prova_ficticia')
    or not exists (select 1 from identidade.sessao s
    where s.session_id=p_sessao and s.usuario_id=p_usuario and s.concessao_id=i.concessao_id and s.metodo='google_workspace')
    or i.subject is distinct from identidade.agenda_importacao_identidade(p_usuario,i.concessao_id)
    or has_function_privilege('ffcmapp_agenda_importacao_executor',
      'identidade.agenda_importacao_piloto_interno(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('ffcmapp_agenda_importacao_executor',
      'identidade.agenda_importacao_comando(uuid,uuid,text,jsonb)','EXECUTE') then
    raise exception using errcode='42501', message='AGENDA_IMPORTACAO_FONTE_RECUSADA';
  end if;
  vinculo := jsonb_build_object('usuarioId',p_usuario,'concessaoId',i.concessao_id,'inscricaoId',i.id);
  exclusao := identidade.agenda_importacao_exclusao_espelho(p_usuario,i.concessao_id,i.id);
  if exclusao is distinct from (vinculo || jsonb_build_object(
     'selecao',true,'fila',true,'gatilhos',true,'cron',true,'retomada',true)) then
    raise exception using errcode='42501', message='AGENDA_IMPORTACAO_SEM_EXCLUSAO';
  end if;
  if p_acao='evidencias' then
    return jsonb_build_object('ref',i.alvo_ref,'revisaoDeploy',i.revisao,'rpc','agenda_importacao_piloto',
      'originalExecutavel',false,'inscricoesAtivas',1,'titular',titular,'exclusaoEspelho',exclusao,
      'identidadeDedicada',vinculo || jsonb_build_object('subjectVerificado',i.subject,'exclusivaParaTeste',true));
  end if;
  return identidade.agenda_importacao_piloto_interno(p_usuario,p_sessao,p_acao,p_dados - 'revisaoDeploy');
end $$;
revoke all on function identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_operador;
grant execute on function identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)
  to ffcmapp_agenda_importacao_executor;
reset role;
revoke create on schema identidade from ffcmapp_agenda_importacao_owner;
do $$ begin
  if current_setting('ffcmapp.adm_importacao_set')::boolean then
    execute format('revoke ffcmapp_agenda_importacao_owner from %I granted by %I',current_user,current_user);
  end if;
end $$;
commit;
