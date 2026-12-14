-- Rollback de 20261219960100_administrador_edita_sem_vinculo.sql. Rascunho: não é migration, não
-- roda sozinho e só deve ser aplicado com autorização explícita do solicitante (termina em
-- `rollback`; trocar por `commit` só com essa autorização). Devolve cada gate ao corpo anterior
-- (âncoras invertidas, na ordem inversa), devolve as policies restritivas de tarefa só ao
-- profissional, remove as policies permissivas novas e o ponto único `cadastro.alcance_edicao_caso`.
-- Dados gravados pela Administradora no período (anamnese, tarefas, relatórios, revisões, links)
-- ficam: são registros versionados e auditados, não se apagam.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.admin_edita_migrador', current_user, true);

create function pg_temp.remendar(p_assinatura text, p_antes text, p_depois text) returns void
language plpgsql as $$
declare
  alvo oid := to_regprocedure(p_assinatura);
  migrador text := current_setting('ffcmapp.admin_edita_migrador');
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

select pg_temp.remendar('operacao.tela_ficha_bloco(text,uuid,text,uuid,boolean,uuid)',
$antes$  -- 14/12/2026 (dono): a Administradora edita a anamnese sem vínculo; a marca saiu, como na rota.
  return jsonb_build_object('estado', 'ok', 'dados', dados);$antes$,
$depois$  return jsonb_build_object('estado', 'ok', 'dados', dados)
    || case when p_bloco = 'anamnese' and not p_vinculado then '{"pode_editar":false}'::jsonb else '{}'::jsonb end;$depois$);
select pg_temp.remendar('api.pre_anamnese_cm(jsonb)',
$antes$  if codigo is null and sessao#>>'{usuario,perfil}' is distinct from 'administrador' and not exists ($antes$,
$depois$  if codigo is null and not exists ($depois$);
select pg_temp.remendar('api.pre_anamnese_cm(jsonb)',
$antes$  if coalesce(sessao#>>'{usuario,perfil}', '') not in ('profissional', 'administrador') then
    codigo := 'sem_permissao';
  else
    -- Travas na ordem da Anamnese. O vínculo (ou a Administradora ativa, 14/12/2026) e a
    -- titularidade ficam estáveis até a projeção. Ponto único de alcance.
    perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;$antes$,
$depois$  if sessao#>>'{usuario,perfil}' is distinct from 'profissional' then
    codigo := 'sem_permissao';
  else
    -- Travas na ordem da Anamnese. O vínculo e a titularidade ficam estáveis até a projeção.
    perform 1 from cadastro.acesso_paciente a
      where a.usuario_id = ator and a.paciente_id = paciente and a.revogada_em is null for share;$depois$);
select pg_temp.remendar('api.modelos_plano(uuid,uuid,text,jsonb)',
$antes$      or not cadastro.gere_caso(ator, paciente)$antes$,
$depois$      or not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente)
      or not exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)$depois$);
select pg_temp.remendar('cadastro.relatorio_mensal_familia_guarda()',
$antes$    or not cadastro.gere_caso(anterior.autor_usuario_id, caso)) then$antes$,
$depois$    or not exists (select 1 from cadastro.case_manager_atual(caso) c where c.usuario_id = anterior.autor_usuario_id)) then$depois$);
select pg_temp.remendar('cadastro.relatorio_mensal_familia_guarda()',
$antes$  if not cadastro.gere_caso(new.autor_usuario_id, caso) then$antes$,
$depois$  if not exists (select 1 from cadastro.case_manager_atual(caso) c where c.usuario_id = new.autor_usuario_id) then$depois$);
select pg_temp.remendar('api.relatorio_mensal_familia(uuid,uuid,text,jsonb)',
$antes$    -- 14/12/2026 (D2): quem gere o caso (CM responsável com vínculo ou Administradora).
    cm := cadastro.gere_caso(ator, paciente);
    if not cm then$antes$,
$depois$    cm := exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
      and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente);
    if not cm and not (perfil = 'administrador' and p_operacao = 'listar') then$depois$);
select pg_temp.remendar('api.relatorio_mensal_familia(uuid,uuid,text,jsonb)',
$antes$    if not found and perfil is distinct from 'administrador' then recusa := 'sem_permissao'; end if;$antes$,
$depois$    if not found and not (perfil = 'administrador' and p_operacao = 'listar') then recusa := 'sem_permissao'; end if;$depois$);
select pg_temp.remendar('api.progresso_objetivos(uuid,uuid,text,jsonb)',
$antes$  -- 14/12/2026 (D2): quem gere o caso (CM responsável com vínculo ou Administradora).
  if recusa is null and gravar and not cadastro.gere_caso(ator, paciente) then$antes$,
$depois$  if recusa is null and gravar
    and not exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator) then$depois$);
select pg_temp.remendar('api.progresso_objetivos(uuid,uuid,text,jsonb)',
$antes$  elsif perfil <> 'administrador' then$antes$,
$depois$  elsif perfil <> 'administrador' or gravar then$depois$);
select pg_temp.remendar('api.revisao_plano(uuid,uuid,text,jsonb)',
$antes$      -- 14/12/2026 (D2): quem gere o caso (CM responsável com vínculo ou Administradora).
      cm := cadastro.gere_caso(ator, paciente);$antes$,
$depois$      cm := exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
        and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente);$depois$);
select pg_temp.remendar('api.revisao_plano(uuid,uuid,text,jsonb)',
$antes$    if recusa is null and perfil <> 'administrador' then$antes$,
$depois$    if recusa is null and (perfil <> 'administrador' or p_operacao = 'registrar') then$depois$);
select pg_temp.remendar('api.registrar_contato_coordenacao(jsonb,jsonb)',
$antes$  -- 14/12/2026 (dono): vínculo do próprio ator ou Administradora ativa (ponto único).
  perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;
  if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;$antes$,
$depois$  perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente for share;
  if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;$depois$);
select pg_temp.remendar('operacao.tarefa_barreira_composicao_privada(jsonb)',
$antes$   perform 1 where cadastro.alcance_edicao_caso(ator, paciente_alvo) is not null;$antes$,
$depois$   perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente_alvo and ap.usuario_id=ator and ap.revogada_em is null for share;$depois$);
select pg_temp.remendar('operacao.tarefa_barreira_composicao_privada(jsonb)',
$antes$  perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;$antes$,
$depois$  perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente and ap.usuario_id=ator and ap.revogada_em is null for share;$depois$);
select pg_temp.remendar('operacao.tarefa_barreira_composicao_privada(jsonb)',
$antes$  if contexto_gerenciado->>'perfil' in ('profissional','administrador') then$antes$,
$depois$  if contexto_gerenciado->>'perfil' in ('profissional') then$depois$);
select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
$antes$   -- 14/12/2026 (D1): a Administradora ativa também cria e edita (ponto único).
   perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;$antes$,
$depois$   perform 1 where false;$depois$);
select pg_temp.remendar('api.historico_anamnese_operacao_privada(jsonb)',
$antes$  -- 14/12/2026 (dono): a Administradora ativa consulta sem vínculo (ponto único).
  autorizado:=cadastro.alcance_edicao_caso(ator, paciente) is not null;$antes$,
$depois$  perform 1 from cadastro.acesso_paciente x where x.usuario_id=ator and x.paciente_id=paciente and x.revogada_em is null for share;
  autorizado:=found;$depois$);
select pg_temp.remendar('api.anamnese_operacao_privada(jsonb)',
$antes$  -- 14/12/2026 (dono): a Administradora ativa lê e edita sem vínculo (ponto único).
  vinculado := cadastro.alcance_edicao_caso(ator, paciente) is not null;
  autorizado := vinculado;$antes$,
$depois$  vinculado := found;
  autorizado := vinculado or (perfil = 'administrador' and acao = 'api.ler_anamnese');$depois$);

drop policy pre_anamnese_paciente_gestao on cadastro.paciente;
drop policy b6_acompanhamento_gestao on cadastro.acompanhamento_caso;
drop policy j11_versao_gravacao_gestao on cadastro.relatorio_mensal_familia_versao;
drop policy j11_relatorio_gravacao_gestao on cadastro.relatorio_mensal_familia;
drop policy b4_nivel_gravacao_gestao on cadastro.nivel_objetivo;
drop policy j9_revisao_gravacao_gestao on cadastro.revisao_plano;
drop policy contato_paciente_gestao on cadastro.paciente;
drop policy conversao_paciente_lock_gestao on cadastro.paciente;
drop policy conversao_paciente_gestao on cadastro.paciente;
alter policy tarefa_insert_so_profissional on cadastro.tarefa_cuidado
  with check (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'profissional'));
alter policy tarefa_versao_insert_so_profissional on cadastro.tarefa_cuidado_versao
  with check (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'profissional'));
comment on policy tarefa_insert_so_profissional on cadastro.tarefa_cuidado is null;
comment on policy tarefa_versao_insert_so_profissional on cadastro.tarefa_cuidado_versao is null;

-- Os grants de `cadastro.gere_caso` concedidos pela migration ficam: vários donos já o tinham
-- antes, e removê-los quebraria gates anteriores. O ponto único novo sai com a função.
drop function pg_temp.remendar(text, text, text);
drop function cadastro.alcance_edicao_caso(uuid, uuid);
rollback;
