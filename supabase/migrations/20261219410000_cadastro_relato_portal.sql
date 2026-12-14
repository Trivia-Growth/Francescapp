-- Entrada inativa até o registro coordenado da função Edge.
create table cadastro.cadastro_relato_portal_rascunho (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente(id),
  autor_id uuid not null references public.usuario(id),
  versao integer not null check (versao > 0),
  comando_salvar uuid not null,
  conteudo jsonb,
  recebido_em timestamptz,
  unique (paciente_id, autor_id),
  check ((conteudo is null) = (recebido_em is not null))
);

-- O papel de execução recebe INSERT. A manutenção futura segue a política de guarda.
create table cadastro.cadastro_relato_portal_original (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente(id),
  autor_id uuid not null references public.usuario(id),
  recebido_em timestamptz not null,
  conteudo jsonb not null
);

alter table cadastro.cadastro_relato_portal_rascunho enable row level security;
alter table cadastro.cadastro_relato_portal_rascunho force row level security;
alter table cadastro.cadastro_relato_portal_original enable row level security;
alter table cadastro.cadastro_relato_portal_original force row level security;
revoke all on cadastro.cadastro_relato_portal_rascunho, cadastro.cadastro_relato_portal_original
  from public, anon, authenticated, service_role;

create role ffcmapp_cadastro_relato_portal_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_cadastro_relato_portal_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_cadastro_relato_portal_owner;
grant usage on schema cadastro, auditoria, identidade, auth_privado, bloqueios_auth
  to ffcmapp_cadastro_relato_portal_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid),
  cadastro.case_manager_atual(uuid) to ffcmapp_cadastro_relato_portal_owner;

-- Grants executados pelos donos de origem, inclusive no migrador sem SUPERUSER.
select set_config('ffcmapp.relato_portal_migrador', current_user, true);
do $$
declare
  dono text;
  temporarios text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner','ffcmapp_sessao_familiar_owner',
    'ffcmapp_atestado_verificador_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true', dono, current_user);
      temporarios := array_append(temporarios, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.relato_portal_owners_temporarios', temporarios::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_cadastro_relato_portal_owner;
select set_config('role', current_setting('ffcmapp.relato_portal_migrador'), true);
set local role ffcmapp_sessao_familiar_owner;
grant execute on function api.consultar_sessao_familiar_nativa(uuid) to ffcmapp_cadastro_relato_portal_owner;
select set_config('role', current_setting('ffcmapp.relato_portal_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_cadastro_relato_portal_owner;
select set_config('role', current_setting('ffcmapp.relato_portal_migrador'), true);

grant select, insert, update (versao,comando_salvar,conteudo,recebido_em)
  on cadastro.cadastro_relato_portal_rascunho to ffcmapp_cadastro_relato_portal_owner;
grant select, insert on cadastro.cadastro_relato_portal_original to ffcmapp_cadastro_relato_portal_owner;
grant select (paciente_id,usuario_id,revogada_em), update (revogada_em) on cadastro.acesso_paciente
  to ffcmapp_cadastro_relato_portal_owner;
grant select (id), update (versao) on cadastro.paciente to ffcmapp_cadastro_relato_portal_owner;
grant select (chave,valor) on identidade.configuracao_sistema to ffcmapp_cadastro_relato_portal_owner;
grant insert (id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
  on auditoria.evento to ffcmapp_cadastro_relato_portal_owner;

create policy relato_portal_vinculo on cadastro.acesso_paciente for select
  to ffcmapp_cadastro_relato_portal_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy relato_portal_vinculo_trava on cadastro.acesso_paciente for update
  to ffcmapp_cadastro_relato_portal_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);
create policy relato_portal_paciente on cadastro.paciente for select
  to ffcmapp_cadastro_relato_portal_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id));
create policy relato_portal_paciente_trava on cadastro.paciente for update
  to ffcmapp_cadastro_relato_portal_owner using (true) with check (false);
create policy relato_portal_interruptores on identidade.configuracao_sistema for select
  to ffcmapp_cadastro_relato_portal_owner using (chave in ('ffcm.portal_familia.ativo','ffcm.anamnese.ativa'));

create policy relato_portal_rascunho on cadastro.cadastro_relato_portal_rascunho
  to ffcmapp_cadastro_relato_portal_owner
  using (autor_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = cadastro_relato_portal_rascunho.paciente_id))
  with check (autor_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = cadastro_relato_portal_rascunho.paciente_id));
create policy relato_portal_original_inserir on cadastro.cadastro_relato_portal_original for insert
  to ffcmapp_cadastro_relato_portal_owner
  with check (autor_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = cadastro_relato_portal_original.paciente_id));
create policy relato_portal_original_ler on cadastro.cadastro_relato_portal_original for select
  to ffcmapp_cadastro_relato_portal_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = cadastro_relato_portal_original.paciente_id)
    and exists (select 1 from cadastro.case_manager_atual(paciente_id) c
      where c.usuario_id = (select auth_privado.uid()) and c.papel = 'titular'));
create policy relato_portal_auditar on auditoria.evento for insert
  to ffcmapp_cadastro_relato_portal_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'cadastro_relato_portal'
    and acao in ('cadastro_relato_portal.consultar','cadastro_relato_portal.salvar',
      'cadastro_relato_portal.enviar','cadastro_relato_portal.ler_original'));

set local role ffcmapp_cadastro_relato_portal_owner;
create function api.cadastro_relato_portal(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  acao text := entrada->>'acao';
  ator uuid := auth_privado.uid();
  sessao_id text := auth_privado.jwt()->>'session_id';
  sessao jsonb;
  req uuid;
  paciente uuid;
  alvo uuid;
  salvar_id uuid;
  esperada integer;
  emitido timestamptz;
  expira timestamptz;
  conteudo jsonb;
  rascunho record;
  resposta jsonb;
  codigo text;
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('consultar','salvar','enviar','ler_original')
    or pg_column_size(p_transporte) > 100000 then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  emitido := (atestado->>'emitido_em')::timestamptz;
  expira := (atestado->>'expira_em')::timestamptz;
  req := (entrada->>'request_id')::uuid;
  if not coalesce(atestado->>'operacao' = 'cadastro_relato_portal.' || acao
    and atestado->>'usuario_id' = ator::text and atestado->>'session_id' = sessao_id
    and atestado->>'request_id' = req::text
    and emitido <= clock_timestamp() and expira > clock_timestamp()
    and expira - emitido between interval '0 seconds' and interval '30 seconds'
    and identidade.verificar_assinatura_atestado(
      p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos',
      entrada-'atestado', atestado-'mac', atestado->>'mac'
    ), false) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  paciente := (entrada->>'paciente_id')::uuid;
  alvo := (entrada->>'id')::uuid;
  salvar_id := (entrada->>'comando_id')::uuid;
  esperada := (entrada->>'versao_esperada')::integer;
  conteudo := entrada->'conteudo';
  if paciente is null or (acao = 'ler_original' and alvo is null)
    or (acao = 'salvar' and (alvo is null or salvar_id is null or esperada is null or esperada < 0
      or esperada >= 2147483647 or jsonb_typeof(conteudo) is distinct from 'object'))
    or (acao = 'enviar' and (alvo is null or esperada is null or esperada < 1
      or (conteudo is not null and jsonb_typeof(conteudo) is distinct from 'object'))) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if bloqueios_auth.travar(ator,sessao_id::uuid) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  <<autorizar>>
  begin
    if not exists (select 1 from identidade.configuracao_sistema
      where chave = case when acao = 'ler_original' then 'ffcm.anamnese.ativa'
        else 'ffcm.portal_familia.ativo' end and valor = 'true'::jsonb) then
      codigo := 'nao_encontrado';
      exit autorizar;
    end if;
    sessao := case when acao = 'ler_original' then api.consultar_sessao_nativa(req)
      else api.consultar_sessao_familiar_nativa(req) end;
    if sessao->>'session_id' is distinct from sessao_id
      or sessao#>>'{usuario,id}' is distinct from ator::text
      or sessao#>>'{usuario,ativo}' is distinct from 'true' then
      codigo := 'nao_autenticado';
      exit autorizar;
    end if;
    if sessao#>>'{usuario,perfil}' is distinct from
      (case when acao = 'ler_original' then 'profissional' else 'familia' end) then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    perform 1 from cadastro.acesso_paciente a where a.usuario_id = ator
      and a.paciente_id = paciente and a.revogada_em is null for share;
    if not found then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    if acao = 'ler_original' then
      perform 1 from cadastro.paciente p where p.id = paciente for share;
      if not found or not exists (select 1 from cadastro.case_manager_atual(paciente) c
        where c.usuario_id = ator and c.papel = 'titular') then
        codigo := 'sem_permissao';
      end if;
    end if;
  end autorizar;

  if codigo is null and acao = 'ler_original' then
    select jsonb_build_object('id',o.id,'paciente_id',o.paciente_id,'autor_id',o.autor_id,
      'recebido_em',o.recebido_em,'origem','portal','versao',1,'conteudo',o.conteudo)
      into resposta from cadastro.cadastro_relato_portal_original o
      where o.id = alvo and o.paciente_id = paciente;
    if not found then codigo := 'nao_encontrado'; end if;
  elsif codigo is null then
    -- A restrição única arbitra a primeira criação; FOR UPDATE serializa revisões e envio.
    if acao = 'salvar' and esperada = 0 then
      insert into cadastro.cadastro_relato_portal_rascunho(id,paciente_id,autor_id,versao,comando_salvar,conteudo)
        values(alvo,paciente,ator,1,salvar_id,entrada->'conteudo') on conflict (paciente_id,autor_id) do nothing;
    end if;
    if acao = 'consultar' then
      select r.* into rascunho from cadastro.cadastro_relato_portal_rascunho r
        where r.paciente_id = paciente and r.autor_id = ator;
    else
      select r.* into rascunho from cadastro.cadastro_relato_portal_rascunho r
        where r.paciente_id = paciente and r.autor_id = ator for update;
    end if;

    if acao = 'salvar' then
      if rascunho.id is null or (esperada > 0 and rascunho.id is distinct from alvo)
        or rascunho.recebido_em is not null then
        codigo := 'conflito_versao';
      elsif rascunho.comando_salvar = salvar_id then
        if rascunho.versao <> esperada + 1 then codigo := 'conflito_idempotencia'; end if;
      elsif rascunho.versao <> esperada then
        codigo := 'conflito_versao';
      else
        update cadastro.cadastro_relato_portal_rascunho r
          set versao = r.versao + 1, comando_salvar = salvar_id, conteudo = entrada->'conteudo'
          where r.id = alvo returning r.* into rascunho;
      end if;
    elsif acao = 'enviar' then
      if rascunho.id is distinct from alvo or rascunho.versao is distinct from esperada then
        codigo := 'conflito_versao';
      elsif rascunho.recebido_em is null then
        if conteudo is null then
          codigo := 'conflito_versao';
        else
          update cadastro.cadastro_relato_portal_rascunho r set recebido_em = clock_timestamp(), conteudo = null
            where r.id = alvo returning r.* into rascunho;
          insert into cadastro.cadastro_relato_portal_original(id,paciente_id,autor_id,recebido_em,conteudo)
            values(alvo,paciente,ator,rascunho.recebido_em,entrada->'conteudo');
        end if;
      end if;
    end if;

    if codigo is null then
      if rascunho.id is null then
        resposta := jsonb_build_object('estado','inicial','paciente_id',paciente);
      elsif rascunho.recebido_em is not null then
        resposta := jsonb_build_object('estado','enviado','paciente_id',paciente,
          'recibo',jsonb_build_object('id',rascunho.id,'recebido_em',rascunho.recebido_em));
      else
        resposta := jsonb_build_object('estado','rascunho','paciente_id',paciente,
          'revisao',jsonb_build_object('id',rascunho.id,'versao',rascunho.versao),
          'conteudo',rascunho.conteudo);
      end if;
    end if;
  end if;

  if sessao#>>'{usuario,id}' = ator::text then
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
      values(gen_random_uuid(),ator,'cadastro_relato_portal.' || acao,'cadastro_relato_portal',
        case when codigo is null then coalesce(alvo,paciente) end,
        case when codigo is null then paciente end,
        case when codigo is null then 'permitido' else 'negado' end,req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return case when codigo is null then resposta else jsonb_build_object('erro',jsonb_build_object('codigo',codigo)) end;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
  or numeric_value_out_of_range then
  return '{"erro":{"codigo":"entrada_invalida"}}';
end $$;

revoke all on function api.cadastro_relato_portal(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.cadastro_relato_portal(jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.relato_portal_migrador'), true);
revoke create on schema api from ffcmapp_cadastro_relato_portal_owner;
revoke ffcmapp_cadastro_relato_portal_owner from current_user;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.relato_portal_owners_temporarios')::text[] loop
    execute format('revoke %I from %I', dono, current_user);
  end loop;
end $$;
