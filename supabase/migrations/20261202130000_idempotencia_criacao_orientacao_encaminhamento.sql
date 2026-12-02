-- FR-018/019. Reserva e criação compartilham a transação; a repetição devolve a versão original.
begin;
grant select, insert on operacao.requisicao to ffcmapp_orientacao_owner, ffcmapp_encaminhamento_owner;
create policy orientacao_idempotencia_select on operacao.requisicao for select to ffcmapp_orientacao_owner
 using (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_orientacao');
create policy orientacao_idempotencia_insert on operacao.requisicao for insert to ffcmapp_orientacao_owner
 with check (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_orientacao');
create policy encaminhamento_idempotencia_select on operacao.requisicao for select to ffcmapp_encaminhamento_owner
 using (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_encaminhamento');
create policy encaminhamento_idempotencia_insert on operacao.requisicao for insert to ffcmapp_encaminhamento_owner
 with check (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_encaminhamento');

-- Altera só os trechos de gravação e preserva a autorização e a leitura versionada já instaladas.
create function pg_temp.aplicar_idempotencia_criacao(alvo regprocedure, dominio text) returns void
language plpgsql as $migracao$
declare
 migrador text := current_user;
 dono text := 'ffcmapp_' || dominio || '_owner';
 tinha_set boolean := pg_has_role(migrador, dono, 'SET');
 tinha_create boolean := has_schema_privilege(dono, 'api', 'CREATE');
 definicao text := pg_get_functiondef(alvo);
 fonte text;
 fonte_nova text;
 ancora text;
 novo text;
begin
 select prosrc into strict fonte from pg_proc
  where oid = alvo and proowner = dono::regrole and prosecdef
    and proconfig @> array['search_path=""','row_security=on'];

 fonte_nova := fonte;
 for ancora, novo in
  select * from (values
   (E'begin\n if jsonb_typeof(p_transporte)', E' anterior operacao.requisicao; repeticao boolean:=false;\nbegin\n if jsonb_typeof(p_transporte)'),
   (E' <> \'{}\'::jsonb\n  or jsonb_typeof(a)',
    E' - array[\'chave_idempotencia\',\'digest_idempotencia\'] <> \'{}\'::jsonb\n  or jsonb_typeof(a)'),
   (E'  envelope:=e->\'conteudo\';', $validacao$
  -- Ausência do par aceita atestados do runtime anterior durante o rollout da migration.
  if e ?| array['chave_idempotencia','digest_idempotencia'] then
   if esperada <> 0
    or jsonb_typeof(e->'chave_idempotencia') is distinct from 'string'
    or coalesce(e->>'chave_idempotencia','') !~ '^[A-Za-z0-9_-]{16,200}$'
    or jsonb_typeof(e->'digest_idempotencia') is distinct from 'string'
    or coalesce(e->>'digest_idempotencia','') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception using errcode='22023',message='ENTRADA_INVALIDA';
   end if;
  end if;
  envelope:=e->'conteudo';$validacao$),
   (format(E' if acao=\'api.gravar_%1$s\' then\n  select v.versao into atual', dominio), format($reserva$
 if acao='api.gravar_%1$s' then
  if e ? 'chave_idempotencia' then
   insert into operacao.requisicao(id,ator_usuario_id,operacao,chave_idempotencia,digest_entrada,estado,resultado_id,resultado_versao)
    values(gen_random_uuid(),ator,acao,e->>'chave_idempotencia',e->>'digest_idempotencia','concluida',registro,1)
    on conflict (ator_usuario_id,operacao,chave_idempotencia) do nothing;
   if not found then
    select * into anterior from operacao.requisicao r
     where r.ator_usuario_id=ator and r.operacao=acao and r.chave_idempotencia=e->>'chave_idempotencia';
    if anterior.digest_entrada is distinct from e->>'digest_idempotencia'
     or anterior.estado is distinct from 'concluida' or anterior.resultado_versao is distinct from 1
     or not exists(select 1 from cadastro.%1$s_versao v join cadastro.%1$s o on o.id=v.%1$s_id
       where v.id=anterior.resultado_id and o.paciente_id=paciente and v.versao=1
        and v.criado_por_usuario_id=ator) then
     insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values(gen_random_uuid(),ator,acao,'paciente',paciente,'negado',req);
     return jsonb_build_object('ok',false,'erro',jsonb_build_object('codigo','conflito_idempotencia'),'request_id',req);
    end if;
    registro:=anterior.resultado_id;
    repeticao:=true;
   end if;
  end if;
  if not repeticao then
  select v.versao into atual$reserva$, dominio)),
   (E'   return jsonb_build_object(\'ok\',false,\'erro\',jsonb_build_object(\'codigo\',\'conflito\'),\'request_id\',req);',
    E'   if e ? \'chave_idempotencia\' then\n    raise exception using errcode=\'23505\',message=\'COLISAO_IDENTIFICADOR_CRIACAO\';\n   end if;\n   return jsonb_build_object(\'ok\',false,\'erro\',jsonb_build_object(\'codigo\',\'conflito\'),\'request_id\',req);'),
   (E'  select jsonb_build_object(\'registro_id\',v.id,', E'  end if;\n  select jsonb_build_object(\'registro_id\',v.id,'),
   (E' return jsonb_build_object(\'ok\',true,\'dados\',resultado,\'request_id\',req);',
    E' if repeticao then\n  return jsonb_build_object(\'ok\',true,\'dados\',resultado,\'request_id\',req,\'repeticao\',true);\n end if;\n return jsonb_build_object(\'ok\',true,\'dados\',resultado,\'request_id\',req);')
  ) as mudancas(antes,depois)
 loop
  if length(fonte_nova) - length(replace(fonte_nova, ancora, '')) <> length(ancora) then
   raise exception 'IDEMPOTENCIA_CRIACAO_ANCORA_DIVERGENTE: %', alvo;
  end if;
  fonte_nova := replace(fonte_nova, ancora, novo);
 end loop;

 if length(definicao) - length(replace(definicao, fonte, '')) <> length(fonte) then
  raise exception 'IDEMPOTENCIA_CRIACAO_DEFINICAO_DIVERGENTE: %', alvo;
 end if;
 if not tinha_set then
  if exists(select 1 from pg_auth_members where roleid=dono::regrole and member=migrador::regrole and grantor=migrador::regrole) then
   raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
  end if;
  execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
 end if;
 if not tinha_create then execute format('grant create on schema api to %I', dono); end if;
 perform set_config('role', dono, true);
 execute replace(definicao, fonte, fonte_nova);
 perform set_config('role', migrador, true);
 if not tinha_create then execute format('revoke create on schema api from %I', dono); end if;
 if not tinha_set then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
end $migracao$;

select pg_temp.aplicar_idempotencia_criacao('api.orientacao_operacao_privada(jsonb)', 'orientacao');
select pg_temp.aplicar_idempotencia_criacao('api.encaminhamento_operacao_privada(jsonb)', 'encaminhamento');
commit;
