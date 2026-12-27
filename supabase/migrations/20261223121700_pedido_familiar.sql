-- Item 117. A decisão prepara um convite, sem emitir link ou escrever acesso.
begin;
set local lock_timeout = '5s';
set local createrole_self_grant = '';
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,descricao,exposicao)
values (gen_random_uuid(),'ffcm.pedido_familiar.ativo','false','booleano','Pedidos de acesso familiar',
  'Habilita pedidos e decisões, sem habilitar a emissão de links.','servidor');

create table identidade.pedido_familiar (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente(id),
  email_hmac text check (email_hmac ~ '^[A-Za-z0-9_-]{43}$'),
  email_cifrado jsonb,
  motivo_cifrado jsonb,
  motivo_acesso jsonb,
  acesso_id uuid unique,
  digest_entrada text,
  digest_autorizacao text,
  estado text not null default 'pendente' check (estado in ('pendente','aprovado','recusado')),
  criado_em timestamptz default clock_timestamp(),
  constraint pedido_retencao check (case when estado='pendente' then
    num_nulls(email_hmac,email_cifrado,motivo_cifrado,motivo_acesso,acesso_id,digest_entrada,digest_autorizacao,criado_em)=0
    and operacao.envelope_cifrado_valido(email_cifrado) is true
    and operacao.envelope_cifrado_valido(motivo_cifrado) is true
    and operacao.envelope_cifrado_valido(motivo_acesso) is true
  else num_nonnulls(email_hmac,email_cifrado,motivo_cifrado,motivo_acesso,acesso_id,digest_entrada,digest_autorizacao,criado_em)=0 end)
);
create unique index pedido_familiar_pendente on identidade.pedido_familiar(paciente_id,email_hmac)
  where estado = 'pendente';
create table identidade.recibo_familiar (
  id uuid primary key default gen_random_uuid(),
  protocolo uuid not null unique default gen_random_uuid(),
  pedido_id uuid not null references identidade.pedido_familiar(id),
  vinculo_id uuid not null references cadastro.acesso_paciente(id),
  criado_em timestamptz not null default clock_timestamp(),
  unique (pedido_id,vinculo_id)
);
create index recibo_familiar_vinculo on identidade.recibo_familiar(vinculo_id,criado_em desc);
alter table identidade.pedido_familiar enable row level security;
alter table identidade.pedido_familiar force row level security;
alter table identidade.recibo_familiar enable row level security;
alter table identidade.recibo_familiar force row level security;
revoke all on identidade.pedido_familiar, identidade.recibo_familiar from public,anon,authenticated,service_role;

-- A RPC continua tendo UPDATE somente de estado. A data do protocolo pertence ao recibo.
create function identidade.pedido_minimizar_decisao() returns trigger
language plpgsql security invoker set search_path='' as $$
declare ator uuid:=auth_privado.uid();
begin
  -- Só a transição para aprovado transfere a pré-autorização. A política
  -- compara com OLD ainda visível. Um conflito desfaz a transição inteira.
  if new.estado='aprovado' then
    insert into identidade.convite_familiar(id,paciente_id,email_hmac,email_cifrado,motivo_cifrado,
      digest_entrada,criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,
      acesso_autorizado_em,motivo_acesso_cifrado,digest_autorizacao)
    values (old.id,old.paciente_id,old.email_hmac,old.email_cifrado,old.motivo_cifrado,
      old.digest_entrada,ator,old.acesso_id,ator,clock_timestamp(),old.motivo_acesso,old.digest_autorizacao);
    if not found then raise exception 'PEDIDO_CONVITE_NAO_GRAVADO'; end if;
  end if;
  new.email_hmac:=null;
  new.email_cifrado:=null;
  new.motivo_cifrado:=null;
  new.motivo_acesso:=null;
  new.acesso_id:=null;
  new.digest_entrada:=null;
  new.digest_autorizacao:=null;
  new.criado_em:=null;
  return new;
end $$;
create trigger pedido_minimizar before update of estado on identidade.pedido_familiar
  for each row when (old.estado='pendente' and new.estado<>'pendente')
  execute function identidade.pedido_minimizar_decisao();
revoke all on function identidade.pedido_minimizar_decisao() from public,anon,authenticated,service_role;

-- A revogação canônica já detém caso e vínculo. Não tomar a trava de autor
-- depois do caso. Este papel não lê endereço, protocolo, convite ou credenciais.
create role ffcmapp_pedido_baixa_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_pedido_baixa_owner to current_user with inherit false, set true granted by current_user;
grant usage,create on schema identidade to ffcmapp_pedido_baixa_owner;
grant usage on schema auditoria to ffcmapp_pedido_baixa_owner;
grant select(pedido_id,vinculo_id),delete on identidade.recibo_familiar to ffcmapp_pedido_baixa_owner;
grant select(id,paciente_id,estado),delete on identidade.pedido_familiar to ffcmapp_pedido_baixa_owner;
grant insert(id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
  on auditoria.evento to ffcmapp_pedido_baixa_owner;
create policy baixa_recibo_ler on identidade.recibo_familiar for select to ffcmapp_pedido_baixa_owner using (true);
create policy baixa_recibo on identidade.recibo_familiar for delete to ffcmapp_pedido_baixa_owner
  using (pg_trigger_depth()>0);
create policy baixa_pedido_ler on identidade.pedido_familiar for select to ffcmapp_pedido_baixa_owner using (true);
create policy baixa_pedido on identidade.pedido_familiar for delete to ffcmapp_pedido_baixa_owner
  using (pg_trigger_depth()>0 and not exists(select 1 from identidade.recibo_familiar r where r.pedido_id=pedido_familiar.id));
create policy baixa_auditoria on auditoria.evento for insert to ffcmapp_pedido_baixa_owner
  with check (pg_trigger_depth()>0 and tipo_objeto='pedido_familiar' and acao='pedido_familiar.encerrar_sem_vinculo'
    and resultado='permitido' and paciente_id is not null and objeto_id is not null and ator_usuario_id is not null);

create function identidade.pedido_baixar_vinculo() returns trigger
language plpgsql security definer set search_path='' set row_security=on as $$
declare alvo uuid; anterior text;
begin
  if tg_table_schema<>'cadastro' or tg_table_name<>'acesso_paciente' or tg_op<>'UPDATE' then
    raise exception 'PEDIDO_ORIGEM_INVALIDA';
  end if;
  if not exists(select 1 from identidade.recibo_familiar where vinculo_id=old.id) then return null; end if;
  -- Também serializa baixas internas concorrentes sem uma trava por recibo histórico.
  perform pg_advisory_xact_lock(hashtextextended('ffcm.baixa_pedido:'||old.paciente_id::text,0));
  for alvo in select r.pedido_id from identidade.recibo_familiar r
      where r.vinculo_id=old.id order by r.pedido_id loop
    delete from identidade.recibo_familiar where pedido_id=alvo and vinculo_id=old.id;
    if not found then raise exception 'PEDIDO_RECIBO_NAO_BAIXADO'; end if;
    if exists(select 1 from identidade.recibo_familiar where pedido_id=alvo) then continue; end if;
    delete from identidade.pedido_familiar p where p.id=alvo and p.paciente_id=old.paciente_id
      returning p.estado into anterior;
    if not found then raise exception 'PEDIDO_NAO_BAIXADO'; end if;
    if anterior='pendente' then
      insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
        values(gen_random_uuid(),new.revogado_por_usuario_id,'pedido_familiar.encerrar_sem_vinculo',
          'pedido_familiar',alvo,old.paciente_id,'permitido',gen_random_uuid());
      if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
    end if;
  end loop;
  return null;
end $$;
create trigger pedido_baixar after update of revogada_em on cadastro.acesso_paciente
  for each row when (old.revogada_em is null and new.revogada_em is not null)
  execute function identidade.pedido_baixar_vinculo();
revoke all on function identidade.pedido_baixar_vinculo() from public,anon,authenticated,service_role;
alter function identidade.pedido_baixar_vinculo() owner to ffcmapp_pedido_baixa_owner;
revoke create on schema identidade from ffcmapp_pedido_baixa_owner;
revoke ffcmapp_pedido_baixa_owner from current_user granted by current_user;

create role ffcmapp_pedido_familiar_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_pedido_familiar_owner to current_user with inherit false, set true granted by current_user;
grant usage, create on schema api to ffcmapp_pedido_familiar_owner;
grant usage on schema public, cadastro, auditoria, identidade, auth_privado, bloqueios_auth, operacao
  to ffcmapp_pedido_familiar_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid),
  operacao.envelope_cifrado_valido(jsonb), cadastro.case_manager_atual(uuid),
  cadastro.alcance_edicao_caso(uuid,uuid), cadastro.gere_caso(uuid,uuid) to ffcmapp_pedido_familiar_owner;

-- Os papéis de origem concedem EXECUTE e conservam as filiações preexistentes (padrão A1/A2 da 2A).
do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  for alvo in select * from (values
      ('ffcmapp_email_hmac_owner', 'identidade.email_auth_hmac_nativo(uuid)'),
      ('ffcmapp_acessos_owner', 'identidade.contexto_acesso_vigente(boolean)'),
      ('ffcmapp_auth_nativo_owner', 'api.consultar_sessao_nativa(uuid)'),
      ('ffcmapp_sessao_familiar_owner', 'api.consultar_sessao_familiar_nativa(uuid)'),
      ('ffcmapp_atestado_verificador_owner', 'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)')
    ) as alvos(dono, assinatura) loop
    tinha_set := pg_has_role(migrador, alvo.dono, 'SET');
    if not tinha_set then
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', alvo.dono, migrador, migrador);
    end if;
    perform set_config('role', alvo.dono, true);
    execute format('grant execute on function %s to ffcmapp_pedido_familiar_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'FILIACAO_TEMPORARIA_PEDIDO_FAMILIAR';
      end if;
    end if;
  end loop;
end $$;


grant select,insert,update(estado) on identidade.pedido_familiar to ffcmapp_pedido_familiar_owner;
grant select,insert on identidade.recibo_familiar to ffcmapp_pedido_familiar_owner;
grant select(id,ativo,perfil),update(ativo) on public.usuario to ffcmapp_pedido_familiar_owner;
grant select(id),update(versao) on cadastro.paciente to ffcmapp_pedido_familiar_owner;
grant select(id,usuario_id,paciente_id,revogada_em),update(revogada_em)
  on cadastro.acesso_paciente to ffcmapp_pedido_familiar_owner;
grant select(paciente_id,versao,situacao) on cadastro.acompanhamento_caso to ffcmapp_pedido_familiar_owner;
create policy pedido_situacao on cadastro.acompanhamento_caso for select to ffcmapp_pedido_familiar_owner
  using (exists (select 1 from cadastro.paciente p where p.id = acompanhamento_caso.paciente_id));
grant select(chave,valor) on identidade.configuracao_sistema to ffcmapp_pedido_familiar_owner;
grant insert(id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
  on auditoria.evento to ffcmapp_pedido_familiar_owner;
grant insert(id,paciente_id,email_hmac,email_cifrado,motivo_cifrado,digest_entrada,
  criado_por_usuario_id,acesso_preautorizado_id,acesso_autorizado_por,acesso_autorizado_em,
  motivo_acesso_cifrado,digest_autorizacao) on identidade.convite_familiar to ffcmapp_pedido_familiar_owner;

create policy pedido_config on identidade.configuracao_sistema for select to ffcmapp_pedido_familiar_owner
  using (chave in ('ffcm.pedido_familiar.ativo','ffcm.portal_familia.ativo','ffcm.convite_familiar.link_ativo'));
create policy pedido_conta on public.usuario for select to ffcmapp_pedido_familiar_owner
  using (ativo and (perfil = 'familia' or id = (select auth_privado.uid())));
create policy pedido_conta_trava on public.usuario for update to ffcmapp_pedido_familiar_owner
  using (ativo and perfil = 'familia') with check (false);
create policy pedido_vinculo on cadastro.acesso_paciente for select to ffcmapp_pedido_familiar_owner
  using (revogada_em is null and (usuario_id = (select auth_privado.uid())
    or cadastro.gere_caso((select auth_privado.uid()),paciente_id)));
create policy pedido_vinculo_trava on cadastro.acesso_paciente for update to ffcmapp_pedido_familiar_owner
  using (revogada_em is null) with check (false);
create policy pedido_caso on cadastro.paciente for select to ffcmapp_pedido_familiar_owner
  using (cadastro.gere_caso((select auth_privado.uid()),id) or exists (select 1 from cadastro.acesso_paciente a
    where a.usuario_id = (select auth_privado.uid()) and a.paciente_id = paciente.id and a.revogada_em is null));
create policy pedido_caso_trava on cadastro.paciente for update to ffcmapp_pedido_familiar_owner
  using (true) with check (false);
-- A RPC precisa localizar a pendência comum, mas só entrega recibos do vínculo autenticado.
create policy pedido_ler on identidade.pedido_familiar for select to ffcmapp_pedido_familiar_owner
  using (exists (select 1 from cadastro.paciente p where p.id = paciente_id));
create policy pedido_inserir on identidade.pedido_familiar for insert to ffcmapp_pedido_familiar_owner
  with check (estado = 'pendente' and exists (select 1 from cadastro.acesso_paciente a
    where a.usuario_id = (select auth_privado.uid()) and a.paciente_id = pedido_familiar.paciente_id));
create policy pedido_decidir on identidade.pedido_familiar for update to ffcmapp_pedido_familiar_owner
  using (estado = 'pendente' and cadastro.gere_caso((select auth_privado.uid()),paciente_id))
  with check (estado in ('aprovado','recusado'));
create policy recibo_ler on identidade.recibo_familiar for select to ffcmapp_pedido_familiar_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.id = vinculo_id));
create policy recibo_inserir on identidade.recibo_familiar for insert to ffcmapp_pedido_familiar_owner
  with check (exists (select 1 from cadastro.acesso_paciente a where a.id = vinculo_id
    and a.usuario_id = (select auth_privado.uid())));
create policy pedido_convite on identidade.convite_familiar for insert to ffcmapp_pedido_familiar_owner
  with check (pg_trigger_depth()=1 and criado_por_usuario_id = (select auth_privado.uid()) and acesso_autorizado_por = criado_por_usuario_id
    and cadastro.gere_caso(criado_por_usuario_id,paciente_id)
    and exists (select 1 from identidade.pedido_familiar p where p.id = convite_familiar.id
      and p.estado = 'pendente' and p.paciente_id = convite_familiar.paciente_id
      and p.email_hmac = convite_familiar.email_hmac and p.email_cifrado = convite_familiar.email_cifrado
      and p.acesso_id = convite_familiar.acesso_preautorizado_id
      and p.motivo_cifrado = convite_familiar.motivo_cifrado
      and p.motivo_acesso = convite_familiar.motivo_acesso_cifrado
      and p.digest_entrada = convite_familiar.digest_entrada
      and p.digest_autorizacao = convite_familiar.digest_autorizacao));
create policy pedido_auditoria on auditoria.evento for insert to ffcmapp_pedido_familiar_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'pedido_familiar'
    and acao in ('pedido_familiar.aprovar','pedido_familiar.recusar','pedido_familiar.pedir',
      'pedido_familiar.recibos','pedido_familiar.fila'));

set local role ffcmapp_pedido_familiar_owner;
create function api.pedido_familiar(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  acao text := entrada->>'acao';
  ator uuid := auth_privado.uid();
  sessao_id text := auth_privado.jwt()->>'session_id';
  familia boolean := acao in ('pedir','recibos');
  decidir boolean := acao in ('aprovar','recusar');
  sessao jsonb;
  perfil text;
  req uuid;
  paciente uuid;
  vinculo uuid;
  alvo uuid;
  inicial uuid;
  pedido identidade.pedido_familiar%rowtype;
  alcance text;
  emitido timestamptz;
  expira timestamptz;
  resposta jsonb;
  negativa text;

begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('pedir','recibos','fila','aprovar','recusar')
    or jsonb_typeof(entrada) is distinct from 'object'
    or pg_column_size(p_transporte) > 60000 then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  emitido := (atestado->>'emitido_em')::timestamptz;
  expira := (atestado->>'expira_em')::timestamptz;
  req := (entrada->>'request_id')::uuid;
  if not coalesce(atestado->>'operacao' = 'pedido_familiar.' || acao
    and atestado->>'usuario_id' = ator::text and atestado->>'session_id' = sessao_id
    and atestado->>'request_id' = req::text
    and emitido <= clock_timestamp() and expira > clock_timestamp()
    and expira - emitido between interval '0 seconds' and interval '30 seconds'
    and identidade.verificar_assinatura_atestado(
      p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos',
      entrada - 'atestado', atestado - 'mac', atestado->>'mac'
    ), false) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;

  paciente := (entrada->>'paciente_id')::uuid;
  alvo := (entrada->>'recibo_id')::uuid;
  if paciente is null or req is null or (decidir and alvo is null)
    or entrada - array['acao','atestado','request_id','paciente_id'] - (case
      when decidir then array['recibo_id'] when acao = 'pedir' then array['id','acesso_id','email_hmac',
        'email_cifrado','motivo_cifrado','motivo_acesso','digest_entrada','digest_autorizacao']
      else array[]::text[] end) <> '{}'::jsonb then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if bloqueios_auth.travar(ator,sessao_id::uuid) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if (select count(*) from identidade.configuracao_sistema where valor = 'true'::jsonb
    and chave in ('ffcm.pedido_familiar.ativo','ffcm.portal_familia.ativo','ffcm.convite_familiar.link_ativo')) <> 3 then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  -- A sessão familiar pode travar um acesso. Caso antes de vínculo como na revogação.
  if familia then
    select a.id into inicial from cadastro.acesso_paciente a where a.paciente_id = paciente
      and a.usuario_id = ator and a.revogada_em is null;
    if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;
    -- Serializar o mesmo familiar entre casos antes de travar o caso.
    -- Sem promover KEY SHARE a UPDATE em duas inclusões concorrentes.
    if acao='pedir' then
      perform pg_advisory_xact_lock(hashtextextended('ffcm.pedido_familiar:'||ator::text,0));
      perform 1 from cadastro.paciente p where p.id = paciente for update;
    else
      perform 1 from cadastro.paciente p where p.id = paciente for key share;
    end if;
    if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;
  end if;
  sessao := case when familia
    then coalesce(api.consultar_sessao_familiar_nativa(req), api.consultar_sessao_nativa(req))
    else api.consultar_sessao_nativa(req) end;
  if sessao->>'session_id' is distinct from sessao_id
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  -- Só sessões válidas geram evento de negócio. Conflito desfaz a decisão
  -- no sub-bloco, mantendo a sessão e a negativa na transação externa.
  <<operar>>
  begin
    perfil := sessao#>>'{usuario,perfil}';
    if (familia and perfil is distinct from 'familia')
      or (not familia and coalesce(perfil, '') not in ('profissional', 'administrador')) then
      negativa := 'sem_permissao'; exit operar;
    end if;

    if familia then
      select a.id into vinculo from cadastro.acesso_paciente a where a.usuario_id = ator
        and a.id = inicial and a.paciente_id = paciente and a.revogada_em is null for share;
      if not found then negativa := 'sem_permissao'; exit operar; end if;
    else
      if decidir then
        perform 1 from cadastro.paciente p where p.id = paciente for update;
      else
        perform 1 from cadastro.paciente p where p.id = paciente for share;
      end if;
      if not found then negativa := 'sem_permissao'; exit operar; end if;
      alcance := cadastro.alcance_edicao_caso(ator,paciente);
      if (identidade.contexto_acesso_vigente(false)->>'perfil') is distinct from perfil
        or alcance is null or (perfil = 'profissional' and (sessao#>>'{usuario,funcao}' is distinct from 'case_manager' or alcance <> 'vinculo'
        or not exists (select 1 from cadastro.case_manager_atual(paciente) cm
          where cm.usuario_id = ator and cm.papel = 'titular'))) then
        negativa := 'sem_permissao'; exit operar;
      end if;
    end if;
    if expira <= clock_timestamp() then negativa := 'sem_permissao'; exit operar; end if;

    if (select h.situacao from cadastro.acompanhamento_caso h where h.paciente_id = paciente
        order by h.versao desc limit 1) in ('encerrado','transferido') then
      negativa := 'sem_permissao'; exit operar;
    end if;
    if acao = 'pedir' then
      if (entrada->>'email_hmac' <> identidade.email_auth_hmac_nativo(ator)) is not true then
        negativa := 'entrada_invalida'; exit operar;
      end if;
      -- A leitura após as travas distingue retomada, novo autor e nova pendência.
      select p.* into pedido from identidade.pedido_familiar p where p.paciente_id = paciente
        and p.email_hmac = entrada->>'email_hmac' and p.estado = 'pendente';
      if pedido.id is null or not exists (select 1 from identidade.recibo_familiar r
        where r.pedido_id=pedido.id and r.vinculo_id=vinculo) then
        if (select count(*) from identidade.recibo_familiar r
              join identidade.pedido_familiar p on p.id=r.pedido_id
              join cadastro.acesso_paciente a on a.id=r.vinculo_id
              where a.usuario_id=ator and a.revogada_em is null and p.estado='pendente') >= 5
          or (pedido.id is null and (select count(*) from identidade.pedido_familiar p
              where p.paciente_id=paciente and p.estado='pendente') >= 20) then
          negativa := 'limite_excedido'; exit operar;
        end if;
        if pedido.id is null then
          insert into identidade.pedido_familiar(id,paciente_id,email_hmac,email_cifrado,motivo_cifrado,
            motivo_acesso,acesso_id,digest_entrada,digest_autorizacao)
            values ((entrada->>'id')::uuid,paciente,entrada->>'email_hmac',entrada->'email_cifrado',
              entrada->'motivo_cifrado',entrada->'motivo_acesso',(entrada->>'acesso_id')::uuid,
              entrada->>'digest_entrada',entrada->>'digest_autorizacao') returning * into pedido;
        end if;
        insert into identidade.recibo_familiar(pedido_id,vinculo_id) values (pedido.id,vinculo);
      end if;
    elsif decidir then
      -- O recibo identifica o vínculo original. Não aceitar uma reconcessão ou outro autor no lugar dele.
      select p.* into pedido from identidade.pedido_familiar p
        join identidade.recibo_familiar r on r.pedido_id = p.id
        join cadastro.acesso_paciente a on a.id = r.vinculo_id and a.paciente_id = p.paciente_id
        join public.usuario u on u.id = a.usuario_id
        where r.id = alvo and p.paciente_id = paciente and p.estado = 'pendente'
          and a.revogada_em is null and u.ativo and u.perfil = 'familia'
        for update of p for share of a,u;
      if not found or expira <= clock_timestamp() then negativa := 'sem_permissao'; exit operar; end if;
      update identidade.pedido_familiar set estado = case when acao = 'aprovar' then 'aprovado' else 'recusado' end
        where id = pedido.id and estado = 'pendente';
      if not found then negativa := 'conflito_versao'; exit operar; end if;
    end if;

    if familia then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.criado_em desc),'[]') into resposta from (
        select r.protocolo as id,r.criado_em,p.estado from identidade.recibo_familiar r
          join identidade.pedido_familiar p on p.id = r.pedido_id
          where r.vinculo_id = vinculo and p.paciente_id = paciente
          -- A retomada inclui o protocolo mesmo após mais de 25 decisões.
          order by (r.pedido_id=pedido.id) desc,r.criado_em desc limit 25
      ) t;
    else
      select coalesce(jsonb_agg(to_jsonb(t) order by t.criado_em),'[]') into resposta from (
        select p.id,p.email_cifrado,p.criado_em,autor.recibo_id from identidade.pedido_familiar p
        cross join lateral (
          select r.id as recibo_id from identidade.recibo_familiar r
            join cadastro.acesso_paciente a on a.id = r.vinculo_id and a.paciente_id = p.paciente_id
            join public.usuario u on u.id = a.usuario_id
            where r.pedido_id = p.id and a.revogada_em is null and u.ativo and u.perfil = 'familia'
            order by r.criado_em,r.id limit 1
        ) autor where p.paciente_id = paciente and p.estado = 'pendente' order by p.criado_em limit 25
      ) t;
    end if;
  exception when unique_violation then
    negativa := 'conflito_versao';
  end operar;
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
    values (gen_random_uuid(),ator,'pedido_familiar.'||acao,'pedido_familiar',case when negativa is null then coalesce(pedido.id,paciente) end,
      case when negativa is null then paciente end,
      case when negativa is null then 'permitido' else 'negado' end,req);
  if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  if negativa is not null then return jsonb_build_object('erro',jsonb_build_object('codigo',negativa)); end if;
  return jsonb_build_object('ator',ator,'perfil',perfil,'paciente_id',paciente,'itens',resposta);
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
    or numeric_value_out_of_range then
    return '{"erro":{"codigo":"entrada_invalida"}}';
end $$;

revoke all on function api.pedido_familiar(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.pedido_familiar(jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_pedido_familiar_owner;
revoke ffcmapp_pedido_familiar_owner from current_user granted by current_user;
-- Pós-condição sobre permissões efetivas, inclusive grants de coluna e PUBLIC.
do $catalogo$
declare
  dono regrole := 'ffcmapp_pedido_familiar_owner'::regrole;
  baixa regrole := 'ffcmapp_pedido_baixa_owner'::regrole;
  limpar regprocedure := 'identidade.pedido_baixar_vinculo()'::regprocedure;
  minimizar regprocedure := 'identidade.pedido_minimizar_decisao()'::regprocedure;
  rpc regprocedure := 'api.pedido_familiar(jsonb)'::regprocedure;
  t regclass;
  papel regrole;
  trava record;
begin
  if not exists (select 1 from pg_roles where oid=baixa and not
      (rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit or rolreplication))
    or exists (select 1 from pg_auth_members where member=baixa
      or (roleid=baixa and (grantor=current_user::regrole or set_option or inherit_option)))
    or exists (select 1 from pg_namespace where nspname !~ '^pg_(toast_)?temp_' and has_schema_privilege(baixa,oid,'CREATE'))
    or has_database_privilege(baixa,current_database(),'CREATE')
    or not exists (select 1 from pg_proc where oid=limpar and proowner=baixa and prosecdef
      and proconfig @> array['search_path=""','row_security=on'])
    or not exists (select 1 from pg_proc where oid=minimizar and not prosecdef and proconfig @> array['search_path=""'])
    or exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where p.oid in (limpar,minimizar) and a.grantee<>p.proowner)
    or not exists (select 1 from pg_trigger where tgrelid='cadastro.acesso_paciente'::regclass and tgfoid=limpar
      and tgname='pedido_baixar' and tgenabled='O' and tgtype=17)
    or not exists (select 1 from pg_trigger where tgrelid='identidade.pedido_familiar'::regclass and tgfoid=minimizar
      and tgname='pedido_minimizar' and tgenabled='O' and tgtype=19)
    or has_any_column_privilege(baixa,'identidade.convite_familiar','SELECT,INSERT,UPDATE')
    or has_table_privilege(baixa,'identidade.convite_familiar','DELETE,TRUNCATE,TRIGGER')
    or has_any_column_privilege(baixa,'auditoria.evento','SELECT,UPDATE')
    or has_table_privilege(baixa,'auditoria.evento','INSERT,DELETE,TRUNCATE,TRIGGER')
    or exists (select 1 from pg_attribute a where a.attrelid='auditoria.evento'::regclass and a.attnum>0 and not a.attisdropped
      and has_column_privilege(baixa,a.attrelid,a.attnum,'INSERT') is distinct from
        (a.attname in ('id','ator_usuario_id','acao','tipo_objeto','objeto_id','paciente_id','resultado','request_id'))) then
    raise exception 'PEDIDO_BAIXA_INSEGURA';
  end if;
  if not exists (select 1 from pg_roles where oid=dono and not
      (rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit or rolreplication))
    or exists (select 1 from pg_auth_members where member=dono
      or (roleid=dono and (grantor=current_user::regrole or set_option or inherit_option)))
    or (not (select rolsuper from pg_roles where rolname=current_user)
      and (pg_has_role(current_user,dono,'SET') or pg_has_role(current_user,dono,'USAGE')))
    or exists (select 1 from pg_namespace where nspname !~ '^pg_(toast_)?temp_' and has_schema_privilege(dono,oid,'CREATE'))
    or has_database_privilege(dono,current_database(),'CREATE') then
    raise exception 'PEDIDO_PAPEL_INSEGURO';
  end if;
  if not exists (select 1 from pg_proc where oid=rpc and proowner=dono and prosecdef
      and proconfig @> array['search_path=""','row_security=on'])
    or exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where p.oid=rpc and a.grantee<>dono and (a.grantee<>'authenticated'::regrole or a.is_grantable))
    or not has_function_privilege('authenticated',rpc,'EXECUTE')
    or has_function_privilege('anon',rpc,'EXECUTE') or has_function_privilege('service_role',rpc,'EXECUTE')
    or has_function_privilege('ffcmapp_vault_executor',rpc,'EXECUTE') then
    raise exception 'PEDIDO_RPC_INSEGURA';
  end if;
  foreach t in array array['identidade.pedido_familiar'::regclass,'identidade.recibo_familiar'::regclass] loop
    if not has_table_privilege(baixa,t,'DELETE') or has_table_privilege(baixa,t,'SELECT,TRUNCATE,TRIGGER')
      or has_any_column_privilege(baixa,t,'INSERT,UPDATE,REFERENCES')
      or exists(select 1 from pg_attribute a where a.attrelid=t and a.attnum>0 and not a.attisdropped
        and has_column_privilege(baixa,t,a.attnum,'SELECT') is distinct from
          (case when t='identidade.pedido_familiar'::regclass then a.attname in ('id','paciente_id','estado')
            else a.attname in ('pedido_id','vinculo_id') end)) then
      raise exception 'PEDIDO_BAIXA_GRANT_INVALIDO: %',t;
    end if;
    if not exists (select 1 from pg_class where oid=t and relrowsecurity and relforcerowsecurity)
      or not has_table_privilege(dono,t,'SELECT') or not has_table_privilege(dono,t,'INSERT')
      or has_table_privilege(dono,t,'UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
      or exists (select 1 from pg_attribute a where a.attrelid=t and a.attnum>0 and not a.attisdropped
        and has_column_privilege(dono,t,a.attnum,'UPDATE') is distinct from
          (t='identidade.pedido_familiar'::regclass and a.attname='estado')) then
      raise exception 'PEDIDO_RLS_OU_GRANT_INVALIDO: %',t;
    end if;
    foreach papel in array array['anon'::regrole,'authenticated'::regrole,'service_role'::regrole,
        'ffcmapp_vault_executor'::regrole] loop
      if has_any_column_privilege(papel,t,'SELECT,INSERT,UPDATE,REFERENCES')
        or has_table_privilege(papel,t,'DELETE,TRUNCATE,TRIGGER') then
        raise exception 'PEDIDO_ACESSO_DIRETO: %, %',papel,t;
      end if;
    end loop;
  end loop;
  -- UPDATE é exigido por SELECT FOR SHARE/UPDATE. Outra policy permissiva
  -- aplicável poderia reabrir escrita mesmo com WITH CHECK (false) nesta.
  for trava in select * from (values
    ('public.usuario'::regclass,'ativo','pedido_conta_trava'),
    ('cadastro.paciente'::regclass,'versao','pedido_caso_trava'),
    ('cadastro.acesso_paciente'::regclass,'revogada_em','pedido_vinculo_trava')
  ) v(tabela,coluna,politica) loop
    if not exists (select 1 from pg_class where oid=trava.tabela and relrowsecurity and relowner<>dono)
      or not has_column_privilege(dono,trava.tabela,trava.coluna,'UPDATE')
      or has_any_column_privilege(dono,trava.tabela,'INSERT')
      or has_table_privilege(dono,trava.tabela,'DELETE,TRUNCATE,TRIGGER')
      or exists (select 1 from pg_attribute a where a.attrelid=trava.tabela and a.attnum>0 and not a.attisdropped
        and a.attname<>trava.coluna and has_column_privilege(dono,trava.tabela,a.attnum,'UPDATE'))
      or not exists (select 1 from pg_policy p where p.polrelid=trava.tabela and p.polname=trava.politica
        and p.polcmd='w' and p.polpermissive and p.polroles=array[dono::oid]
        and pg_get_expr(p.polwithcheck,p.polrelid)='false')
      or exists (select 1 from pg_policy p where p.polrelid=trava.tabela and p.polname<>trava.politica
        and p.polcmd in ('w','*') and p.polpermissive and (0=any(p.polroles) or dono=any(p.polroles))) then
      raise exception 'PEDIDO_TRAVA_PERMITE_ESCRITA: %',trava.tabela;
    end if;
  end loop;
  if has_any_column_privilege(dono,'identidade.convite_familiar','SELECT,UPDATE')
    or has_table_privilege(dono,'identidade.convite_familiar','INSERT,DELETE,TRUNCATE,TRIGGER')
    or exists (select 1 from pg_attribute a where a.attrelid='identidade.convite_familiar'::regclass
      and a.attnum>0 and not a.attisdropped
      and has_column_privilege(dono,a.attrelid,a.attnum,'INSERT') is distinct from
        (a.attname in ('id','paciente_id','email_hmac','email_cifrado','motivo_cifrado','digest_entrada',
          'criado_por_usuario_id','acesso_preautorizado_id','acesso_autorizado_por','acesso_autorizado_em',
          'motivo_acesso_cifrado','digest_autorizacao')))
    or not exists (select 1 from identidade.configuracao_sistema where chave='ffcm.pedido_familiar.ativo'
      and valor='false'::jsonb and exposicao='servidor') then
    raise exception 'PEDIDO_CONVITE_OU_CHAVE_INVALIDA';
  end if;
end $catalogo$;
commit;
