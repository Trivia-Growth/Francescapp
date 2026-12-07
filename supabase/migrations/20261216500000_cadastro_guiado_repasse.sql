begin;
set local lock_timeout = '5s';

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
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
     values (gen_random_uuid(),ator,'cadastro_guiado.conceder_acesso','acesso_paciente',acesso,'permitido',req),
            (auditoria_tarefa,ator,'cadastro_guiado.atribuir_tarefa','tarefa_cuidado',paciente,'permitido',req);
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
 execute replace(pg_get_functiondef(alvo),src,novo);
end $migracao$;

commit;
