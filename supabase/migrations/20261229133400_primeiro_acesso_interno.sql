-- O Auth troca a senha na sessão recém-autenticada. Somente o servidor que
-- verificou essa troca pode ativar a reserva. O navegador não recebe essa sessão.
begin;
set local lock_timeout='4s';
create policy auditoria_troca_inicial on auditoria.evento for insert to ffcmapp_acessos_owner
 with check(tipo_objeto='acesso_gerenciado' and acao='trocar_senha_inicial' and resultado='permitido'
 and ator_usuario_id is not null and objeto_id is not null);

do $$
declare tinha boolean := pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET');
begin
  if not tinha then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_acessos_owner'::regrole
        and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
  perform set_config('ffcmapp.troca_inicial_tinha', tinha::text, true);
end $$;
grant create on schema api to ffcmapp_acessos_owner;
set local role ffcmapp_acessos_owner;


-- A antiga RPC com OTP não pode servir de caminho alternativo para a ativação.
revoke execute on function api.confirmar_email_acesso_interno_nativo(uuid) from public,anon,authenticated,service_role;

create function api.primeiro_acesso_interno(p_usuario uuid,p_operacao uuid,p_request_id uuid,p_ativar boolean)
returns boolean language plpgsql security definer set search_path='' set row_security=on as $$
declare g identidade.acesso_gerenciado;
begin
 if p_request_id is null or p_ativar is null then return false; end if;
 select * into g from identidade.acesso_gerenciado
   where usuario_id=p_usuario and operacao_id=p_operacao and metodo='interno'
   and estado='aguardando_confirmacao_email' for update;
 if not found or not exists (
   select 1 from auth_privado.conta_gerenciada(p_usuario) u
   where u.id=p_usuario and u.email_confirmado and u.operacao_id=g.operacao_id::text
   and identidade.email_auth_hmac_nativo(p_usuario)=g.email_hmac
 ) then return false; end if;
 if not p_ativar then return true; end if;
 update identidade.acesso_gerenciado set estado='ativo' where operacao_id=g.operacao_id;
 if not found then raise exception 'RESERVA_INDISPONIVEL'; end if;
 insert into identidade.ativacao_acesso_interno(operacao_id) values (g.operacao_id);
 insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values(gen_random_uuid(),p_usuario,'trocar_senha_inicial','acesso_gerenciado',g.operacao_id,'permitido',p_request_id);
 if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
 return true;
end $$;
revoke all on function api.primeiro_acesso_interno(uuid,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function api.primeiro_acesso_interno(uuid,uuid,uuid,boolean) to service_role;
reset role;
revoke create on schema api from ffcmapp_acessos_owner;
do $$
begin
  if current_setting('ffcmapp.troca_inicial_tinha') = 'false' then
    execute format('revoke ffcmapp_acessos_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
