begin;
set local lock_timeout = '5s';

-- O UUID do caso é reservado à tarefa de repasse. A leitura do #300 e o
-- progresso do guia usam essa igualdade como evidência da admissão.
lock table cadastro.tarefa_cuidado in share row exclusive mode;
do $guia$
declare
 seguranca_anterior text := current_setting('row_security');
begin
 -- A verificação não pode omitir linhas por RLS. Havendo registro antigo
 -- com a combinação, a migration para sem reclassificar ou alterar dados.
 perform set_config('row_security','off',true);
 if exists (select 1 from cadastro.tarefa_cuidado where id = paciente_id) then
  raise exception 'IDENTIFICADOR_DE_REPASSE_JA_USADO';
 end if;
 perform set_config('row_security',seguranca_anterior,true);
end $guia$;
create policy cadastro_guiado_identificador_reservado on cadastro.tarefa_cuidado
  as restrictive for insert to public
  with check (id <> paciente_id or current_user = 'ffcmapp_api_cadastro_owner');

-- O papel do cadastro só é exercido pela RPC atestada. As permissões de gravação
-- do domínio de tarefas continuam as mesmas, inclusive a recusa à Administradora.
grant select (usuario_id, funcao, estado), update (estado)
  on identidade.acesso_gerenciado to ffcmapp_api_cadastro_owner;
create policy cadastro_guiado_cm_leitura on identidade.acesso_gerenciado
  for select to ffcmapp_api_cadastro_owner using (funcao = 'case_manager' and estado = 'ativo');
create policy cadastro_guiado_cm_trava on identidade.acesso_gerenciado
  for update to ffcmapp_api_cadastro_owner
  using (funcao = 'case_manager' and estado = 'ativo') with check (false);

grant insert (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
  on cadastro.acesso_paciente to ffcmapp_api_cadastro_owner;
create policy cadastro_guiado_concessao on cadastro.acesso_paciente
  for insert to ffcmapp_api_cadastro_owner with check (
    concedido_por_usuario_id = (select auth_privado.uid()) and revogada_em is null
    and exists (select 1 from cadastro.paciente p
      where p.id = paciente_id and p.criado_por_usuario_id = (select auth_privado.uid()))
    and exists (select 1 from identidade.acesso_gerenciado g
      where g.usuario_id = acesso_paciente.usuario_id and g.funcao = 'case_manager' and g.estado = 'ativo')
  );

grant insert (id, paciente_id) on cadastro.tarefa_cuidado to ffcmapp_api_cadastro_owner;
create policy cadastro_guiado_tarefa on cadastro.tarefa_cuidado
  for insert to ffcmapp_api_cadastro_owner with check (id = paciente_id
    and exists (select 1 from cadastro.paciente p
      where p.id = paciente_id and p.criado_por_usuario_id = (select auth_privado.uid())));

grant insert (id, tarefa_id, versao, conteudo_cifrado, criado_por_usuario_id)
  on cadastro.tarefa_cuidado_versao to ffcmapp_api_cadastro_owner;
create policy cadastro_guiado_tarefa_versao on cadastro.tarefa_cuidado_versao
  for insert to ffcmapp_api_cadastro_owner with check (
    versao = 1 and criado_por_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.paciente p
      where p.id = tarefa_id and p.criado_por_usuario_id = (select auth_privado.uid())));

grant insert (id, tarefa_id, paciente_id, versao, responsavel_usuario_id, ator_usuario_id, auditoria_id)
  on cadastro.tarefa_atribuicao to ffcmapp_api_cadastro_owner;
create policy cadastro_guiado_atribuicao on cadastro.tarefa_atribuicao
  for insert to ffcmapp_api_cadastro_owner with check (
    versao = 1 and tarefa_id = paciente_id and ator_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.paciente p
      where p.id = paciente_id and p.criado_por_usuario_id = (select auth_privado.uid()))
    and exists (select 1 from identidade.acesso_gerenciado g
      where g.usuario_id = responsavel_usuario_id and g.funcao = 'case_manager' and g.estado = 'ativo'));

-- O repasse composto só grava com os controles de concessão e tarefa ligados.
-- UPDATE libera a trava FOR SHARE, e a política impede alterar configurações.
grant select (chave, tipo, valor), update (valor)
  on identidade.configuracao_sistema to ffcmapp_api_cadastro_owner;
create policy cadastro_guiado_configuracao on identidade.configuracao_sistema
  for select to ffcmapp_api_cadastro_owner using (chave in (
    'ffcm.acesso_paciente.ativo', 'ffcm.acesso_paciente.barreira_ativa',
    'ffcm.tarefas.ativas', 'ffcm.tarefas.escrita_ativa', 'ffcm.tarefas.barreira_ativa'));
create policy cadastro_guiado_configuracao_trava on identidade.configuracao_sistema
  for update to ffcmapp_api_cadastro_owner using (chave in (
    'ffcm.acesso_paciente.ativo', 'ffcm.acesso_paciente.barreira_ativa',
    'ffcm.tarefas.ativas', 'ffcm.tarefas.escrita_ativa', 'ffcm.tarefas.barreira_ativa'))
  with check (false);

grant insert (paciente_id) on auditoria.evento to ffcmapp_api_cadastro_owner;

-- Mesmo preparo temporário do #300 para substituir o corpo sob o dono atual.
-- Os privilégios do migrador e dos papéis operacionais são restaurados na mesma transação.
create function pg_temp.aplicar_codigo_repasse(alvo regprocedure, anterior text, novo text)
returns void language plpgsql as $$
declare
 migrador text := current_user;
 dono text;
 esquema text;
 tinha_set boolean;
 tinha_create boolean;
 definicao text := pg_get_functiondef(alvo);
begin
 select r.rolname, n.nspname into strict dono, esquema
 from pg_proc p join pg_roles r on r.oid=p.proowner join pg_namespace n on n.oid=p.pronamespace
 where p.oid=alvo;
 if dono = migrador then
  execute replace(definicao,anterior,novo);
  return;
 end if;

 tinha_set := pg_has_role(migrador,dono,'SET');
 tinha_create := has_schema_privilege(dono,esquema,'CREATE');
 if not tinha_set then
  if exists (select 1 from pg_auth_members m
   where m.roleid=dono::regrole and m.member=migrador::regrole and m.grantor=migrador::regrole) then
   raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET: %', dono;
  end if;
  execute format('grant %I to %I with inherit false, set true granted by %I',dono,migrador,migrador);
 end if;
 if not tinha_create then execute format('grant create on schema %I to %I',esquema,dono); end if;
 perform set_config('role',dono,true);
 execute replace(definicao,anterior,novo);
 perform set_config('role',migrador,true);
 if not tinha_create then execute format('revoke create on schema %I from %I',esquema,dono); end if;
 if not tinha_set then execute format('revoke %I from %I granted by %I',dono,migrador,migrador); end if;
end $$;

-- Conservar o autenticador, as ACLs e a reconciliação já instalados nesta função.
do $migracao$
declare
 alvo regprocedure := 'operacao.criar_paciente_privado(jsonb)'::regprocedure;
 src text;
 novo text;
 pos integer;
begin
 select prosrc into strict src from pg_proc where oid=alvo;
 novo := src;
 for pos in 1..3 loop
  declare antes text; depois text; begin
   case pos
   when 1 then
    antes := $a$'responsavel_id','aad','atestado']$a$;
    depois := $d$'responsavel_id','aad','atestado','cadastro_guiado']$d$;
   when 2 then
    antes := $a$  -- Responsável elegível (ativo, Administrador ou Profissional), travado até o fim da gravação.$a$;
    depois := $d$  if e ? 'cadastro_guiado' then
   if jsonb_typeof(e->'cadastro_guiado') is distinct from 'object'
    or (e->'cadastro_guiado') - array['acesso_id','registro_tarefa_id','motivo_cifrado','tarefa_cifrada'] <> '{}'::jsonb
    or coalesce(e->'cadastro_guiado'->>'acesso_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or coalesce(e->'cadastro_guiado'->>'registro_tarefa_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or operacao.envelope_cifrado_valido(e->'cadastro_guiado'->'motivo_cifrado') is not true
    or operacao.envelope_cifrado_valido(e->'cadastro_guiado'->'tarefa_cifrada') is not true then
     raise exception using errcode='22023',message='ENTRADA_INVALIDA';
   end if;
   if 5 <> (
    select count(*) from (
     select c.tipo,c.valor from identidade.configuracao_sistema c
      where c.chave in ('ffcm.acesso_paciente.ativo','ffcm.acesso_paciente.barreira_ativa',
        'ffcm.tarefas.ativas','ffcm.tarefas.escrita_ativa','ffcm.tarefas.barreira_ativa')
      order by c.chave for share
    ) controles where controles.tipo='booleano' and controles.valor='true'::jsonb
   ) then
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
     values(gen_random_uuid(),ator,'api.criar_paciente','paciente',paciente,'negado',req);
    return jsonb_build_object('ok',false,'erro',jsonb_build_object('codigo','repasse_cadastro_indisponivel'),'request_id',req);
   end if;
   perform 1 from identidade.acesso_gerenciado g
    where g.usuario_id=v_responsavel and g.funcao='case_manager' and g.estado='ativo' for share;
   if found then
    perform 1 from public.usuario u
     where u.id=v_responsavel and u.ativo and u.perfil='profissional' for share;
   end if;
   if not found then
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
     values(gen_random_uuid(),ator,'api.criar_paciente','paciente',paciente,'negado',req);
    return jsonb_build_object('ok',false,'erro',jsonb_build_object('codigo','responsavel_invalido'),'request_id',req);
   end if;
  end if;
  -- Responsável elegível (ativo, Administrador ou Profissional), travado até o fim da gravação.$d$;
   else
    antes := $a$  if not found then raise exception using errcode='P0002',message='ACOMPANHAMENTO_NAO_INSERIDO'; end if;$a$;
    depois := $d$  if not found then raise exception using errcode='P0002',message='ACOMPANHAMENTO_NAO_INSERIDO'; end if;
  if e ? 'cadastro_guiado' then
   declare
    guia jsonb := e->'cadastro_guiado';
    acesso uuid := (guia->>'acesso_id')::uuid;
    auditoria_tarefa uuid := gen_random_uuid();
   begin
    insert into cadastro.acesso_paciente (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
     values (acesso,paciente,v_responsavel,ator,guia->'motivo_cifrado');
    insert into cadastro.tarefa_cuidado(id,paciente_id) values (paciente,paciente);
    insert into cadastro.tarefa_cuidado_versao (id,tarefa_id,versao,conteudo_cifrado,criado_por_usuario_id)
     values ((guia->>'registro_tarefa_id')::uuid,paciente,1,guia->'tarefa_cifrada',ator);
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
     values (gen_random_uuid(),ator,'cadastro_guiado.conceder_acesso','acesso_paciente',acesso,paciente,'permitido',req),
            (auditoria_tarefa,ator,'cadastro_guiado.atribuir_tarefa','tarefa_cuidado',paciente,paciente,'permitido',req);
    insert into cadastro.tarefa_atribuicao(id,tarefa_id,paciente_id,versao,responsavel_usuario_id,ator_usuario_id,auditoria_id)
     values (gen_random_uuid(),paciente,paciente,1,v_responsavel,ator,auditoria_tarefa);
   end;
  end if;$d$;
   end case;
   if length(novo) - length(replace(novo, antes, '')) <> length(antes) then
    raise exception 'ANCORA_CADASTRO_GUIADO_NAO_UNICA: %', pos;
   end if;
   novo := replace(novo, antes, depois);
  end;
 end loop;
 perform pg_temp.aplicar_codigo_repasse(alvo,src,novo);
end $migracao$;

-- A coleção do #300 continua limitada a 500. Priorizar o repasse antes do
-- limite impede que atribuições antigas desloquem a tarefa de um caso novo.
do $migracao$
declare
 alvo regprocedure := 'api.tarefa_atribuicao(uuid,uuid,text,jsonb)'::regprocedure;
 src text;
 novo text;
 antes text := $a$      order by v.paciente_id, v.tarefa_id
      limit 500$a$;
 depois text := $d$      order by (v.tarefa_id = v.paciente_id) desc,
        case when v.tarefa_id = v.paciente_id then v.atribuida_em end desc nulls last,
        v.paciente_id, v.tarefa_id
      limit 500$d$;
 coluna text := 'x.tarefa_id, x.paciente_id, x.responsavel_usuario_id';
begin
 select prosrc into strict src from pg_proc where oid=alvo;
 if length(src) - length(replace(src, antes, '')) <> length(antes)
   or length(src) - length(replace(src, coluna, '')) <> length(coluna) then
  raise exception 'ANCORA_LISTAGEM_REPASSE_NAO_UNICA';
 end if;
 novo := replace(replace(src, antes, depois), coluna, coluna || ', x.atribuida_em');
 perform pg_temp.aplicar_codigo_repasse(alvo,src,novo);
end $migracao$;

drop function pg_temp.aplicar_codigo_repasse(regprocedure,text,text);
commit;
