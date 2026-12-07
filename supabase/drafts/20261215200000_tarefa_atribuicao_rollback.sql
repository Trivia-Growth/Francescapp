-- Rollback de 20261215200000_tarefa_atribuicao.sql. Rascunho: não é migration, não roda sozinho
-- e só deve ser aplicado com autorização explícita do solicitante (termina em `rollback`; trocar
-- por `commit` só com essa autorização). Devolve a leitura das tarefas só à profissional com
-- vínculo e remove a atribuição por conta. ATENÇÃO: apaga as atribuições gravadas (a tabela sai);
-- exportar antes se houver dado real. O conteúdo das tarefas (e o texto antigo) não é tocado.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.tarefa_atribuicao_migrador', current_user, true);

create function pg_temp.remendar(p_assinatura text, p_antes text, p_depois text) returns void
language plpgsql as $$
declare
  alvo oid := to_regprocedure(p_assinatura);
  migrador text := current_setting('ffcmapp.tarefa_atribuicao_migrador');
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

select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
$antes$  if contexto_gerenciado->>'perfil' in ('profissional','administrador') then$antes$,
$depois$  if contexto_gerenciado->>'perfil' in ('profissional') then$depois$);
select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
$antes$   if found and perfil in ('profissional','administrador') and sujeito=google.provider_id then$antes$,
$depois$   if found and perfil = 'profissional' and sujeito=google.provider_id then$depois$);
select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
$antes$
 -- 06/12/2026 (D5 e tarefas por conta): a Administradora lê as tarefas de qualquer caso, com a
 -- leitura auditada como as demais, e não grava conteúdo; gravar segue só da profissional com
 -- vínculo vigente travado.
 if perfil='administrador' then
  if acao='api.ler_tarefas_cuidado' then
   perform 1 from public.usuario u where u.id=ator and u.ativo and u.perfil='administrador';
  else
   perform 1 where false;
  end if;
 else
  perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente and ap.usuario_id=ator and ap.revogada_em is null for share;
 end if;
 if not found then$antes$,
$depois$
 perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente and ap.usuario_id=ator and ap.revogada_em is null for share;
 if not found then$depois$);
select pg_temp.remendar('operacao.tela_ficha_bloco(text,uuid,text,uuid,boolean,uuid)',
  $antes$    when 'tarefas' then p_perfil in ('profissional', 'administrador')$antes$,
  $depois$    when 'tarefas' then p_perfil = 'profissional'$depois$);
drop function pg_temp.remendar(text, text, text);
drop policy tarefa_owner_paciente_administradora on cadastro.paciente;
drop policy tarefa_insert_so_profissional on cadastro.tarefa_cuidado;
drop policy tarefa_versao_insert_so_profissional on cadastro.tarefa_cuidado_versao;

grant ffcmapp_tarefa_atribuicao_owner to current_user with inherit false, set true;
set local role ffcmapp_tarefa_atribuicao_owner;
drop function api.tarefa_atribuicao(uuid,uuid,text,jsonb);
select set_config('role', current_setting('ffcmapp.tarefa_atribuicao_migrador'), true);
revoke ffcmapp_tarefa_atribuicao_owner from current_user;

drop policy atribuicao_paciente on cadastro.paciente;
drop policy atribuicao_paciente_trava on cadastro.paciente;
drop policy atribuicao_tarefa on cadastro.tarefa_cuidado;
drop policy atribuicao_acesso on cadastro.acesso_paciente;
drop policy atribuicao_acesso_trava on cadastro.acesso_paciente;
drop policy atribuicao_usuario on public.usuario;
drop policy atribuicao_concessao on identidade.concessao_equipe;
drop policy atribuicao_nome on identidade.acesso_gerenciado;
drop policy atribuicao_auditoria on auditoria.evento;
drop policy atribuicao_leitura on cadastro.tarefa_atribuicao;
drop policy atribuicao_gravacao on cadastro.tarefa_atribuicao;
drop table cadastro.tarefa_atribuicao;
drop function cadastro.tarefa_atribuicao_imutavel();
revoke all on cadastro.tarefa_cuidado, cadastro.paciente, cadastro.acesso_paciente, public.usuario,
  identidade.concessao_equipe, identidade.acesso_gerenciado, auditoria.evento from ffcmapp_tarefa_atribuicao_owner;
revoke execute on function auth_privado.uid(), cadastro.gere_caso(uuid, uuid) from ffcmapp_tarefa_atribuicao_owner;
drop function cadastro.alcanca_tarefas_caso(uuid, uuid);
revoke usage on schema auth_privado, operacao, cadastro, auditoria, identidade, public, api from ffcmapp_tarefa_atribuicao_owner;
-- Membership temporária só quando o migrador ainda não a tem (mesma guarda da migration).
do $$
begin
  if not pg_has_role(current_user, 'ffcmapp_central_atencao_owner', 'SET') then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_central_atencao_owner'::regrole
      and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_central_atencao_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
    perform set_config('ffcmapp.tarefa_atribuicao_membro_temporario', 'true', true);
  end if;
end $$;
set local role ffcmapp_central_atencao_owner;
revoke execute on function operacao.central_admitir(uuid,uuid,jsonb,text,text[]) from ffcmapp_tarefa_atribuicao_owner;
select set_config('role', current_setting('ffcmapp.tarefa_atribuicao_migrador'), true);
do $$
begin
  if current_setting('ffcmapp.tarefa_atribuicao_membro_temporario', true) = 'true' then
    execute format('revoke ffcmapp_central_atencao_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
drop role ffcmapp_tarefa_atribuicao_owner;
rollback;
