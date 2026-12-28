-- Item 62. Fonte privada da marca existente. Sem inscrição ou configuração inicial.
begin;
set local lock_timeout = '5s';
do $$
declare dono text;
begin
  foreach dono in array array['ffcmapp_agenda_espelho_owner','ffcmapp_agenda_importacao_owner'] loop
    perform set_config('ffcmapp.fonte_exclusao_'||dono, '0', true);
    if not pg_has_role(current_user,dono,'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I',dono,current_user,current_user);
      perform set_config('ffcmapp.fonte_exclusao_'||dono, '1', true);
    end if;
  end loop;
end $$;
grant create on schema identidade to ffcmapp_agenda_espelho_owner, ffcmapp_agenda_importacao_owner;
set local role ffcmapp_agenda_espelho_owner;

create function identidade.agenda_espelho_conferir_exclusao_piloto(
  p_usuario uuid, p_concessao uuid, p_inscricao uuid
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode='42501',message='AGENDA_PILOTO_ISOLAMENTO';
  end if;

  -- Travar a mesma linha do despacho, sem modificar a fila. A ordem é fila → diário.
  perform 1 from operacao.agenda_espelho_profissional p
    where p.usuario_id = p_usuario and p.piloto_concessao = p_concessao
      and p.piloto_inscricao = p_inscricao and p.pendente_em is null
      and p.agenda_id is null and p.concessao_compartilhada is null
      and not p.suspender and p.revogacao_desde is null and p.tentativas = 0
      and p.ultimo_resultado in ('pendente','confirmado')
    for share of p;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('agenda.diario.'||p_usuario::text,0));

  -- Nova instrução em READ COMMITTED: ver o que foi confirmado durante a espera.
  return not exists (select from operacao.agenda_espelho_concessoes where usuario_id = p_usuario)
    and not exists (select from cadastro.acesso_paciente where usuario_id = p_usuario)
    and not exists (select from operacao.agenda_espelho_item where usuario_id = p_usuario)
    and not exists (select from operacao.agenda_espelho_limpeza where usuario_id = p_usuario)
    and not exists (select from operacao.agenda_espelho_mutacao where usuario_id = p_usuario)
    and not exists (select from operacao.agenda_espelho_retirada_acl where usuario_id = p_usuario)
    and not exists (select from operacao.agenda_espelho_criacao_abandonada where usuario_id = p_usuario);
end $$;
revoke all on function identidade.agenda_espelho_conferir_exclusao_piloto(uuid,uuid,uuid)
  from public,anon,authenticated,service_role,ffcmapp_agenda_importacao_executor,
    ffcmapp_agenda_importacao_operador,ffcmapp_agenda_espelho_executor,ffcmapp_agenda_espelho_oauth_executor;
grant execute on function identidade.agenda_espelho_conferir_exclusao_piloto(uuid,uuid,uuid)
  to ffcmapp_agenda_importacao_owner;

set local role ffcmapp_agenda_importacao_owner;
create or replace function identidade.agenda_importacao_exclusao_espelho(uuid,uuid,uuid)
returns jsonb language sql volatile set search_path = '' as $$
  select case when identidade.agenda_espelho_conferir_exclusao_piloto($1,$2,$3) then
    jsonb_build_object('usuarioId',$1,'concessaoId',$2,'inscricaoId',$3,
      'selecao',true,'fila',true,'gatilhos',true,'cron',true,'retomada',true)
  end
$$;
reset role;
revoke create on schema identidade from ffcmapp_agenda_espelho_owner, ffcmapp_agenda_importacao_owner;
do $$
declare dono text;
begin
  foreach dono in array array['ffcmapp_agenda_espelho_owner','ffcmapp_agenda_importacao_owner'] loop
    if current_setting('ffcmapp.fonte_exclusao_'||dono) = '1' then
      execute format('revoke %I from %I granted by %I',dono,current_user,current_user);
    end if;
  end loop;
end $$;
commit;
