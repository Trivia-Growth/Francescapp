begin;
set local lock_timeout = '5s';

create table cadastro.pre_anamnese_link (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente(id),
  emitido_por uuid not null references public.usuario(id),
  destinatario text not null default 'familia' check (destinatario in ('familia','paciente')),
  emitido_em timestamptz not null,
  expira_em timestamptz not null check (expira_em > emitido_em),
  token_digest text not null unique check (token_digest ~ '^[0-9a-f]{64}$'),
  revogado_em timestamptz,
  recebido_em timestamptz,
  relato_cifrado jsonb,
  campos_revisados text[] not null default '{}',
  check ((recebido_em is null) = (relato_cifrado is null)),
  check (num_nonnulls(revogado_em, recebido_em) <= 1),
  check (relato_cifrado is null or (
    jsonb_typeof(relato_cifrado) = 'object'
    and relato_cifrado - array['formato','key_id','nonce','ciphertext','tag'] = '{}'::jsonb
    and relato_cifrado->>'formato' = '1'
    and relato_cifrado->>'key_id' ~ '^[a-zA-Z0-9_-]{1,128}$'
    and relato_cifrado->>'nonce' ~ '^[a-zA-Z0-9_-]{16}$'
    and length(relato_cifrado->>'ciphertext') between 1 and 32768
    and relato_cifrado->>'ciphertext' ~ '^[a-zA-Z0-9_-]+$'
    and relato_cifrado->>'tag' ~ '^[a-zA-Z0-9_-]{22}$'
  ) is true)
);
create index pre_anamnese_caso_emissao on cadastro.pre_anamnese_link (paciente_id, emitido_em desc, id desc);
create index pre_anamnese_link_emissor on cadastro.pre_anamnese_link (emitido_por);

-- Teto complementar ao limite por IP do proxy. Uma linha, sem armazenar IP ou digest de tentativa.
create table operacao.pre_anamnese_limite (
  id boolean primary key check (id),
  janela timestamptz not null,
  tentativas integer not null check (tentativas between 0 and 120)
);
insert into operacao.pre_anamnese_limite values (true, '-infinity', 0);

alter table cadastro.pre_anamnese_link enable row level security;
alter table cadastro.pre_anamnese_link force row level security;
alter table operacao.pre_anamnese_limite enable row level security;
alter table operacao.pre_anamnese_limite force row level security;
revoke all on cadastro.pre_anamnese_link, operacao.pre_anamnese_limite from public, anon, authenticated, service_role;

create role ffcmapp_pre_anamnese_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_pre_anamnese_owner to current_user with inherit false, set true;
grant usage, create on schema api, operacao to ffcmapp_pre_anamnese_owner;
grant usage on schema cadastro, auditoria, identidade, auth_privado, bloqueios_auth
  to ffcmapp_pre_anamnese_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid),
  cadastro.case_manager_atual(uuid) to ffcmapp_pre_anamnese_owner;

-- Os papéis originais concedem somente EXECUTE, também com migrador sem SUPERUSER.
select set_config('ffcmapp.pre_anamnese_migrador', current_user, true);
do $$
declare dono text; temporarios text[] := '{}';
begin
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner',
    'ffcmapp_anamnese_owner'] loop
    if not pg_has_role(current_user, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true', dono, current_user);
      temporarios := array_append(temporarios, dono);
    end if;
  end loop;
  perform set_config('ffcmapp.pre_anamnese_owners_temporarios', temporarios::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_pre_anamnese_owner;
select set_config('role', current_setting('ffcmapp.pre_anamnese_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_pre_anamnese_owner;
select set_config('role', current_setting('ffcmapp.pre_anamnese_migrador'), true);
set local role ffcmapp_anamnese_owner;
grant execute on function api.anamnese_privada(jsonb) to ffcmapp_pre_anamnese_owner;
select set_config('role', current_setting('ffcmapp.pre_anamnese_migrador'), true);

grant select, insert (id,paciente_id,emitido_por,emitido_em,expira_em,token_digest,destinatario),
  update (revogado_em,recebido_em,relato_cifrado,campos_revisados)
  on cadastro.pre_anamnese_link to ffcmapp_pre_anamnese_owner;
grant select, update (janela,tentativas) on operacao.pre_anamnese_limite to ffcmapp_pre_anamnese_owner;
grant select (id,data_nascimento_cifrada), update (versao) on cadastro.paciente to ffcmapp_pre_anamnese_owner;
grant select (paciente_id,usuario_id,revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_pre_anamnese_owner;
grant insert (id,ator_usuario_id,operador_restrito,acao,tipo_objeto,objeto_id,paciente_id,resultado,request_id)
  on auditoria.evento to ffcmapp_pre_anamnese_owner;

create policy pre_anamnese_link_select on cadastro.pre_anamnese_link for select
  to ffcmapp_pre_anamnese_owner using (true);
create policy pre_anamnese_link_insert on cadastro.pre_anamnese_link for insert
  to ffcmapp_pre_anamnese_owner with check (emitido_por = (select auth_privado.uid()));
create policy pre_anamnese_link_update on cadastro.pre_anamnese_link for update
  to ffcmapp_pre_anamnese_owner using (true) with check (true);
create policy pre_anamnese_limite on operacao.pre_anamnese_limite for all
  to ffcmapp_pre_anamnese_owner using (true) with check (true);
create policy pre_anamnese_acesso on cadastro.acesso_paciente for select
  to ffcmapp_pre_anamnese_owner using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy pre_anamnese_acesso_trava on cadastro.acesso_paciente for update
  to ffcmapp_pre_anamnese_owner using (usuario_id = (select auth_privado.uid())) with check (false);
create policy pre_anamnese_paciente on cadastro.paciente for select to ffcmapp_pre_anamnese_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id));
create policy pre_anamnese_paciente_trava on cadastro.paciente for update
  to ffcmapp_pre_anamnese_owner using (true) with check (false);
create policy pre_anamnese_auditoria on auditoria.evento for insert to ffcmapp_pre_anamnese_owner
  with check (tipo_objeto = 'pre_anamnese' and
    ((ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null
      and acao in ('pre_anamnese.listar','pre_anamnese.ler','pre_anamnese.emitir',
        'pre_anamnese.consultar_nascimento','pre_anamnese.emitir_paciente',
        'pre_anamnese.revogar','pre_anamnese.revisar'))
     or (ator_usuario_id is null and (select auth_privado.uid()) is null
      and operador_restrito = 'pre_anamnese.link' and acao = 'pre_anamnese.enviar')));

set local role ffcmapp_pre_anamnese_owner;

create function operacao.pre_anamnese_atestada(p_transporte jsonb, p_acao text, p_ator uuid, p_sessao uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz := (atestado->>'emitido_em')::timestamptz;
  expira timestamptz := (atestado->>'expira_em')::timestamptz;
begin
  return coalesce(atestado->>'operacao' = p_acao
    and atestado->>'usuario_id' = p_ator::text and atestado->>'session_id' = p_sessao::text
    and atestado->>'request_id' = (entrada->>'request_id')::uuid::text
    and emitido <= clock_timestamp() and expira > clock_timestamp()
    and expira > emitido and expira - emitido <= interval '30 seconds'
    and identidade.verificar_assinatura_atestado(
      p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos',
      entrada-'atestado', atestado-'mac', atestado->>'mac'
    ), false);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  return false;
end $$;

create function operacao.pre_anamnese_publica(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  acao text := entrada->>'acao';
  link record;
  janela_atual timestamptz;
  tentativas_atuais integer;
  agora timestamptz;
  sem_link constant jsonb := '{"erro":{"codigo":"convite_indisponivel"}}';
  marcador constant uuid := '1f6509eb-b68f-49a1-aadf-14b72e2358f7';
begin
  if auth_privado.uid() is not null or acao is null or acao not in ('validar','enviar')
    or pg_column_size(p_transporte) > 65536 or not operacao.pre_anamnese_atestada(
      p_transporte, 'pre_anamnese.' || acao, marcador, marcador
    ) then
    return sem_link;
  end if;

  select janela, tentativas into strict janela_atual, tentativas_atuais
    from operacao.pre_anamnese_limite where id for update;
  agora := clock_timestamp();
  if janela_atual < date_trunc('minute', agora) then
    update operacao.pre_anamnese_limite set janela = date_trunc('minute', agora), tentativas = 1 where id;
  elsif tentativas_atuais >= 120 then
    return '{"erro":{"codigo":"limite_excedido"}}';
  else
    update operacao.pre_anamnese_limite set tentativas = tentativas + 1 where id;
  end if;

  if acao = 'validar' then
    select l.id, l.paciente_id, l.destinatario into link from cadastro.pre_anamnese_link l
      where l.token_digest = entrada->>'digest' and l.expira_em > clock_timestamp()
        and l.revogado_em is null and l.recebido_em is null;
    if not found then return sem_link; end if;
    -- Exclusivo da chamada atestada do servidor. A Edge só informa o modo do formulário.
    return jsonb_build_object('id', link.id, 'paciente_id', link.paciente_id,
      'destinatario', link.destinatario);
  end if;

  select l.id, l.paciente_id into link from cadastro.pre_anamnese_link l
    where l.token_digest = entrada->>'digest' and l.id::text = entrada->>'id'
      and l.paciente_id::text = entrada->>'paciente_id'
      and l.destinatario = entrada->>'destinatario'
      and l.revogado_em is null and l.recebido_em is null for update;
  if not found or jsonb_typeof(entrada->'relato_cifrado') is distinct from 'object' then return sem_link; end if;
  agora := clock_timestamp();
  update cadastro.pre_anamnese_link set recebido_em = agora, relato_cifrado = entrada->'relato_cifrado'
    where id = link.id and expira_em > agora;
  if not found then return sem_link; end if;

  insert into auditoria.evento (id, operador_restrito, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
    values (gen_random_uuid(), 'pre_anamnese.link', 'pre_anamnese.enviar', 'pre_anamnese', link.id,
      link.paciente_id, 'permitido', (entrada->>'request_id')::uuid);
  return '{"recebido":true}';
end $$;

create function api.pre_anamnese_cm(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  acao text := entrada->>'acao';
  ator uuid := auth_privado.uid();
  sessao_id uuid := (auth_privado.jwt()->>'session_id')::uuid;
  sessao jsonb;
  req uuid;
  paciente uuid;
  alvo uuid;
  agora timestamptz;
  resposta jsonb;
  codigo text;
  campo text;
  dados_anamnese jsonb;
  alvo_destinatario text := case when acao = 'emitir_paciente' then 'paciente' else 'familia' end;
  leitura boolean := acao in ('ler','listar','consultar_nascimento');
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('listar','ler','emitir','consultar_nascimento','emitir_paciente','revogar','revisar')
    or pg_column_size(p_transporte) > 180000 or not operacao.pre_anamnese_atestada(
      p_transporte, 'pre_anamnese.' || acao, ator, sessao_id
    ) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  req := (entrada->>'request_id')::uuid;
  paciente := (entrada->>'paciente_id')::uuid;
  alvo := (entrada->>'id')::uuid;

  if bloqueios_auth.travar(ator,sessao_id) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  sessao := api.consultar_sessao_nativa(req);
  if sessao->>'session_id' is distinct from sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if sessao#>>'{usuario,perfil}' is distinct from 'profissional' then
    codigo := 'sem_permissao';
  else
    -- Travas na ordem da Anamnese. O vínculo e a titularidade ficam estáveis até a projeção.
    perform 1 from cadastro.acesso_paciente a
      where a.usuario_id = ator and a.paciente_id = paciente and a.revogada_em is null for share;
    if not found then
      codigo := 'sem_permissao';
    else
      -- A alteração do responsável trava esta linha antes de acrescentar o retrato de acompanhamento.
      if leitura then
        perform 1 from cadastro.paciente p where p.id = paciente for share;
      else
        perform 1 from cadastro.paciente p where p.id = paciente for update;
      end if;
      if not found then codigo := 'sem_permissao'; end if;
    end if;
  end if;
  if codigo is null and not exists (
    select 1 from cadastro.case_manager_atual(paciente) c where c.usuario_id = ator and c.papel = 'titular'
  ) then
    codigo := 'sem_permissao';
  end if;

  if codigo is null then
    agora := clock_timestamp();
    case acao
      when 'listar' then
        select jsonb_build_object('links',coalesce(jsonb_agg(to_jsonb(l) order by emitido_em desc, id desc),'[]'))
          into resposta from (
            select id, emitido_em, expira_em, recebido_em, revogado_em, destinatario
              from cadastro.pre_anamnese_link where paciente_id = paciente
              order by emitido_em desc,id desc limit 20
          ) l;
      when 'ler' then
        -- A validade limita o envio. O original recebido segue disponível à revisão.
        select jsonb_build_object('id', id, 'recebido_em', recebido_em,
          'relato_cifrado', relato_cifrado, 'campos_revisados', campos_revisados, 'destinatario', destinatario)
          into resposta from cadastro.pre_anamnese_link
          where id = alvo and paciente_id = paciente and recebido_em is not null;
        if not found then codigo := 'nao_encontrado'; end if;
      when 'consultar_nascimento' then
        select jsonb_build_object('nascimento', p.data_nascimento_cifrada)
          into resposta from cadastro.paciente p where p.id = paciente;
      when 'emitir', 'emitir_paciente' then
        -- O atestado da Edge prova a idade sobre este envelope. A trava do caso
        -- acima impede que uma alteração simultânea do nascimento valide outro retrato.
        if acao = 'emitir_paciente' and (
          entrada->'autorizar' is distinct from 'true'::jsonb
          or not exists (
            select 1 from cadastro.paciente p where p.id = paciente
              and p.data_nascimento_cifrada = entrada->'nascimento_verificado'
          )
        ) then
          codigo := 'entrada_invalida';
        elsif exists (select 1 from cadastro.pre_anamnese_link where paciente_id = paciente
          and revogado_em is null and recebido_em is null and expira_em > agora) then
          codigo := 'conflito';
        else
          insert into cadastro.pre_anamnese_link (id,paciente_id,emitido_por,emitido_em,expira_em,token_digest,destinatario)
            values (alvo,paciente,ator,agora,agora + interval '168 hours',entrada->>'digest',alvo_destinatario);
          resposta := jsonb_build_object('id',alvo,'expira_em',agora + interval '168 hours',
            'destinatario',alvo_destinatario);
        end if;
      when 'revogar' then
        update cadastro.pre_anamnese_link set revogado_em = agora
          where id = alvo and paciente_id = paciente and recebido_em is null
            and revogado_em is null and expira_em > agora;
        if found then resposta := '{"revogado":true}'; else codigo := 'convite_indisponivel'; end if;
      when 'revisar' then
        campo := entrada->>'campo';
        dados_anamnese := entrada->'anamnese';
        if campo is null or campo !~ '^[a-z_]{1,40}$'
          or dados_anamnese#>>'{entrada,paciente_id}' is distinct from paciente::text
          or dados_anamnese#>>'{entrada,atestado,operacao}' is distinct from 'api.gravar_anamnese' then
          codigo := 'entrada_invalida';
        else
          perform 1 from cadastro.pre_anamnese_link where id = alvo and paciente_id = paciente
            and recebido_em is not null and not (campo = any(campos_revisados)) for update;
          if not found then
            codigo := 'conflito_versao';
          else
            resposta := api.anamnese_privada(dados_anamnese);
            if resposta->>'ok' = 'true' and resposta->>'repeticao' = 'false' then
              update cadastro.pre_anamnese_link
                set campos_revisados = array_append(campos_revisados,campo) where id = alvo;
            elsif resposta->>'ok' = 'true' then
              codigo := 'conflito_versao';
            else
              codigo := coalesce(resposta#>>'{erro,codigo}','servico_indisponivel');
            end if;
          end if;
        end if;
    end case;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
    values (gen_random_uuid(), ator, 'pre_anamnese.' || acao, 'pre_anamnese',
      case when codigo is null then alvo end, case when codigo is null then paciente end,
      case when codigo is null then 'permitido' else 'negado' end, req);
  if acao = 'revisar' and resposta->>'ok' = 'false' then return resposta; end if;
  if codigo is not null then return jsonb_build_object('erro',jsonb_build_object('codigo',codigo)); end if;
  return resposta;
end $$;

revoke all on function operacao.pre_anamnese_atestada(jsonb,text,uuid,uuid),
  operacao.pre_anamnese_publica(jsonb), api.pre_anamnese_cm(jsonb) from public, anon, authenticated, service_role;
grant execute on function operacao.pre_anamnese_publica(jsonb) to ffcmapp_vault_executor;
grant execute on function api.pre_anamnese_cm(jsonb) to authenticated;

select set_config('role', current_setting('ffcmapp.pre_anamnese_migrador'), true);
grant usage on schema operacao to ffcmapp_vault_executor;
revoke create on schema api, operacao from ffcmapp_pre_anamnese_owner;
revoke ffcmapp_pre_anamnese_owner from current_user;
do $$
declare dono text;
begin
  foreach dono in array current_setting('ffcmapp.pre_anamnese_owners_temporarios')::text[] loop
    execute format('revoke %I from %I', dono, current_user);
  end loop;
end $$;
commit;
