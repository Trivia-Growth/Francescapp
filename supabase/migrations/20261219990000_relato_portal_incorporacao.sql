-- Jornada #59, 2B · o CM incorpora o relato da família à Anamnese (decisão do dono de 14/12/2026).
--
-- Desenho aprovado (reports/francescapp-2b-2c/desenho.md, D2B-1 a D2B-4):
--   - O CM titular com vínculo, ou a Administradora ativa (alcance do item 113), lista os relatos
--     enviados pelo Portal (sem conteúdo), lê um deles e o incorpora à Anamnese, na seção
--     "Relato da família durante o caso", como uma entrada nova e datada. Várias incorporações
--     anexam; o texto vai íntegro (o CM edita depois pelo fluxo normal da Anamnese).
--   - A Edge decifra o original (domínio AAD da 2A), monta a nova versão da Anamnese com a
--     referência imutável do original (`origem_portal`) e cifra com o AAD da Anamnese. Esta RPC
--     grava a marca de incorporação e chama `api.anamnese_privada` NA MESMA transação; se a
--     Anamnese recusar, as duas coisas são desfeitas juntas.
--   - Idempotência: a chave primária `relato_id` da incorporação; um relato já incorporado
--     não gera outra versão. O original nunca é alterado nem apagado (gatilho novo).
--   - Auditoria sem conteúdo; a versão nova aparece no histórico da Anamnese.
--
-- Interruptores: a entrada da Edge é a mesma da 2A (`FFCM_CADASTRO_RELATO_PORTAL_ATIVADO`, desligada)
-- e a Anamnese precisa de `ffcm.anamnese.ativa`. A retenção do rascunho da 2A não se aplica aqui.
--
-- Publicação: migration, depois Edge, depois site. A entrada da Edge é a mesma da 2A (já ligada
-- em produção), então publicar a Edge ativa a 2B (decisão da coordenação de 14/12/2026).
--
-- Reversão completa e ensaiada: supabase/drafts/20261219990000_relato_portal_incorporacao_rollback.sql
-- (a prova `relato_portal_incorporacao_reversao_producao.sql` reverte e reaplica duas vezes). Ela
-- recusa rodar se houver incorporação gravada, salvo descarte explícito; preserva os originais, as
-- versões da Anamnese e a auditoria; remove tudo o que esta migration criou.
begin;
set local lock_timeout = '5s';
set local createrole_self_grant = '';
-- Reaplicar sobre uma aplicação existente aborta sem mudar nada: reverta antes.
do $$
begin
  if to_regclass('cadastro.relato_portal_incorporacao') is not null
    or to_regprocedure('api.relato_portal_cm(jsonb)') is not null
    or to_regprocedure('cadastro.impedir_alteracao_relato_portal_original()') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_relato_portal_cm_owner') then
    raise exception 'RELATO_PORTAL_INCORPORACAO_JA_APLICADA: reverta antes com supabase/drafts/20261219990000_relato_portal_incorporacao_rollback.sql';
  end if;
end $$;

-- O original enviado pela família é registro do caso: nem a aplicação nem a incorporação o mudam.
create function cadastro.impedir_alteracao_relato_portal_original() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'O relato enviado pela família é imutável';
end $$;
revoke all on function cadastro.impedir_alteracao_relato_portal_original() from public, anon, authenticated, service_role;
create trigger cadastro_relato_portal_original_imutavel
  before update or delete on cadastro.cadastro_relato_portal_original
  for each row execute function cadastro.impedir_alteracao_relato_portal_original();

create table cadastro.relato_portal_incorporacao (
  relato_id uuid primary key references cadastro.cadastro_relato_portal_original(id),
  paciente_id uuid not null references cadastro.paciente(id),
  anamnese_versao integer not null check (anamnese_versao > 0),
  incorporado_por uuid not null references public.usuario(id),
  incorporado_em timestamptz not null default clock_timestamp(),
  request_id uuid not null
);
create index relato_portal_incorporacao_paciente_idx on cadastro.relato_portal_incorporacao (paciente_id);
alter table cadastro.relato_portal_incorporacao enable row level security;
alter table cadastro.relato_portal_incorporacao force row level security;
revoke all on cadastro.relato_portal_incorporacao from public, anon, authenticated, service_role;

create function cadastro.impedir_alteracao_relato_portal_incorporacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'A incorporação de relato do Portal é imutável';
end $$;
revoke all on function cadastro.impedir_alteracao_relato_portal_incorporacao() from public, anon, authenticated, service_role;
create trigger relato_portal_incorporacao_imutavel
  before update or delete on cadastro.relato_portal_incorporacao
  for each row execute function cadastro.impedir_alteracao_relato_portal_incorporacao();

create role ffcmapp_relato_portal_cm_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_relato_portal_cm_owner to current_user with inherit false, set true granted by current_user;
grant usage, create on schema api to ffcmapp_relato_portal_cm_owner;
grant usage on schema cadastro, auditoria, identidade, auth_privado, bloqueios_auth
  to ffcmapp_relato_portal_cm_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid),
  cadastro.case_manager_atual(uuid), cadastro.gere_caso(uuid,uuid), cadastro.alcance_edicao_caso(uuid,uuid)
  to ffcmapp_relato_portal_cm_owner;

-- Os papéis de origem concedem EXECUTE e conservam as filiações preexistentes (padrão A1/A2 da 2A).
do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  for alvo in select * from (values
      ('ffcmapp_auth_nativo_owner', 'api.consultar_sessao_nativa(uuid)'),
      ('ffcmapp_atestado_verificador_owner', 'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)'),
      ('ffcmapp_anamnese_owner', 'api.anamnese_privada(jsonb)')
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
    execute format('grant execute on function %s to ffcmapp_relato_portal_cm_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'FILIACAO_TEMPORARIA_RELATO_PORTAL_CM';
      end if;
    end if;
  end loop;
end $$;

grant select (id, paciente_id, autor_id, vinculo_id, rascunho_versao, recebido_em, conteudo)
  on cadastro.cadastro_relato_portal_original to ffcmapp_relato_portal_cm_owner;
grant select, insert on cadastro.relato_portal_incorporacao to ffcmapp_relato_portal_cm_owner;
grant select (id), update (versao) on cadastro.paciente to ffcmapp_relato_portal_cm_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_relato_portal_cm_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
  on auditoria.evento to ffcmapp_relato_portal_cm_owner;

-- Camada de banco além da RPC: só quem gere o caso alcança paciente, original e incorporação.
create policy relato_portal_cm_paciente on cadastro.paciente for select
  to ffcmapp_relato_portal_cm_owner using (cadastro.gere_caso((select auth_privado.uid()), id));
create policy relato_portal_cm_paciente_trava on cadastro.paciente for update
  to ffcmapp_relato_portal_cm_owner using (cadastro.gere_caso((select auth_privado.uid()), id)) with check (false);
create policy relato_portal_cm_original on cadastro.cadastro_relato_portal_original for select
  to ffcmapp_relato_portal_cm_owner using (cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy relato_portal_cm_incorporacao_ler on cadastro.relato_portal_incorporacao for select
  to ffcmapp_relato_portal_cm_owner using (cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy relato_portal_cm_incorporacao_gravar on cadastro.relato_portal_incorporacao for insert
  to ffcmapp_relato_portal_cm_owner
  with check (incorporado_por = (select auth_privado.uid())
    and cadastro.gere_caso((select auth_privado.uid()), paciente_id)
    and exists (select 1 from cadastro.cadastro_relato_portal_original o
      where o.id = relato_portal_incorporacao.relato_id and o.paciente_id = relato_portal_incorporacao.paciente_id));
create policy relato_portal_cm_interruptor on identidade.configuracao_sistema for select
  to ffcmapp_relato_portal_cm_owner using (chave = 'ffcm.anamnese.ativa');
create policy relato_portal_cm_auditar on auditoria.evento for insert
  to ffcmapp_relato_portal_cm_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'cadastro_relato_portal'
    and acao in ('relato_portal_cm.listar', 'relato_portal_cm.ler', 'relato_portal_cm.incorporar'));

set local role ffcmapp_relato_portal_cm_owner;
create function api.relato_portal_cm(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  acao text := entrada->>'acao';
  ator uuid := auth_privado.uid();
  sessao_id text := auth_privado.jwt()->>'session_id';
  sessao jsonb;
  perfil text;
  alcance text;
  req uuid;
  paciente uuid;
  alvo uuid;
  emitido timestamptz;
  expira timestamptz;
  nova_versao integer;
  anamnese jsonb;
  objeto_auditado uuid;
  resposta jsonb;
  codigo text;
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('listar', 'ler', 'incorporar')
    or jsonb_typeof(entrada) is distinct from 'object'
    or pg_column_size(p_transporte) > 120000 then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  emitido := (atestado->>'emitido_em')::timestamptz;
  expira := (atestado->>'expira_em')::timestamptz;
  req := (entrada->>'request_id')::uuid;
  if not coalesce(atestado->>'operacao' = 'relato_portal_cm.' || acao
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
  alvo := (entrada->>'id')::uuid;
  nova_versao := (entrada#>>'{anamnese,entrada,versao_esperada}')::integer + 1;
  if entrada - (array['request_id', 'paciente_id', 'acao', 'atestado'] || case acao
      when 'ler' then array['id'] when 'incorporar' then array['id', 'anamnese'] else array[]::text[] end) <> '{}'::jsonb
    or paciente is null or (acao <> 'listar' and alvo is null)
    -- A gravação da Anamnese chega atestada pela Edge, para este caso e só como gravação.
    or (acao = 'incorporar' and (jsonb_typeof(entrada->'anamnese') is distinct from 'object'
      or entrada#>>'{anamnese,entrada,paciente_id}' is distinct from paciente::text
      or entrada#>>'{anamnese,entrada,atestado,operacao}' is distinct from 'api.gravar_anamnese'
      or nova_versao is null or nova_versao < 1)) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if bloqueios_auth.travar(ator, sessao_id::uuid) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  <<autorizar>>
  begin
    if not exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.anamnese.ativa' and valor = 'true'::jsonb) then
      codigo := 'nao_encontrado';
      exit autorizar;
    end if;
    sessao := api.consultar_sessao_nativa(req);
    if sessao->>'session_id' is distinct from sessao_id
      or sessao#>>'{usuario,id}' is distinct from ator::text
      or sessao#>>'{usuario,ativo}' is distinct from 'true' then
      codigo := 'nao_autenticado';
      exit autorizar;
    end if;
    perfil := sessao#>>'{usuario,perfil}';
    if coalesce(perfil, '') not in ('profissional', 'administrador') then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    -- Auth → paciente → vínculo (o alcance trava o vínculo), como na Anamnese e na revogação.
    if acao = 'incorporar' then
      perform 1 from cadastro.paciente p where p.id = paciente for update;
    else
      perform 1 from cadastro.paciente p where p.id = paciente for share;
    end if;
    if not found then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    alcance := cadastro.alcance_edicao_caso(ator, paciente);
    -- CM titular com vínculo vigente, ou Administradora ativa (com ou sem vínculo).
    if not ((perfil = 'administrador' and alcance is not null)
      or (perfil = 'profissional' and alcance = 'vinculo' and exists (
        select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator and c.papel = 'titular'))) then
      codigo := 'sem_permissao';
    end if;
  end autorizar;

  if codigo is null and acao = 'listar' then
    select jsonb_build_object('itens', coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'autor_id', o.autor_id, 'recebido_em', o.recebido_em,
        'incorporacao', case when i.relato_id is null then null else jsonb_build_object(
          'anamnese_versao', i.anamnese_versao, 'incorporado_em', i.incorporado_em) end)
        order by o.recebido_em desc, o.id desc), '[]'::jsonb))
      into resposta
      from (select x.id, x.autor_id, x.recebido_em from cadastro.cadastro_relato_portal_original x
        where x.paciente_id = paciente order by x.recebido_em desc, x.id desc limit 50) o
      left join cadastro.relato_portal_incorporacao i on i.relato_id = o.id;
  elsif codigo is null and acao = 'ler' then
    select jsonb_build_object('id', o.id, 'paciente_id', o.paciente_id, 'autor_id', o.autor_id,
        'vinculo_id', o.vinculo_id, 'rascunho_versao', o.rascunho_versao, 'recebido_em', o.recebido_em,
        'origem', 'portal', 'versao', 1, 'conteudo', o.conteudo,
        'incorporacao', (select jsonb_build_object('anamnese_versao', i.anamnese_versao,
            'incorporado_em', i.incorporado_em)
          from cadastro.relato_portal_incorporacao i where i.relato_id = o.id))
      into resposta from cadastro.cadastro_relato_portal_original o
      where o.id = alvo and o.paciente_id = paciente;
    if resposta is null then codigo := 'nao_encontrado'; else objeto_auditado := alvo; end if;
  elsif codigo is null then
    if not exists (select 1 from cadastro.cadastro_relato_portal_original o
        where o.id = alvo and o.paciente_id = paciente) then
      codigo := 'nao_encontrado';
    elsif exists (select 1 from cadastro.relato_portal_incorporacao i where i.relato_id = alvo) then
      -- Já incorporado (inclusive replay depois do commit): nenhuma versão nova. A Edge relê.
      codigo := 'conflito_versao';
    else
      -- A marca e a versão da Anamnese andam juntas: se a Anamnese recusar, as duas saem.
      begin
        insert into cadastro.relato_portal_incorporacao(relato_id, paciente_id, anamnese_versao,
            incorporado_por, request_id)
          values (alvo, paciente, nova_versao, ator, req);
        anamnese := api.anamnese_privada(entrada->'anamnese');
        if anamnese->>'ok' is distinct from 'true' or anamnese->>'repeticao' is distinct from 'false'
          or (anamnese#>>'{dados,versao}')::integer is distinct from nova_versao then
          raise exception using errcode = 'P0001', message = 'RELATO_PORTAL_INCORPORACAO_RECUSADA';
        end if;
        resposta := anamnese;
        objeto_auditado := alvo;
      exception
        when raise_exception then
          if sqlerrm is distinct from 'RELATO_PORTAL_INCORPORACAO_RECUSADA' then raise; end if;
          -- Só a disputa de versão convida a tentar de novo; o resto é recusa definitiva.
          codigo := case
            when anamnese#>>'{erro,codigo}' = 'conflito' or anamnese->>'ok' = 'true' then 'conflito_versao'
            when anamnese#>>'{erro,codigo}' = 'sem_permissao' then 'sem_permissao'
            when anamnese#>>'{erro,codigo}' = 'conflito_idempotencia' then 'conflito_idempotencia'
            else 'servico_indisponivel' end;
        when unique_violation then
          codigo := 'conflito_versao';
        -- Gravação da Anamnese malformada: recusa definitiva, sem marca.
        when invalid_parameter_value then
          codigo := 'entrada_invalida';
      end;
    end if;
  end if;

  if sessao#>>'{usuario,id}' = ator::text then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'relato_portal_cm.' || acao, 'cadastro_relato_portal',
        case when codigo is null then objeto_auditado end,
        case when codigo is null then paciente end,
        case when codigo is null then 'permitido' else 'negado' end, req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return case when codigo is null then resposta else jsonb_build_object('erro', jsonb_build_object('codigo', codigo)) end;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
  or numeric_value_out_of_range then
  return '{"erro":{"codigo":"entrada_invalida"}}';
end $$;

revoke all on function api.relato_portal_cm(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.relato_portal_cm(jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_relato_portal_cm_owner;
revoke ffcmapp_relato_portal_cm_owner from current_user granted by current_user;

-- Pós-condições de catálogo (padrão da 2A).
do $$
declare dono regrole := 'ffcmapp_relato_portal_cm_owner'::regrole;
begin
  if not exists (select 1 from pg_proc where oid = 'api.relato_portal_cm(jsonb)'::regprocedure
      and proowner = dono and prosecdef and proconfig @> array['search_path=""', 'row_security=on'])
    or exists (select 1 from pg_roles where oid = dono and (rolbypassrls or rolsuper or rolcanlogin))
    or exists (select 1 from pg_auth_members where roleid = dono and (grantor = current_user::regrole
      or set_option or inherit_option))
    or (not (select rolsuper from pg_roles where rolname = current_user)
      and (pg_has_role(current_user, dono, 'SET') or pg_has_role(current_user, dono, 'USAGE')))
    or has_schema_privilege(dono, 'api', 'CREATE')
    or has_table_privilege(dono, 'cadastro.cadastro_relato_portal_original', 'INSERT,UPDATE,DELETE')
    or has_table_privilege(dono, 'cadastro.relato_portal_incorporacao', 'UPDATE,DELETE')
    or has_table_privilege(dono, 'cadastro.cadastro_relato_portal_rascunho', 'SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon', 'api.relato_portal_cm(jsonb)', 'EXECUTE')
    or not exists (select 1 from pg_class where oid = 'cadastro.relato_portal_incorporacao'::regclass
      and relrowsecurity and relforcerowsecurity)
    or not exists (select 1 from pg_trigger where tgrelid = 'cadastro.cadastro_relato_portal_original'::regclass
      and tgname = 'cadastro_relato_portal_original_imutavel') then
    raise exception 'CATALOGO_RELATO_PORTAL_CM_INVALIDO';
  end if;
end $$;
commit;
