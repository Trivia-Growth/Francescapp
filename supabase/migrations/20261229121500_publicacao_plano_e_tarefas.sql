-- Publicar é uma operação sobre uma versão aprovada. A edição comum sempre fica interna.
-- Os vínculos anteriores e a visibilidade já concedida não são reescritos.
begin;
set local lock_timeout = '5s';

alter table cadastro.objetivo_cuidado_versao
  add column publicado_da_aprovacao_id uuid references cadastro.objetivo_cuidado_aprovacao(id);
grant insert (publicado_da_aprovacao_id) on cadastro.objetivo_cuidado_versao to ffcmapp_plano_owner;
alter table cadastro.tarefa_cuidado_versao
  add column objetivo_id uuid references cadastro.objetivo_cuidado(id);
grant insert (objetivo_id) on cadastro.tarefa_cuidado_versao to ffcmapp_tarefa_owner;

-- Somente a operação atestada de tarefa precisa checar a correspondência.
-- Não retorna dados do plano e não há chamada de cliente a essa função.
create function operacao.objetivo_da_tarefa(p_paciente uuid, p_objetivo uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from cadastro.objetivo_cuidado o
    where o.id = p_objetivo and o.paciente_id = p_paciente)
$$;
revoke all on function operacao.objetivo_da_tarefa(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function operacao.objetivo_da_tarefa(uuid,uuid) to ffcmapp_tarefa_owner;

-- Altera só os pontos decididos, preservando as travas, assinaturas, ACL, reservas,
-- auditoria e idempotência das operações legadas. Divergência aborta o lote.
do $migrar$
declare
  migrador text := current_user;
  dono text; esquema text; alvo regprocedure;
  tinha_set boolean; tinha_create boolean;
  fonte text; antes text; depois text;
begin
  for alvo in values
    ('operacao.validar_primeiro_plano(uuid,uuid,uuid,integer)'::regprocedure),
    ('operacao.registrar_primeiro_plano(uuid,uuid,uuid,uuid)'::regprocedure),
    ('api.plano_cuidado_operacao_privada(jsonb)'::regprocedure),
    ('api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure)
  loop
    select p.proowner::regrole::text, n.nspname, pg_get_functiondef(p.oid)
      into strict dono, esquema, fonte
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=alvo;
    if dono not in ('ffcmapp_primeiro_plano_owner','ffcmapp_plano_owner','ffcmapp_tarefa_owner')
      then raise exception 'DONO_INESPERADO'; end if;
    for antes,depois in
      select x.a,x.b from (values
        -- Para os casos antigos já públicos, o próximo objetivo também exige aprovação.
        ('operacao.validar_primeiro_plano(uuid,uuid,uuid,integer)'::regprocedure,
          $a$  publicado timestamptz;$a$, $b$  habilitado boolean;$b$),
        ('operacao.validar_primeiro_plano(uuid,uuid,uuid,integer)'::regprocedure,
          $a$  select x.publicado_em into publicado from cadastro.primeiro_plano_familiar x
  join cadastro.objetivo_cuidado o on o.paciente_id = x.paciente_id and o.id = p_objetivo
  join cadastro.objetivo_cuidado_versao fonte on fonte.objetivo_id = o.id
    and fonte.id = p_registro and fonte.versao = p_versao
  where x.paciente_id = p_paciente;
  if not found or not exists$a$,
          $b$  select exists (select 1 from cadastro.primeiro_plano_familiar x where x.paciente_id = p_paciente)
    or exists (select 1 from cadastro.objetivo_cuidado anterior
      join cadastro.objetivo_cuidado_versao v on v.objetivo_id=anterior.id
      where anterior.paciente_id = p_paciente and v.visibilidade='publica') into habilitado;
  if not habilitado or not exists (select 1 from cadastro.objetivo_cuidado o
    join cadastro.objetivo_cuidado_versao fonte on fonte.objetivo_id=o.id
    where o.paciente_id=p_paciente and o.id=p_objetivo and fonte.id=p_registro and fonte.versao=p_versao)
    or not exists$b$),
        ('operacao.validar_primeiro_plano(uuid,uuid,uuid,integer)'::regprocedure,
          $a$if publicado is null and vigente.id = p_registro$a$, $b$if vigente.id = p_registro$b$),
        ('operacao.registrar_primeiro_plano(uuid,uuid,uuid,uuid)'::regprocedure,
          $a$if evento is null then raise exception using errcode = '23514', message = 'PRIMEIRO_PLANO_INELEGIVEL'; end if;$a$,
          $b$if evento is null then return; end if;$b$),
        ('api.plano_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$elsif visibilidade = 'publica' and exists (
      select 1 from cadastro.primeiro_plano_familiar x where x.paciente_id = paciente) then$a$,
          $b$elsif visibilidade = 'publica' then$b$),
        ('api.plano_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$conteudo_cifrado,criado_por_usuario_id,visibilidade)
     values(registro,objetivo,esperada+1,nullif(esperada,0),envelope,ator,visibilidade);$a$,
          $b$conteudo_cifrado,criado_por_usuario_id,visibilidade,publicado_da_aprovacao_id)
     values(registro,objetivo,esperada+1,nullif(esperada,0),envelope,ator,visibilidade,primeira_aprovacao);$b$),
        ('api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$'geracao_reserva','autorizacao_somente','registro_id_exportacao','versao_exportacao']$a$,
          $b$'geracao_reserva','autorizacao_somente','registro_id_exportacao','versao_exportacao','objetivo_id','historico_tarefa_id']$b$),
        ('api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$'versao_exportacao','tarefa_id']$a$,
          $b$'versao_exportacao','tarefa_id','historico_tarefa_id']$b$),
        ('api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$ -- Case export is staff-only;$a$,
          $b$ if e ? 'historico_tarefa_id' and (
    acao is distinct from 'api.ler_tarefas_cuidado'
    or perfil is null or perfil not in ('administrador','profissional')
    or e ?| array['autorizacao_somente','tarefa_id','registro_id_exportacao','versao_exportacao']
    or coalesce(e->>'historico_tarefa_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values(gen_random_uuid(),ator,acao,'paciente',paciente,'negado',req);
    if not found then raise exception using errcode='P0002',message='AUDITORIA_NAO_INSERIDA';end if;
    return jsonb_build_object('ok',false,'erro',jsonb_build_object('codigo','sem_permissao'),'request_id',req);
  end if;
 -- Case export is staff-only;$b$),
        ('api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$  else
  select coalesce(jsonb_agg(jsonb_build_object('registro_id',v.id,'tarefa_id',o.id$a$,
          $b$  elsif e ? 'historico_tarefa_id' then
    select coalesce(jsonb_agg(jsonb_build_object('registro_id',h.id,'tarefa_id',h.tarefa_id,
      'paciente_id',paciente,'versao',h.versao,'conteudo',h.conteudo_cifrado)
      order by h.versao desc),'[]'::jsonb) into resultado
    from (select v.id,v.tarefa_id,v.versao,v.conteudo_cifrado
      from cadastro.tarefa_cuidado t join cadastro.tarefa_cuidado_versao v on v.tarefa_id=t.id
      where t.paciente_id=paciente and t.id=(e->>'historico_tarefa_id')::uuid
      order by v.versao desc limit 20) h;
  else
  select coalesce(jsonb_agg(jsonb_build_object('registro_id',v.id,'tarefa_id',o.id$b$),
        ('api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$  if coalesce(atual,0)<>esperada or (esperada=0$a$,
          $b$  if (e ? 'objetivo_id' and case
        when coalesce(e->>'objetivo_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then true
        else not operacao.objetivo_da_tarefa(paciente,(e->>'objetivo_id')::uuid) end)
    or coalesce(atual,0)<>esperada or (esperada=0$b$),
        ('api.tarefa_cuidado_operacao_privada(jsonb)'::regprocedure,
          $a$conteudo_cifrado,criado_por_usuario_id)
   values(registro,tarefa,esperada+1,nullif(esperada,0),envelope,ator);$a$,
          $b$conteudo_cifrado,criado_por_usuario_id,objetivo_id)
   values(registro,tarefa,esperada+1,nullif(esperada,0),envelope,ator,(e->>'objetivo_id')::uuid);$b$)
      ) as x(funcao,a,b) where x.funcao=alvo
    loop
      if array_length(string_to_array(fonte,antes),1) is distinct from 2 then
        raise exception 'FONTE_DIVERGENTE % %',alvo,left(antes,55);
      end if;
      fonte:=replace(fonte,antes,depois);
    end loop;
    tinha_set:=pg_has_role(migrador,dono,'SET');
    tinha_create:=has_schema_privilege(dono,esquema,'CREATE');
    if not tinha_set then
      if exists (select 1 from pg_auth_members where roleid=dono::regrole
        and member=migrador::regrole and grantor=migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I',dono,migrador,migrador);
    end if;
    if not tinha_create then execute format('grant create on schema %I to %I',esquema,dono); end if;
    perform set_config('role',dono,true);
    execute fonte;
    perform set_config('role',migrador,true);
    if not tinha_create then execute format('revoke create on schema %I from %I',esquema,dono); end if;
    if not tinha_set then execute format('revoke %I from %I granted by %I',dono,migrador,migrador); end if;
  end loop;
end $migrar$;
commit;
