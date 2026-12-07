-- FR-032/FR-033 · decisão do dono de 06/12/2026 (D3, revisão): exportar o caso passa a ser
-- só do CASE MANAGER RESPONSÁVEL VIGENTE (titular ou substituto vigente, pela fonte única
-- `cadastro.case_manager_atual`) e da Administradora. Antes (decisão de 12/11/2026) qualquer
-- profissional com vínculo vigente exportava.
--
-- O recorte vale para as três ações da rota (registrar, confirmar entrega e listar): quem não
-- pode exportar também não consulta o histórico de exportações do caso.
--
-- Muda só o bloco ESCOPO_PERFIL de `api.exportacao_operacao_privada`, por âncora única sobre o
-- corpo vigente (o método da J4b): o vínculo vigente continua travado na mesma transação
-- (responsabilidade não concede acesso, FR-037) e, depois dele, o ator tem de ser case manager
-- atual do caso. A recusa segue pelo caminho já auditado (`auditoria.evento`, `negado`). Owner,
-- ACL e configuração da função ficam como estão. Rollback em
-- supabase/drafts/20261214700000_exportacao_cm_responsavel_rollback.sql.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.exportacao_cm_migrador', current_user, true);

-- `case_manager_atual` é security definer: o owner da exportação só precisa executá-la.
grant execute on function cadastro.case_manager_atual(uuid) to ffcmapp_exportacao_owner;

create function pg_temp.remendar(p_assinatura text, p_antes text, p_depois text) returns void
language plpgsql as $$
declare
  alvo oid := to_regprocedure(p_assinatura);
  migrador text := current_setting('ffcmapp.exportacao_cm_migrador');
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

select pg_temp.remendar('api.exportacao_operacao_privada(jsonb)',
$antes$
 if autorizado and perfil='profissional' then
  perform 1 from cadastro.acesso_paciente x where x.usuario_id=ator and x.paciente_id=paciente and x.revogada_em is null for share;
  autorizado:=found;
 elsif$antes$,
$depois$
 -- Decisão do dono de 06/12/2026: além do vínculo vigente, a profissional tem de ser o case
 -- manager responsável vigente do caso (titular ou substituto vigente).
 if autorizado and perfil='profissional' then
  perform 1 from cadastro.acesso_paciente x where x.usuario_id=ator and x.paciente_id=paciente and x.revogada_em is null for share;
  autorizado:=found and exists(select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id=ator);
 elsif$depois$);

drop function pg_temp.remendar(text, text, text);
commit;
