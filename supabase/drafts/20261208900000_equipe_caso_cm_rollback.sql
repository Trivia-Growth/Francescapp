-- Rollback de 20261208900000_equipe_caso_cm.sql (J4b). Rascunho: não é migration, não roda
-- sozinho e só deve ser aplicado com autorização explícita do solicitante (termina em
-- `rollback`; trocar por `commit` só com essa autorização). Devolve o gate só da
-- Administradora à barreira, à concessão, à revogação e à lista de vínculos, e remove o
-- catálogo. Vínculos concedidos ou revogados pelo CM e o histórico de auditoria não mudam.
-- Sem DROP OWNED: no Supabase, postgres não tem esse poder sobre o papel do catálogo (achado do
-- ensaio do release de 05/12/2026); o catálogo sai pelo próprio dono e os grants, um a um. Igual
-- ao reverter.sql do release, menos a linha do histórico de migrations.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.equipe_caso_migrador', current_user, true);

create function pg_temp.remendar(p_assinatura text, p_antes text, p_depois text) returns void
language plpgsql as $$
declare
  alvo oid := to_regprocedure(p_assinatura);
  migrador text := current_setting('ffcmapp.equipe_caso_migrador');
  antes record; depois record; novo text; dono text; esquema text;
  tinha_set boolean := true; tinha_create boolean := true;
begin
  if alvo is null then raise exception 'FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, p.proowner, p.proacl, p.proconfig, p.prosecdef, r.rolname, n.nspname
    into antes from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  dono := antes.rolname; esquema := antes.nspname;
  if p_antes = '' or (length(antes.prosrc) - length(replace(antes.prosrc, p_antes, ''))) / length(p_antes) <> 1 then
    raise exception 'ANCORA_NAO_UNICA: %', p_assinatura;
  end if;
  novo := replace(antes.prosrc, p_antes, p_depois);
  if dono <> migrador then
    tinha_set := pg_has_role(migrador, dono, 'SET');
    -- Membership própria sem SET (mesma proteção da DF-023): o grant temporário a alteraria e o
    -- revoke final a removeria.
    if not tinha_set and exists (select 1 from pg_auth_members m where m.roleid = dono::regrole
      and m.member = migrador::regrole and m.grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET: %', dono;
    end if;
    if not tinha_set then
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
    end if;
    tinha_create := has_schema_privilege(dono, esquema, 'CREATE');
    if not tinha_create then execute format('grant create on schema %I to %I', esquema, dono); end if;
  end if;
  perform set_config('role', dono, true);
  execute replace(pg_get_functiondef(alvo), antes.prosrc, novo);
  perform set_config('role', migrador, true);
  if not tinha_create then execute format('revoke create on schema %I from %I', esquema, dono); end if;
  if not tinha_set then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
  select p.prosrc, p.proowner, p.proacl, p.proconfig, p.prosecdef into depois from pg_proc p where p.oid = alvo;
  if depois.prosrc is distinct from novo or depois.proowner <> antes.proowner
    or depois.proacl is distinct from antes.proacl or depois.proconfig is distinct from antes.proconfig
    or depois.prosecdef <> antes.prosecdef then
    raise exception 'REMENDO_NAO_PRESERVADO: %', p_assinatura;
  end if;
end $$;

-- Os remendos ao contrário e na ordem inversa: o ramo do CM sai, o resto do corpo fica.
select pg_temp.remendar('api.listar_vinculos_profissionais_privado(uuid,uuid,uuid)',
$d$(sessao#>>'{usuario,perfil}' is distinct from 'administrador'
  and not (sessao#>>'{usuario,perfil}'='profissional' and cadastro.cm_gere_equipe(ator,p_paciente_id))) then$d$,
$a$sessao#>>'{usuario,perfil}' is distinct from 'administrador' then$a$);
select pg_temp.remendar('operacao.conceder_acesso_paciente_privado(jsonb)',
$d$  begin
   insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values(acesso,paciente,destinatario,ator,e->'motivo');
  exception when unique_violation then
   if not cadastro.cm_gere_equipe(ator,paciente) then raise; end if;
   delete from operacao.requisicao where id=anterior.id;
   insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values(gen_random_uuid(),ator,'api.conceder_acesso_paciente','acesso_paciente',acesso,'negado',req);
   if not found then raise exception using errcode='P0002',message='AUDITORIA_NAO_INSERIDA'; end if;
   return jsonb_build_object('ok',false,'erro',jsonb_build_object('codigo','conflito'),'request_id',req);
  end;
 end if;$d$,
$a$  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
   values(acesso,paciente,destinatario,ator,e->'motivo');
 end if;$a$);
select pg_temp.remendar('operacao.revogar_acesso_paciente_privado(jsonb)',
$d$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  -- J4b: o CM responsável revoga no caso que gere, exceto o vínculo de quem gere o caso.
  elsif contexto_gerenciado->>'perfil'='profissional' and cadastro.cm_pode_revogar(ator,paciente,acesso) then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$d$,
$a$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$a$);
select pg_temp.remendar('operacao.conceder_acesso_paciente_privado(jsonb)',
$d$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  -- J4b: o CM responsável concede no caso que gere, a outro profissional ativo, com o id do
  -- vínculo derivado de (ator, caso, profissional, chave): o id do cliente não é confiado.
  elsif contexto_gerenciado->>'perfil'='profissional' and cadastro.cm_pode_conceder(ator,paciente,destinatario)
   and acesso=cadastro.cm_id_derivado('acesso',ator::text,paciente::text,destinatario::text,coalesce(e->>'chave_idempotencia','')) then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$d$,
$a$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$a$);
select pg_temp.remendar('operacao.acesso_barreira_composicao_privada(jsonb)',
$d$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  -- J4b: o CM responsável reserva só no caso que gere, com a reserva derivada do próprio caso;
  -- consultar, encerrar e reconhecer valem para quem gere algum caso ou já tem a própria
  -- barreira (encerrar o que abriu), e o comando de encerramento é derivado da própria reserva.
  elsif contexto_gerenciado->>'perfil'='profissional' and (
   (acao='api.reservar_concessao_acesso_profissional'
    and reserva=cadastro.cm_id_derivado('reserva',ator::text,paciente::text,epoca::text,acao_alvo,coalesce(acesso_alvo::text,''))
    and (case when acao_alvo='revogar'
     then cadastro.cm_pode_revogar(ator,paciente,acesso_alvo) else cadastro.cm_gere_equipe(ator,paciente) end))
   or (acao<>'api.reservar_concessao_acesso_profissional'
    and (acao<>'api.encerrar_concessao_acesso_profissional'
     or comando=cadastro.cm_id_derivado('comando',ator::text,epoca::text,coalesce(reserva::text,'')))
    and (cadastro.cm_gere_algum_caso(ator)
     or exists(select 1 from operacao.barreira_concessao_acesso_profissional x where x.ator_usuario_id=ator)))) then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$d$,
$a$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$a$);
drop function pg_temp.remendar(text, text, text);

drop policy equipe_caso_cm_conceder_paciente on cadastro.paciente;
drop policy equipe_caso_cm_conceder_paciente_lock on cadastro.paciente;
drop policy equipe_caso_cm_conceder_select on cadastro.acesso_paciente;
drop policy equipe_caso_cm_conceder_insert on cadastro.acesso_paciente;
drop policy equipe_caso_cm_revogar_paciente on cadastro.paciente;
drop policy equipe_caso_cm_revogar_paciente_lock on cadastro.paciente;
drop policy equipe_caso_cm_revogar_select on cadastro.acesso_paciente;
drop policy equipe_caso_cm_revogar_update on cadastro.acesso_paciente;
drop policy equipe_caso_cm_listar on cadastro.acesso_paciente;

-- O catálogo é removido pelo próprio dono (no Supabase, postgres não tem DROP OWNED sobre ele).
grant ffcmapp_equipe_caso_owner to current_user with inherit false, set true;
set local role ffcmapp_equipe_caso_owner;
drop function api.equipe_caso_catalogo(uuid, uuid);
select set_config('role', current_setting('ffcmapp.equipe_caso_migrador'), true);
drop policy equipe_caso_usuario on public.usuario;
drop policy equipe_caso_vinculo on cadastro.acesso_paciente;
drop policy equipe_caso_nome on identidade.acesso_gerenciado;
drop policy equipe_caso_concessao on identidade.concessao_equipe;
drop policy equipe_caso_auditoria on auditoria.evento;
-- Privilégios dados ao papel, um a um (o de EXECUTE da sessão, pelo dono que o concedeu).
revoke all on schema public, cadastro, identidade, auditoria, auth_privado, api from ffcmapp_equipe_caso_owner;
revoke all on function auth_privado.uid(), cadastro.gere_caso(uuid, uuid), cadastro.case_manager_atual(uuid)
  from ffcmapp_equipe_caso_owner;
revoke all on public.usuario, cadastro.acesso_paciente, identidade.acesso_gerenciado,
  identidade.concessao_equipe, auditoria.evento from ffcmapp_equipe_caso_owner;
do $$
declare dono text; concedido boolean := false;
begin
  select r.rolname into strict dono from pg_proc p join pg_roles r on r.oid = p.proowner
    where p.oid = 'api.consultar_sessao_nativa(uuid)'::regprocedure;
  if dono <> current_user and not pg_has_role(current_user, dono, 'SET') then
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
    concedido := true;
  end if;
  perform set_config('role', dono, true);
  execute 'revoke all on function api.consultar_sessao_nativa(uuid) from ffcmapp_equipe_caso_owner';
  perform set_config('role', current_setting('ffcmapp.equipe_caso_migrador'), true);
  if concedido then
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end if;
end $$;
revoke ffcmapp_equipe_caso_owner from current_user;
drop role ffcmapp_equipe_caso_owner;

drop function cadastro.cm_id_derivado(text[]);
drop function cadastro.cm_gere_algum_caso(uuid);
drop function cadastro.cm_ve_vinculo(uuid, uuid, uuid);
drop function cadastro.cm_pode_revogar(uuid, uuid, uuid);
drop function cadastro.cm_pode_conceder(uuid, uuid, uuid);
drop function cadastro.cm_gere_equipe(uuid, uuid);
rollback;
