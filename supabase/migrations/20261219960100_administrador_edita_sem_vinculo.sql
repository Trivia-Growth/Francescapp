-- A Administradora edita qualquer caso, sem vínculo · decisão do dono de 14/12/2026.
--
-- "O administrador pode ver e editar todos os casos e todas as funções do sistema." Decisões da
-- coordenação sobre o desenho (reports/francescapp-admin-edita-tudo/desenho.md):
--   D1 SIM: a Administradora cria e edita tarefas, inclusive na conversão de registro do Diário e
--      no contato de coordenação. Revoga a decisão 6 de `tarefas-por-conta` (06/12/2026). Quem pode
--      ser RESPONSÁVEL por uma tarefa não muda (a Administradora só com vínculo).
--   D2 SIM: os atos do CM responsável valem para a Administradora em qualquer caso: relatório
--      mensal à família, registro da revisão do plano, progresso dos objetivos, modelo de plano
--      aplicado ao caso e pré-anamnese.
--   D3 MANTER: aprovar o plano de crise segue por habilitação + CM atual (DF-021). Não tocado.
--   D4 MANTER: turno, escala, catálogo e ficha de plantão seguem em leitura (D5). Não tocados.
--
-- Pontos únicos de decisão (nenhuma regra nova espalhada pelos corpos):
--   - `cadastro.alcance_edicao_caso(usuario, paciente)` (novo): 'vinculo' quando o usuário ativo
--     tem vínculo vigente (travado FOR SHARE, como antes), 'administrativo' quando é
--     Administradora ativa sem vínculo (a linha do usuário fica travada FOR SHARE), NULL fora
--     disso. Substitui a conferência "vínculo do próprio ator" nos atos de edição.
--   - `cadastro.gere_caso(usuario, paciente)` (existente, 20261208400000): Administradora ativa ou
--     CM responsável vigente com vínculo. Substitui "CM atual + vínculo" nos atos do CM e entra nas
--     policies permissivas novas.
--
-- O que NÃO muda: nenhum vínculo implícito (nada é inserido em `cadastro.acesso_paciente`); a
-- barreira de concessão de acesso (`ffcm.acesso_paciente.barreira_ativa`) fica intocada; os gates do
-- profissional ficam com o mesmo efeito; família, financeiro, turno e plano de crise não mudam. A
-- auditoria de cada ato continua no evento já existente, agora marcado como acesso administrativo
-- pelo gatilho de 20261219960000.
--
-- Método: remendo por âncora única sobre o corpo vigente (o mesmo de 20261215200000). Confere a
-- âncora, preserva owner, ACL, proconfig e SECURITY DEFINER e falha se o corpo divergir.
-- Reversão em supabase/drafts/20261219960100_administrador_edita_sem_vinculo_rollback.sql.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.admin_edita_migrador', current_user, true);

-- 1. Ponto único de alcance de edição ------------------------------------------------------
create function cadastro.alcance_edicao_caso(p_usuario uuid, p_paciente uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  perfil text;
begin
  if p_usuario is null or p_paciente is null then return null; end if;
  select u.perfil into perfil from public.usuario u where u.id = p_usuario and u.ativo for share;
  if not found then return null; end if;
  -- Vínculo vigente travado até o fim da transação, como as conferências que substitui.
  perform 1 from cadastro.acesso_paciente a
    where a.usuario_id = p_usuario and a.paciente_id = p_paciente and a.revogada_em is null for share;
  if found then return 'vinculo'; end if;
  if perfil = 'administrador' then return 'administrativo'; end if;
  return null;
end $$;
comment on function cadastro.alcance_edicao_caso(uuid, uuid) is
  'Ponto único (14/12/2026): vinculo | administrativo | NULL. Administradora ativa alcança qualquer '
  'caso sem vínculo; demais perfis só com vínculo vigente. Não cria vínculo.';
revoke all on function cadastro.alcance_edicao_caso(uuid, uuid) from public, anon, authenticated, service_role;

-- 2. Remendo por âncora única ----------------------------------------------------------------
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

-- Os donos que executam os corpos remendados (ou avaliam as policies novas) passam a executar
-- os dois pontos únicos. Ambos são SECURITY DEFINER e só devolvem booleano/rótulo.
do $$
declare
  papel text;
begin
  for papel in
    select distinct r.rolname from pg_proc p join pg_roles r on r.oid = p.proowner
    where p.oid in (
      'api.anamnese_operacao_privada(jsonb)'::regprocedure,
      'api.historico_anamnese_operacao_privada(jsonb)'::regprocedure,
      'api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure,
      'api.tarefa_barreira_composicao(jsonb)'::regprocedure,
      'api.registrar_contato_coordenacao(jsonb,jsonb)'::regprocedure,
      'api.revisao_plano(uuid,uuid,text,jsonb)'::regprocedure,
      'api.progresso_objetivos(uuid,uuid,text,jsonb)'::regprocedure,
      'api.relatorio_mensal_familia(uuid,uuid,text,jsonb)'::regprocedure,
      'cadastro.relatorio_mensal_familia_guarda()'::regprocedure,
      'api.modelos_plano(uuid,uuid,text,jsonb)'::regprocedure,
      'api.pre_anamnese_cm(jsonb)'::regprocedure)
    union
    select x from unnest(array['ffcmapp_conversao_diario_tarefa_owner', 'ffcmapp_tarefa_owner',
      'ffcmapp_contato_coordenacao_owner', 'ffcmapp_revisao_plano_owner', 'ffcmapp_progresso_objetivo_owner',
      'ffcmapp_relatorio_mensal_owner', 'ffcmapp_modelos_plano_owner', 'ffcmapp_pre_anamnese_owner']) x
  loop
    -- O migrador já é dono dos dois pontos únicos; nenhum dono de módulo pode ter bypass.
    if papel = current_user then continue; end if;
    if (select r.rolsuper or r.rolbypassrls or r.rolcanlogin from pg_roles r where r.rolname = papel) then
      raise exception 'DONO_INESPERADO: %', papel;
    end if;
    execute format('grant execute on function cadastro.alcance_edicao_caso(uuid,uuid), cadastro.gere_caso(uuid,uuid) to %I', papel);
  end loop;
end $$;

-- 3. (a1) Anamnese: gravar sem vínculo; a leitura (rota e tela da ficha) deixa de devolver
-- `pode_editar = false` ------------------------------------------------------------------------
select pg_temp.remendar('api.anamnese_operacao_privada(jsonb)',
$antes$  vinculado := found;
  autorizado := vinculado or (perfil = 'administrador' and acao = 'api.ler_anamnese');$antes$,
$depois$  -- 14/12/2026 (dono): a Administradora ativa lê e edita sem vínculo (ponto único).
  vinculado := cadastro.alcance_edicao_caso(ator, paciente) is not null;
  autorizado := vinculado;$depois$);

-- A tela agregada da ficha repete o contrato da rota: sem a marca `pode_editar = false`.
select pg_temp.remendar('operacao.tela_ficha_bloco(text,uuid,text,uuid,boolean,uuid)',
$antes$  return jsonb_build_object('estado', 'ok', 'dados', dados)
    || case when p_bloco = 'anamnese' and not p_vinculado then '{"pode_editar":false}'::jsonb else '{}'::jsonb end;$antes$,
$depois$  -- 14/12/2026 (dono): a Administradora edita a anamnese sem vínculo; a marca saiu, como na rota.
  return jsonb_build_object('estado', 'ok', 'dados', dados);$depois$);

-- (a2) Histórico da Anamnese.
select pg_temp.remendar('api.historico_anamnese_operacao_privada(jsonb)',
$antes$  perform 1 from cadastro.acesso_paciente x where x.usuario_id=ator and x.paciente_id=paciente and x.revogada_em is null for share;
  autorizado:=found;$antes$,
$depois$  -- 14/12/2026 (dono): a Administradora ativa consulta sem vínculo (ponto único).
  autorizado:=cadastro.alcance_edicao_caso(ator, paciente) is not null;$depois$);

-- 4. (a3) Tarefas: a Administradora grava conteúdo (D1) ---------------------------------------
select pg_temp.remendar('api.tarefa_cuidado_operacao_privada(jsonb)',
$antes$   perform 1 where false;$antes$,
$depois$   -- 14/12/2026 (D1): a Administradora ativa também cria e edita (ponto único).
   perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;$depois$);

-- As travas restritivas do #300 continuam (mesmos nomes, ainda RESTRICTIVE); só a expressão passa
-- a admitir também a Administradora ativa. Família e Financeiro seguem barrados no RLS.
alter policy tarefa_insert_so_profissional on cadastro.tarefa_cuidado
  with check (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('profissional', 'administrador')));
alter policy tarefa_versao_insert_so_profissional on cadastro.tarefa_cuidado_versao
  with check (exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('profissional', 'administrador')));
comment on policy tarefa_insert_so_profissional on cadastro.tarefa_cuidado is
  'Restritiva: só profissional ou Administradora ativa grava tarefa (D1, 14/12/2026).';
comment on policy tarefa_versao_insert_so_profissional on cadastro.tarefa_cuidado_versao is
  'Restritiva: só profissional ou Administradora ativa grava versão de tarefa (D1, 14/12/2026).';

-- A reserva da barreira de tarefa precede a gravação.
select pg_temp.remendar('operacao.tarefa_barreira_composicao_privada(jsonb)',
$antes$  if contexto_gerenciado->>'perfil' in ('profissional') then$antes$,
$depois$  if contexto_gerenciado->>'perfil' in ('profissional','administrador') then$depois$);
select pg_temp.remendar('operacao.tarefa_barreira_composicao_privada(jsonb)',
$antes$  perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente and ap.usuario_id=ator and ap.revogada_em is null for share;$antes$,
$depois$  perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;$depois$);
select pg_temp.remendar('operacao.tarefa_barreira_composicao_privada(jsonb)',
$antes$   perform 1 from cadastro.acesso_paciente ap where ap.paciente_id=paciente_alvo and ap.usuario_id=ator and ap.revogada_em is null for share;$antes$,
$depois$   perform 1 where cadastro.alcance_edicao_caso(ator, paciente_alvo) is not null;$depois$);

-- (a4) Conversão de registro do Diário em tarefa: o caso visível ao dono da conversão.
create policy conversao_paciente_gestao on cadastro.paciente for select
  to ffcmapp_conversao_diario_tarefa_owner using (cadastro.gere_caso((select auth_privado.uid()), id));
create policy conversao_paciente_lock_gestao on cadastro.paciente for update
  to ffcmapp_conversao_diario_tarefa_owner using (cadastro.gere_caso((select auth_privado.uid()), id)) with check (false);

-- 5. (a5) Contato de coordenação ------------------------------------------------------------
select pg_temp.remendar('api.registrar_contato_coordenacao(jsonb,jsonb)',
$antes$  perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente for share;
  if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;$antes$,
$depois$  -- 14/12/2026 (dono): vínculo do próprio ator ou Administradora ativa (ponto único).
  perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;
  if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;$depois$);
create policy contato_paciente_gestao on cadastro.paciente for select
  to ffcmapp_contato_coordenacao_owner using (cadastro.gere_caso((select auth_privado.uid()), id));

-- 6. (a6) Revisão do plano: registrar ---------------------------------------------------------
select pg_temp.remendar('api.revisao_plano(uuid,uuid,text,jsonb)',
$antes$    if recusa is null and (perfil <> 'administrador' or p_operacao = 'registrar') then$antes$,
$depois$    if recusa is null and perfil <> 'administrador' then$depois$);
select pg_temp.remendar('api.revisao_plano(uuid,uuid,text,jsonb)',
$antes$      cm := exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
        and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente);$antes$,
$depois$      -- 14/12/2026 (D2): quem gere o caso (CM responsável com vínculo ou Administradora).
      cm := cadastro.gere_caso(ator, paciente);$depois$);
create policy j9_revisao_gravacao_gestao on cadastro.revisao_plano for insert to ffcmapp_revisao_plano_owner
  with check (ator_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.paciente p where p.id = paciente_id)
    and cadastro.gere_caso(ator_usuario_id, paciente_id));

-- 7. (a7) Progresso dos objetivos: registrar --------------------------------------------------
select pg_temp.remendar('api.progresso_objetivos(uuid,uuid,text,jsonb)',
$antes$  elsif perfil <> 'administrador' or gravar then$antes$,
$depois$  elsif perfil <> 'administrador' then$depois$);
select pg_temp.remendar('api.progresso_objetivos(uuid,uuid,text,jsonb)',
$antes$  if recusa is null and gravar
    and not exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator) then$antes$,
$depois$  -- 14/12/2026 (D2): quem gere o caso (CM responsável com vínculo ou Administradora).
  if recusa is null and gravar and not cadastro.gere_caso(ator, paciente) then$depois$);
create policy b4_nivel_gravacao_gestao on cadastro.nivel_objetivo for insert to ffcmapp_progresso_objetivo_owner
  with check (ator_usuario_id = (select auth_privado.uid())
    and cadastro.gere_caso(ator_usuario_id, paciente_id)
    and exists (select 1 from cadastro.objetivo_cuidado o
      where o.id = objetivo_id and o.paciente_id = nivel_objetivo.paciente_id)
    and exists (select 1 from cadastro.revisao_plano r where r.paciente_id = nivel_objetivo.paciente_id
      and r.versao = revisao_versao and r.ator_usuario_id = nivel_objetivo.ator_usuario_id));

-- 8. (a8) Relatório mensal à família ----------------------------------------------------------
select pg_temp.remendar('api.relatorio_mensal_familia(uuid,uuid,text,jsonb)',
$antes$    if not found and not (perfil = 'administrador' and p_operacao = 'listar') then recusa := 'sem_permissao'; end if;$antes$,
$depois$    if not found and perfil is distinct from 'administrador' then recusa := 'sem_permissao'; end if;$depois$);
select pg_temp.remendar('api.relatorio_mensal_familia(uuid,uuid,text,jsonb)',
$antes$    cm := exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)
      and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente);
    if not cm and not (perfil = 'administrador' and p_operacao = 'listar') then$antes$,
$depois$    -- 14/12/2026 (D2): quem gere o caso (CM responsável com vínculo ou Administradora).
    cm := cadastro.gere_caso(ator, paciente);
    if not cm then$depois$);
select pg_temp.remendar('cadastro.relatorio_mensal_familia_guarda()',
$antes$  if not exists (select 1 from cadastro.case_manager_atual(caso) c where c.usuario_id = new.autor_usuario_id) then$antes$,
$depois$  if not cadastro.gere_caso(new.autor_usuario_id, caso) then$depois$);
select pg_temp.remendar('cadastro.relatorio_mensal_familia_guarda()',
$antes$    or not exists (select 1 from cadastro.case_manager_atual(caso) c where c.usuario_id = anterior.autor_usuario_id)) then$antes$,
$depois$    or not cadastro.gere_caso(anterior.autor_usuario_id, caso)) then$depois$);
create policy j11_relatorio_gravacao_gestao on cadastro.relatorio_mensal_familia for insert
  to ffcmapp_relatorio_mensal_owner
  with check (exists (select 1 from cadastro.paciente p where p.id = paciente_id)
    and cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy j11_versao_gravacao_gestao on cadastro.relatorio_mensal_familia_versao for insert
  to ffcmapp_relatorio_mensal_owner
  with check (autor_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.relatorio_mensal_familia r
      where r.id = relatorio_id and cadastro.gere_caso(autor_usuario_id, r.paciente_id)));

-- 9. (a9) Modelo de plano aplicado ao caso ------------------------------------------------------
select pg_temp.remendar('api.modelos_plano(uuid,uuid,text,jsonb)',
$antes$      or not exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente)
      or not exists (select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator)$antes$,
$depois$      or not cadastro.gere_caso(ator, paciente)$depois$);
create policy b6_acompanhamento_gestao on cadastro.acompanhamento_caso for select
  to ffcmapp_modelos_plano_owner using (cadastro.gere_caso((select auth_privado.uid()), paciente_id));

-- 10. (a10) Pré-anamnese ------------------------------------------------------------------------
select pg_temp.remendar('api.pre_anamnese_cm(jsonb)',
$antes$  if sessao#>>'{usuario,perfil}' is distinct from 'profissional' then
    codigo := 'sem_permissao';
  else
    -- Travas na ordem da Anamnese. O vínculo e a titularidade ficam estáveis até a projeção.
    perform 1 from cadastro.acesso_paciente a
      where a.usuario_id = ator and a.paciente_id = paciente and a.revogada_em is null for share;$antes$,
$depois$  if coalesce(sessao#>>'{usuario,perfil}', '') not in ('profissional', 'administrador') then
    codigo := 'sem_permissao';
  else
    -- Travas na ordem da Anamnese. O vínculo (ou a Administradora ativa, 14/12/2026) e a
    -- titularidade ficam estáveis até a projeção. Ponto único de alcance.
    perform 1 where cadastro.alcance_edicao_caso(ator, paciente) is not null;$depois$);
select pg_temp.remendar('api.pre_anamnese_cm(jsonb)',
$antes$  if codigo is null and not exists ($antes$,
$depois$  if codigo is null and sessao#>>'{usuario,perfil}' is distinct from 'administrador' and not exists ($depois$);
create policy pre_anamnese_paciente_gestao on cadastro.paciente for select
  to ffcmapp_pre_anamnese_owner using (cadastro.gere_caso((select auth_privado.uid()), id));

drop function pg_temp.remendar(text, text, text);
commit;
