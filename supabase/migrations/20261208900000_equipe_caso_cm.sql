-- J4b · FR-103 (jornadas-por-perfil, decisão D3): Equipe do caso gerida pelo CM responsável.
--
-- Reaproveita o gate único `cadastro.gere_caso` da J4a (responsável vigente, titular ou
-- substituto, COM vínculo vigente). O CM responsável passa a poder, só nos casos que gere:
--   1. a barreira de acesso (consultar, reservar, encerrar, reconhecer);
--   2. conceder `acesso_paciente` a um profissional ativo da equipe (nunca a si mesmo, nunca a
--      Administradora nem a família);
--   3. revogar o vínculo de um profissional do caso, exceto o de quem gere o caso (titular ou
--      substituto vigente, inclusive o próprio CM): essa troca segue com a Administradora;
--   4. listar os vínculos profissionais do caso;
--   5. consultar o catálogo de profissionais ativos para escolher (`api.equipe_caso_catalogo`).
-- Cada operação confere a alçada no banco, a cada chamada (inclusive na repetição idempotente),
-- e a recusa é auditada pelo mesmo caminho que já auditava a recusa de quem não é Administradora.
--
-- As regras da Administradora não mudam: os corpos existentes recebem só um ramo `elsif` para o
-- perfil profissional, aplicado por âncora única sobre o corpo vigente (o mesmo método da
-- DF-023), e as policies novas são permissivas e restritas ao CM (as da Administradora ficam
-- intactas). Rollback em supabase/drafts/20261208900000_equipe_caso_cm_rollback.sql.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.equipe_caso_migrador', current_user, true);

-- 1. Alçada do CM -------------------------------------------------------------------------
-- Só o perfil profissional: a Administradora segue pelos caminhos (e policies) dela.
create function cadastro.cm_gere_equipe(p_ator uuid, p_paciente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.usuario u where u.id = p_ator and u.ativo and u.perfil = 'profissional')
    and cadastro.gere_caso(p_ator, p_paciente)
$$;

-- Destinatário de uma concessão pelo CM: profissional ativo, outro que não o próprio CM.
create function cadastro.cm_pode_conceder(p_ator uuid, p_paciente uuid, p_destinatario uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_destinatario is distinct from p_ator and cadastro.cm_gere_equipe(p_ator, p_paciente)
    and exists (select 1 from public.usuario u where u.id = p_destinatario and u.ativo and u.perfil = 'profissional')
$$;

-- Alvo de uma revogação pelo CM: vínculo de profissional do próprio caso que não seja de quem
-- gere o caso agora (titular ou substituto vigente, o que inclui o próprio CM).
create function cadastro.cm_pode_revogar(p_ator uuid, p_paciente uuid, p_acesso uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cadastro.cm_gere_equipe(p_ator, p_paciente) and exists (
    select 1 from cadastro.acesso_paciente a join public.usuario u on u.id = a.usuario_id
    where a.id = p_acesso and a.paciente_id = p_paciente and u.perfil = 'profissional'
      and not exists (select 1 from cadastro.case_manager_atual(p_paciente) c where c.usuario_id = a.usuario_id))
$$;

-- Vínculo que o CM vê na lista do caso: só os de profissionais (família fora), como a
-- Administradora já vê.
create function cadastro.cm_ve_vinculo(p_ator uuid, p_paciente uuid, p_usuario uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cadastro.cm_gere_equipe(p_ator, p_paciente)
    and exists (select 1 from public.usuario u where u.id = p_usuario and u.perfil = 'profissional')
$$;

-- Ids do caminho do CM, derivados e conferidos aqui, nunca confiados ao cliente: o id do vínculo
-- concedido vem de (ator, caso, profissional, chave de idempotência); a reserva da barreira, de
-- (ator, caso, época, ação, vínculo alvo); o comando de encerramento, de (ator, época, reserva).
-- Sem a pré-imagem do hash, ninguém aponta para um id de outro ator ou de outro caso, e a
-- resposta deixa de revelar se um id qualquer existe. A tela do CM deriva os mesmos ids
-- (web/id-equipe-caso.ts), então o contrato HTTP não muda; o caminho da Administradora segue
-- com ids aleatórios, como antes.
create function cadastro.cm_id_derivado(variadic p_partes text[]) returns uuid
language sql immutable strict set search_path = '' as $$
  select (substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-8' || substr(h, 14, 3) || '-'
    || substr('89ab', (position(substr(h, 17, 1) in '0123456789abcdef') - 1) % 4 + 1, 1)
    || substr(h, 18, 3) || '-' || substr(h, 21, 12))::uuid
  from (select encode(sha256(convert_to('ffcm:equipe-caso:v1:' || array_to_string(p_partes, ':'), 'UTF8')), 'hex') as h) x
$$;

-- Barreira sem paciente (consultar, encerrar, reconhecer): quem gere algum caso agora.
create function cadastro.cm_gere_algum_caso(p_ator uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from cadastro.acesso_paciente a
    where a.usuario_id = p_ator and a.revogada_em is null and cadastro.cm_gere_equipe(p_ator, a.paciente_id))
$$;

revoke all on function cadastro.cm_gere_equipe(uuid, uuid), cadastro.cm_pode_conceder(uuid, uuid, uuid),
  cadastro.cm_pode_revogar(uuid, uuid, uuid), cadastro.cm_ve_vinculo(uuid, uuid, uuid),
  cadastro.cm_gere_algum_caso(uuid), cadastro.cm_id_derivado(text[]) from public, anon, authenticated, service_role;
grant execute on function cadastro.cm_id_derivado(text[])
  to ffcmapp_acesso_barreira_owner, ffcmapp_conceder_acesso_owner;
grant execute on function cadastro.cm_gere_equipe(uuid, uuid), cadastro.cm_gere_algum_caso(uuid),
  cadastro.cm_pode_revogar(uuid, uuid, uuid) to ffcmapp_acesso_barreira_owner;
grant execute on function cadastro.cm_gere_equipe(uuid, uuid), cadastro.cm_pode_conceder(uuid, uuid, uuid)
  to ffcmapp_conceder_acesso_owner;
grant execute on function cadastro.cm_gere_equipe(uuid, uuid), cadastro.cm_pode_revogar(uuid, uuid, uuid)
  to ffcmapp_revogar_acesso_owner;
grant execute on function cadastro.cm_gere_equipe(uuid, uuid), cadastro.cm_ve_vinculo(uuid, uuid, uuid)
  to ffcmapp_listar_vinculos_owner;

-- 2. Ramo do CM nos corpos vigentes ---------------------------------------------------------
-- A âncora tem de aparecer uma única vez no corpo vigente; o resto do corpo, o owner, a ACL e
-- a configuração ficam como estão (`create or replace` a partir de pg_get_functiondef).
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

-- Âncora comum às três operações da DF-023: o contexto que admite a Administradora.
create temporary table equipe_caso_ancora on commit drop as select
$a$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$a$::text as antes;

select pg_temp.remendar('operacao.acesso_barreira_composicao_privada(jsonb)', (select antes from equipe_caso_ancora),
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
  end if;$d$);

select pg_temp.remendar('operacao.conceder_acesso_paciente_privado(jsonb)', (select antes from equipe_caso_ancora),
$d$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  -- J4b: o CM responsável concede no caso que gere, a outro profissional ativo, com o id do
  -- vínculo derivado de (ator, caso, profissional, chave): o id do cliente não é confiado.
  elsif contexto_gerenciado->>'perfil'='profissional' and cadastro.cm_pode_conceder(ator,paciente,destinatario)
   and acesso=cadastro.cm_id_derivado('acesso',ator::text,paciente::text,destinatario::text,coalesce(e->>'chave_idempotencia','')) then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$d$);

select pg_temp.remendar('operacao.revogar_acesso_paciente_privado(jsonb)', (select antes from equipe_caso_ancora),
$d$  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  -- J4b: o CM responsável revoga no caso que gere, exceto o vínculo de quem gere o caso.
  elsif contexto_gerenciado->>'perfil'='profissional' and cadastro.cm_pode_revogar(ator,paciente,acesso) then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;$d$);

-- Gravação da concessão pelo CM: a chave primária é global e o CM não enxerga vínculos de
-- outros casos, então a colisão (inclusive a concorrente, entre a conferência e o insert) vira
-- `conflito` auditado, sem gravar nada e sem consumir a chave de idempotência. Para a
-- Administradora nada muda: a exceção segue como antes.
select pg_temp.remendar('operacao.conceder_acesso_paciente_privado(jsonb)',
$a$  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
   values(acesso,paciente,destinatario,ator,e->'motivo');
 end if;$a$,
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
 end if;$d$);

-- Lista de vínculos (SECURITY DEFINER do owner da leitura): a recusa continua auditada.
select pg_temp.remendar('api.listar_vinculos_profissionais_privado(uuid,uuid,uuid)',
$a$sessao#>>'{usuario,perfil}' is distinct from 'administrador' then$a$,
$d$(sessao#>>'{usuario,perfil}' is distinct from 'administrador'
  and not (sessao#>>'{usuario,perfil}'='profissional' and cadastro.cm_gere_equipe(ator,p_paciente_id))) then$d$);

drop function pg_temp.remendar(text, text, text);

-- 3. Policies do CM (permissivas, só para o perfil profissional que gere o caso) ------------
create policy equipe_caso_cm_conceder_paciente on cadastro.paciente for select
  to ffcmapp_conceder_acesso_owner using (cadastro.cm_gere_equipe((select auth_privado.uid()), id));
create policy equipe_caso_cm_conceder_paciente_lock on cadastro.paciente for update
  to ffcmapp_conceder_acesso_owner using (cadastro.cm_gere_equipe((select auth_privado.uid()), id)) with check (false);
-- O CM só enxerga os vínculos do caso que gere; colisão de id com vínculo de outro caso é
-- tratada na gravação (ramo abaixo), como `conflito` auditado e atômico.
create policy equipe_caso_cm_conceder_select on cadastro.acesso_paciente for select
  to ffcmapp_conceder_acesso_owner using (cadastro.cm_gere_equipe((select auth_privado.uid()), paciente_id));
create policy equipe_caso_cm_conceder_insert on cadastro.acesso_paciente for insert
  to ffcmapp_conceder_acesso_owner with check (
    concedido_por_usuario_id = (select auth_privado.uid())
    and cadastro.cm_pode_conceder((select auth_privado.uid()), paciente_id, usuario_id));

create policy equipe_caso_cm_revogar_paciente on cadastro.paciente for select
  to ffcmapp_revogar_acesso_owner using (cadastro.cm_gere_equipe((select auth_privado.uid()), id));
create policy equipe_caso_cm_revogar_paciente_lock on cadastro.paciente for update
  to ffcmapp_revogar_acesso_owner using (cadastro.cm_gere_equipe((select auth_privado.uid()), id)) with check (false);
create policy equipe_caso_cm_revogar_select on cadastro.acesso_paciente for select
  to ffcmapp_revogar_acesso_owner using (cadastro.cm_gere_equipe((select auth_privado.uid()), paciente_id));
create policy equipe_caso_cm_revogar_update on cadastro.acesso_paciente for update
  to ffcmapp_revogar_acesso_owner
  using (cadastro.cm_pode_revogar((select auth_privado.uid()), paciente_id, id))
  with check (revogado_por_usuario_id = (select auth_privado.uid()) and revogada_em is not null
    and cadastro.cm_gere_equipe((select auth_privado.uid()), paciente_id));

create policy equipe_caso_cm_listar on cadastro.acesso_paciente for select
  to ffcmapp_listar_vinculos_owner
  using (cadastro.cm_ve_vinculo((select auth_privado.uid()), paciente_id, usuario_id));

-- 4. Catálogo de profissionais para escolher --------------------------------------------
create role ffcmapp_equipe_caso_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_equipe_caso_owner to current_user with inherit false, set true;
grant usage on schema public, cadastro, identidade, auditoria, auth_privado to ffcmapp_equipe_caso_owner;
grant usage, create on schema api to ffcmapp_equipe_caso_owner;
grant execute on function auth_privado.uid(), cadastro.gere_caso(uuid, uuid) to ffcmapp_equipe_caso_owner;

-- EXECUTE da sessão é concedido pelo dono dela (inclusive com migrador restrito).
do $$
declare dono text; concedido boolean := false;
begin
  select r.rolname into strict dono from pg_proc p join pg_roles r on r.oid = p.proowner
    where p.oid = 'api.consultar_sessao_nativa(uuid)'::regprocedure;
  if dono <> current_user and not pg_has_role(current_user, dono, 'SET') then
    if exists (select 1 from pg_auth_members m where m.roleid = dono::regrole
      and m.member = current_user::regrole and m.grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET: %', dono;
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, current_user, current_user);
    concedido := true;
  end if;
  perform set_config('role', dono, true);
  execute 'grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_equipe_caso_owner';
  perform set_config('role', current_setting('ffcmapp.equipe_caso_migrador'), true);
  if concedido then
    execute format('revoke %I from %I granted by %I', dono, current_user, current_user);
  end if;
end $$;

grant select (id, perfil, ativo) on public.usuario to ffcmapp_equipe_caso_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_equipe_caso_owner;
grant execute on function cadastro.case_manager_atual(uuid) to ffcmapp_equipe_caso_owner;
grant select (operacao_id, usuario_id, nome_cifrado, estado) on identidade.acesso_gerenciado
  to ffcmapp_equipe_caso_owner;
grant select (id, usuario_id, email_cifrado, perfil, metodo, estado) on identidade.concessao_equipe
  to ffcmapp_equipe_caso_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_equipe_caso_owner;

-- O papel não inicia sessão e só é usado pela função abaixo, que confere a alçada antes de ler.
create policy equipe_caso_usuario on public.usuario for select to ffcmapp_equipe_caso_owner
  using (perfil = 'profissional');
create policy equipe_caso_vinculo on cadastro.acesso_paciente for select to ffcmapp_equipe_caso_owner
  using (cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy equipe_caso_nome on identidade.acesso_gerenciado for select to ffcmapp_equipe_caso_owner
  using (estado = 'ativo');
create policy equipe_caso_concessao on identidade.concessao_equipe for select to ffcmapp_equipe_caso_owner
  using (perfil = 'profissional');
create policy equipe_caso_auditoria on auditoria.evento for insert to ffcmapp_equipe_caso_owner with check (
  ator_usuario_id = (select auth_privado.uid()) and acao = 'api.equipe_caso_catalogo' and tipo_objeto = 'paciente');

set local role ffcmapp_equipe_caso_owner;
-- Profissionais para o CM escolher a quem conceder (e identificar a lista do caso), com o nome
-- cifrado (gerenciado ou, na falta, o e-mail institucional). A decifra fica na borda.
create function api.equipe_caso_catalogo(p_request_id uuid, p_paciente_id uuid) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid(); sessao jsonb; autorizado boolean := false; itens jsonb; total integer;
begin
  if p_request_id is null or p_paciente_id is null then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  if ator is null then raise exception using errcode = '42501', message = 'SEM_PERMISSAO'; end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  if sessao is not null and sessao #>> '{usuario,id}' = ator::text and sessao #>> '{usuario,ativo}' = 'true'
    and sessao #>> '{usuario,perfil}' in ('administrador', 'profissional')
    and cadastro.gere_caso(ator, p_paciente_id) then
    autorizado := true;
  end if;
  if autorizado then
    -- Elegíveis (ativos com concessão vinculada) e, para identificar a lista, os profissionais
    -- com vínculo vigente no caso mesmo que inativos hoje; `gestor` marca quem gere o caso
    -- (titular ou substituto vigente), cujo vínculo o CM não revoga.
    select count(*), coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id,
        'nome', case when x.operacao_id is not null
          then jsonb_build_object('id', x.operacao_id, 'campo', 'nome', 'conteudo', x.nome_cifrado)
          when x.concessao_id is not null
          then jsonb_build_object('id', x.concessao_id, 'campo', 'email', 'conteudo', x.email_cifrado) end,
        'elegivel', x.elegivel,
        'gestor', exists (select 1 from cadastro.case_manager_atual(p_paciente_id) m where m.usuario_id = x.id))
        order by x.id), '[]'::jsonb)
      into total, itens
    from (
      select u.id, g.operacao_id, g.nome_cifrado, c.id as concessao_id, c.email_cifrado,
        coalesce(u.ativo and c.estado = 'vinculada', false) as elegivel
      from public.usuario u
      left join lateral (select y.id, y.email_cifrado, y.estado from identidade.concessao_equipe y
        where y.usuario_id = u.id and y.perfil = 'profissional'
        order by y.estado = 'vinculada' desc, y.id limit 1) c on true
      left join lateral (select y.operacao_id, y.nome_cifrado from identidade.acesso_gerenciado y
        where y.usuario_id = u.id and y.estado = 'ativo' order by y.operacao_id limit 1) g on true
      where u.perfil = 'profissional'
        and ((u.ativo and c.estado = 'vinculada')
          or exists (select 1 from cadastro.acesso_paciente a
            where a.paciente_id = p_paciente_id and a.usuario_id = u.id and a.revogada_em is null))
      order by u.id limit 501
    ) x;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, 'api.equipe_caso_catalogo', 'paciente',
      case when autorizado then p_paciente_id end, case when autorizado then 'permitido' else 'negado' end, p_request_id);
  if not autorizado then
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', p_request_id);
  end if;
  if total > 500 then
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'limite_excedido'), 'request_id', p_request_id);
  end if;
  return jsonb_build_object('ok', true, 'dados', jsonb_build_object('profissionais', itens), 'request_id', p_request_id);
end $$;
revoke all on function api.equipe_caso_catalogo(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function api.equipe_caso_catalogo(uuid, uuid) to authenticated;
select set_config('role', current_setting('ffcmapp.equipe_caso_migrador'), true);
revoke create on schema api from ffcmapp_equipe_caso_owner;
revoke ffcmapp_equipe_caso_owner from current_user;
commit;
