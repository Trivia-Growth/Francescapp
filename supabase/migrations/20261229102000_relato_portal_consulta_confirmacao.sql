-- Item 146: consultar o vínculo e o rascunho da primeira confirmação sem renovar a retenção.
-- A RPC existente recusa sem atestado da Edge para a ação exata.
begin;
set local lock_timeout = '5s';

do $$
declare
  dono constant text := 'ffcmapp_cadastro_relato_portal_owner';
  migrador constant text := current_user;
  tinha_set boolean := pg_has_role(migrador, dono, 'SET');
  tinha_create boolean := has_schema_privilege(dono, 'api', 'CREATE');
  metadados jsonb;
begin
  select to_jsonb(p) - 'prosrc' into strict metadados
    from pg_proc p where p.oid = 'api.cadastro_relato_portal(jsonb)'::regprocedure
      and p.proowner = dono::regrole and p.prosecdef;
  perform set_config('ffcmapp.relato_confirmacao_rpc', metadados::text, true);
  perform set_config('ffcmapp.relato_confirmacao_migrador', migrador, true);
  perform set_config('ffcmapp.relato_confirmacao_set', tinha_set::text, true);
  perform set_config('ffcmapp.relato_confirmacao_create', tinha_create::text, true);

  -- Permissões de manutenção temporárias e confinadas a esta transação.
  if not tinha_set then
    if exists (select 1 from pg_auth_members
      where roleid = dono::regrole and member = migrador::regrole and grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
  end if;
  if not tinha_create then
    grant create on schema api to ffcmapp_cadastro_relato_portal_owner;
  end if;
end $$;

alter policy relato_portal_auditar on auditoria.evento
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'cadastro_relato_portal'
    and acao in ('cadastro_relato_portal.consultar','cadastro_relato_portal.salvar',
      'cadastro_relato_portal.enviar','cadastro_relato_portal.ler_original',
      'cadastro_relato_portal.consultar_confirmacao'));

set local role ffcmapp_cadastro_relato_portal_owner;
create or replace function api.cadastro_relato_portal(p_transporte jsonb)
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
  vinculo uuid;
  vinculo_esperado uuid;
  objeto_auditado uuid;
  esperada integer;
  emitido timestamptz;
  expira timestamptz;
  conteudo jsonb;
  rascunho record;
  resposta jsonb;
  codigo text;
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('consultar','consultar_confirmacao','salvar','enviar','ler_original')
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
  vinculo_esperado := (entrada->>'vinculo_id')::uuid;
  esperada := (entrada->>'versao_esperada')::integer;
  conteudo := entrada->'conteudo';
  if paciente is null or (acao in ('salvar','enviar') and vinculo_esperado is null)
    or (acao = 'ler_original' and alvo is null)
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
    -- A família só alcança o rascunho com a retenção ligada (intertravamento com o expurgo).
    if not exists (select 1 from identidade.configuracao_sistema
      where chave = case when acao = 'ler_original' then 'ffcm.anamnese.ativa'
        else 'ffcm.portal_familia.ativo' end and valor = 'true'::jsonb)
      or (acao <> 'ler_original' and not exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.cadastro_relato_portal.retencao_ativa' and valor = 'true'::jsonb)) then
      codigo := 'nao_encontrado';
      exit autorizar;
    end if;
    -- Família com sessão dedicada (senha) ou conta gerenciada com perfil família, como nas
    -- demais rotas do Portal. O perfil e o vínculo vigente continuam conferidos abaixo.
    sessao := case when acao = 'ler_original' then api.consultar_sessao_nativa(req)
      else coalesce(api.consultar_sessao_familiar_nativa(req), api.consultar_sessao_nativa(req)) end;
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
    -- Auth → paciente → vínculo, como na revogação e no contato de coordenação.
    if acao = 'ler_original' then
      perform 1 from cadastro.paciente p where p.id = paciente for share;
      if not found then
        codigo := 'sem_permissao';
        exit autorizar;
      end if;
    end if;
    select a.id into vinculo from cadastro.acesso_paciente a where a.usuario_id = ator
      and a.paciente_id = paciente and a.revogada_em is null for share;
    if not found or (acao in ('salvar','enviar') and vinculo_esperado is distinct from vinculo) then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    if acao = 'ler_original' and not exists (select 1 from cadastro.case_manager_atual(paciente) c
        where c.usuario_id = ator and c.papel = 'titular') then
      codigo := 'sem_permissao';
    end if;
  end autorizar;

  if codigo is null and acao = 'ler_original' then
    select jsonb_build_object('id',o.id,'paciente_id',o.paciente_id,'autor_id',o.autor_id,
      'vinculo_id',o.vinculo_id,'rascunho_versao',o.rascunho_versao,
      'recebido_em',o.recebido_em,'origem','portal','versao',1,'conteudo',o.conteudo)
      into resposta from cadastro.cadastro_relato_portal_original o
      where o.id = alvo and o.paciente_id = paciente;
    if found then objeto_auditado := alvo; else codigo := 'nao_encontrado'; end if;
  elsif codigo is null then
    -- A restrição única arbitra a primeira criação; FOR UPDATE serializa revisões e envio.
    if acao = 'salvar' and esperada = 0 then
      insert into cadastro.cadastro_relato_portal_rascunho(id,paciente_id,autor_id,vinculo_id,versao,comando_salvar,conteudo)
        values(alvo,paciente,ator,vinculo,1,salvar_id,entrada->'conteudo') on conflict do nothing;
    end if;
    if acao in ('consultar','consultar_confirmacao') then
      select r.* into rascunho from cadastro.cadastro_relato_portal_rascunho r
        where r.paciente_id = paciente and r.autor_id = ator and r.vinculo_id = vinculo;
      -- Só a consulta comum conta como uso. A Edge ainda vai validar a prova da confirmação.
      if acao = 'consultar' and rascunho.id is not null and rascunho.recebido_em is null then
        update cadastro.cadastro_relato_portal_rascunho r set usado_em = clock_timestamp()
          where r.id = rascunho.id;
      end if;
    else
      select r.* into rascunho from cadastro.cadastro_relato_portal_rascunho r
        where r.paciente_id = paciente and r.autor_id = ator and r.vinculo_id = vinculo for update;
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
          set versao = r.versao + 1, comando_salvar = salvar_id, conteudo = entrada->'conteudo',
            usado_em = clock_timestamp()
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
          insert into cadastro.cadastro_relato_portal_original(id,paciente_id,autor_id,vinculo_id,rascunho_versao,recebido_em,conteudo)
            values(alvo,paciente,ator,vinculo,rascunho.versao,rascunho.recebido_em,entrada->'conteudo');
        end if;
      end if;
    end if;

    if codigo is null then
      objeto_auditado := rascunho.id;
      if rascunho.id is null then
        resposta := jsonb_build_object('estado','inicial','paciente_id',paciente,'vinculo_id',vinculo);
      elsif rascunho.recebido_em is not null then
        resposta := jsonb_build_object('estado','enviado','paciente_id',paciente,'vinculo_id',vinculo,
          'recibo',jsonb_build_object('id',rascunho.id,'recebido_em',rascunho.recebido_em));
      else
        resposta := jsonb_build_object('estado','rascunho','paciente_id',paciente,'vinculo_id',vinculo,
          'revisao',jsonb_build_object('id',rascunho.id,'versao',rascunho.versao),
          'conteudo',rascunho.conteudo);
      end if;
    end if;
  end if;

  if sessao#>>'{usuario,id}' = ator::text then
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
      values(gen_random_uuid(),ator,'cadastro_relato_portal.' || acao,'cadastro_relato_portal',
        case when codigo is null then objeto_auditado end,
        case when codigo is null then paciente end,
        case when codigo is null then 'permitido' else 'negado' end,req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return case when codigo is null then resposta else jsonb_build_object('erro',jsonb_build_object('codigo',codigo)) end;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
  or numeric_value_out_of_range then
  return '{"erro":{"codigo":"entrada_invalida"}}';
end $$;

select set_config('role', current_setting('ffcmapp.relato_confirmacao_migrador'), true);

do $$
declare
  dono constant text := 'ffcmapp_cadastro_relato_portal_owner';
  migrador constant text := current_user;
  tinha_set constant boolean := current_setting('ffcmapp.relato_confirmacao_set')::boolean;
  tinha_create constant boolean := current_setting('ffcmapp.relato_confirmacao_create')::boolean;
  metadados jsonb;
begin
  if not tinha_create then
    revoke create on schema api from ffcmapp_cadastro_relato_portal_owner;
  end if;
  if not tinha_set then
    execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
  end if;

  select to_jsonb(p) - 'prosrc' into strict metadados
    from pg_proc p where p.oid = 'api.cadastro_relato_portal(jsonb)'::regprocedure;
  if metadados is distinct from current_setting('ffcmapp.relato_confirmacao_rpc')::jsonb
    or pg_has_role(migrador, dono, 'SET') is distinct from tinha_set
    or has_schema_privilege(dono, 'api', 'CREATE') is distinct from tinha_create then
    raise exception 'CATALOGO_RELATO_PORTAL_CONSULTA_CONFIRMACAO_INVALIDO';
  end if;
end $$;

commit;
