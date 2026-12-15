-- Jornada #59 · convite da família por LINK COPIÁVEL, sem e-mail (decisão do dono de 14/12/2026).
--
-- Reaproveita o convite individual do #348: o mesmo convite, a mesma pré-autorização, a mesma
-- tentativa (`prova_*`), o mesmo ticket selado pelo cofre e a mesma ativação/aceite. Muda só a
-- entrega: em vez da caixa de e-mail, a Administradora recebe UMA vez um link curto e o envia por
-- conta própria (WhatsApp etc.).
--
--   - O link leva um token aleatório de 256 bits no FRAGMENTO (`/convite-familiar/#c=<token>`).
--     O banco guarda só o SHA-256 do token (`token_digest`), nunca o token. O ticket da
--     tentativa (que para conta nova leva o token nativo do Auth) é cifrado pela Edge com uma
--     chave derivada do PRÓPRIO token (HKDF-SHA256 → AES-GCM, AAD = convite): quem lê a tabela
--     sem o link não consegue abri-lo nem reapresentá-lo à ativação (revisão do #375, achado 1).
--   - Uso único: o aceite ativa o convite (`estado = 'ativado'`) e o link deixa de abrir. Gerar um
--     novo link troca a tentativa e invalida o anterior na hora. Revogar apaga o link e a prova.
--     Cancelar a pré-autorização (fluxo existente) também fecha o link.
--   - Validade: até 24 h, conferida aqui; a Edge usa o menor entre a configuração e o OTP do Auth.
--   - Só a Administradora gera, lista e revoga (mesma regra do convite atual; CM titular fica para
--     uma fatia seguinte, decisão do coordenador em 14/12/2026).
--   - O resgate público responde igual para token inválido, vencido, usado ou revogado, tem teto
--     global por minuto e audita sem o token nem o digest.
--
-- Interruptores: `ffcm.convite_familiar.link_ativo` (nasce `false`) fecha geração, resgate e o
-- aceite de ticket vindo de link (a Edge consulta `identidade.link_convite_familiar_fechado` na
-- ativação); a revogação continua disponível com ele desligado. Na Edge, `FFCM_CONVITE_FAMILIAR_LINK_ATIVO`
-- nasce ausente (e o convite continua exigindo `FFCM_CONVITE_FAMILIAR_ATIVO`).
--
-- Reversão completa e ensaiada: supabase/drafts/20261221100000_convite_familiar_link_rollback.sql
-- (a prova `convite_familiar_link_reversao_producao.sql` reverte e reaplica duas vezes). Recusa
-- rodar se houver link gravado, salvo descarte explícito.
begin;
set local lock_timeout = '5s';
set local createrole_self_grant = '';
-- Reaplicar sobre uma aplicação existente aborta sem mudar nada: reverta antes.
do $$
begin
  if to_regclass('identidade.convite_familiar_link') is not null
    or to_regclass('operacao.convite_familiar_link_limite') is not null
    or to_regprocedure('api.convite_familiar_link_privado(jsonb)') is not null
    or to_regprocedure('identidade.resgatar_link_convite_familiar(text,uuid)') is not null
    or to_regprocedure('identidade.link_convite_familiar_fechado(uuid,uuid)') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_convite_link_owner')
    or exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.convite_familiar.link_ativo') then
    raise exception 'CONVITE_LINK_JA_APLICADA: reverta antes com supabase/drafts/20261221100000_convite_familiar_link_rollback.sql';
  end if;
  -- Dependências do #348 presentes, com o contrato da tentativa.
  if to_regprocedure('auth_privado.destinatario_convite_familiar(text,text,uuid,uuid)') is null
    or to_regprocedure('identidade.prova_convite_familiar_vigente(uuid,uuid,uuid,text)') is null
    or to_regprocedure('api.consultar_sessao_nativa(uuid)') is null
    or to_regprocedure('identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)') is null
    or not exists (select 1 from information_schema.columns where table_schema = 'identidade'
      and table_name = 'convite_familiar' and column_name = 'prova_expira_em') then
    raise exception 'CONVITE_LINK_DEPENDENCIA_AUSENTE: aplique antes o convite familiar (#348)';
  end if;
end $$;

-- Um link por convite: gerar outro substitui a linha.
create table identidade.convite_familiar_link (
  convite_id uuid primary key references identidade.convite_familiar(id),
  tentativa_id uuid not null,
  token_digest text not null unique check (token_digest ~ '^[0-9a-f]{64}$'),
  -- Ticket da tentativa cifrado com chave derivada do token (só abre com o link).
  prova_cifrada jsonb not null check (jsonb_typeof(prova_cifrada) = 'object'
    and prova_cifrada - array['formato', 'nonce', 'ciphertext'] = '{}'::jsonb
    and prova_cifrada -> 'formato' = '1'::jsonb
    and coalesce(prova_cifrada ->> 'nonce', '') ~ '^[A-Za-z0-9_-]{16}$'
    and coalesce(prova_cifrada ->> 'ciphertext', '') ~ '^[A-Za-z0-9_-]+$'
    and length(prova_cifrada ->> 'ciphertext') between 16 and 5600),
  expira_em timestamptz not null,
  gerado_por uuid not null references public.usuario(id),
  gerado_em timestamptz not null default clock_timestamp(),
  constraint convite_familiar_link_validade check (
    expira_em > gerado_em and expira_em <= gerado_em + interval '24 hours')
);
alter table identidade.convite_familiar_link enable row level security;
alter table identidade.convite_familiar_link force row level security;

-- Teto global do resgate público. Uma linha, sem IP, token ou digest.
create table operacao.convite_familiar_link_limite (
  id boolean primary key default true check (id),
  janela timestamptz not null,
  tentativas integer not null check (tentativas between 0 and 60)
);
insert into operacao.convite_familiar_link_limite values (true, '-infinity', 0);
alter table operacao.convite_familiar_link_limite enable row level security;
alter table operacao.convite_familiar_link_limite force row level security;
revoke all on identidade.convite_familiar_link, operacao.convite_familiar_link_limite
  from public, anon, authenticated, service_role;

insert into identidade.configuracao_sistema(id, chave, valor, tipo, rotulo, descricao, exposicao)
  values (gen_random_uuid(), 'ffcm.convite_familiar.link_ativo', 'false', 'booleano',
    'Convite da família por link',
    'Desligada até autorização. Ligada, a Administradora gera um link de convite para copiar e enviar à família, e o link abre a confirmação. Desligada, nenhum link é gerado nem aberto; revogar continua possível. Não autoriza ninguém.',
    'servidor');

create role ffcmapp_convite_link_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_convite_link_owner to current_user with inherit false, set true granted by current_user;
grant usage, create on schema api, identidade to ffcmapp_convite_link_owner;
grant usage on schema auditoria, auth_privado, operacao to ffcmapp_convite_link_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt() to ffcmapp_convite_link_owner;

-- EXECUTE de funções de outros donos sai pelas mãos de cada dono, também sem SUPERUSER.
do $$
declare alvo record; dono text; migrador text := current_user; tinha_set boolean;
begin
  for alvo in select * from (values
      ('api.consultar_sessao_nativa(uuid)'),
      ('identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)'),
      ('auth_privado.destinatario_convite_familiar(text,text,uuid,uuid)')
    ) as alvos(assinatura) loop
    select r.rolname into strict dono from pg_proc p join pg_roles r on r.oid = p.proowner
      where p.oid = alvo.assinatura::regprocedure;
    tinha_set := dono = migrador or pg_has_role(migrador, dono, 'SET');
    if not tinha_set then
      if exists (select 1 from pg_auth_members where roleid = dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
    end if;
    perform set_config('role', dono, true);
    execute format('grant execute on function %s to ffcmapp_convite_link_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
      if exists (select 1 from pg_auth_members where roleid = dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'FILIACAO_TEMPORARIA_CONVITE_LINK';
      end if;
    end if;
  end loop;
end $$;

-- Grants mínimos por coluna. O dono não lê e-mail, motivo nem dados do caso.
grant select, insert, delete on identidade.convite_familiar_link to ffcmapp_convite_link_owner;
grant select (id, paciente_id, email_hmac, estado, tentativa_envio_id, ultima_tentativa_id,
    acesso_preautorizado_id, acesso_revogado_em, prova_tentativa_id, prova_usuario_id, prova_modo,
    prova_expira_em),
  update (tentativa_envio_id, ultima_tentativa_id, prova_tentativa_id, prova_usuario_id, prova_modo,
    prova_expira_em, atualizado_em)
  on identidade.convite_familiar to ffcmapp_convite_link_owner;
grant select, update (janela, tentativas) on operacao.convite_familiar_link_limite to ffcmapp_convite_link_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_convite_link_owner;
grant insert (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, paciente_id,
  resultado, request_id) on auditoria.evento to ffcmapp_convite_link_owner;

create policy convite_link_ler on identidade.convite_familiar_link for select
  to ffcmapp_convite_link_owner using (true);
create policy convite_link_gravar on identidade.convite_familiar_link for insert
  to ffcmapp_convite_link_owner with check (gerado_por = (select auth_privado.uid()));
create policy convite_link_apagar on identidade.convite_familiar_link for delete
  to ffcmapp_convite_link_owner using (true);
create policy convite_link_convite on identidade.convite_familiar for select
  to ffcmapp_convite_link_owner using (acesso_preautorizado_id is not null);
create policy convite_link_convite_update on identidade.convite_familiar for update
  to ffcmapp_convite_link_owner using (estado <> 'ativado' and acesso_preautorizado_id is not null)
  with check (estado <> 'ativado' and acesso_preautorizado_id is not null);
create policy convite_link_limite on operacao.convite_familiar_link_limite for all
  to ffcmapp_convite_link_owner using (true) with check (true);
create policy convite_link_interruptor on identidade.configuracao_sistema for select
  to ffcmapp_convite_link_owner using (chave = 'ffcm.convite_familiar.link_ativo');
create policy convite_link_auditar on auditoria.evento for insert
  to ffcmapp_convite_link_owner
  with check (tipo_objeto = 'convite_familiar'
    and ((ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null
        and acao in ('convite_familiar.gerar_link', 'convite_familiar.revogar_link',
          'convite_familiar.listar_links'))
      or (ator_usuario_id is null and (select auth_privado.uid()) is null
        and operador_restrito = 'convite_familiar.link' and acao = 'convite_familiar.resgatar_link')));

set local role ffcmapp_convite_link_owner;

-- Operações da Administradora, com atestado da Edge e sessão nativa vigente.
create function api.convite_familiar_link_privado(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte -> 'entrada';
  atestado jsonb := entrada -> 'atestado';
  acao text := entrada ->> 'acao';
  ator uuid := auth_privado.uid();
  sessao_id text := auth_privado.jwt() ->> 'session_id';
  sessao jsonb;
  req uuid;
  convite uuid;
  tentativa uuid;
  paciente uuid;
  usuario_prova uuid;
  emitido timestamptz;
  expira timestamptz;
  atual record;
  link_tentativa uuid;
  destinatario jsonb;
  itens jsonb;
  revogado boolean := false;
  travado boolean;
  permitidas text[];
  sem_permissao constant jsonb := '{"ok":false,"codigo":"sem_permissao"}';
  indisponivel constant jsonb := '{"ok":false,"codigo":"tentativa_indisponivel"}';
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('vincular', 'revogar', 'listar')
    or jsonb_typeof(entrada) is distinct from 'object'
    or jsonb_typeof(atestado) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or pg_column_size(p_transporte) > 16384 then
    return sem_permissao;
  end if;
  permitidas := array['request_id', 'acao', 'atestado'] || case acao
    when 'vincular' then array['convite_id', 'tentativa_id', 'email', 'email_hmac', 'usuario_id',
      'modo', 'expira_em', 'digest', 'prova']
    when 'revogar' then array['convite_id']
    else array['paciente_id'] end;
  if entrada - permitidas <> '{}'::jsonb then return sem_permissao; end if;
  begin
    req := (entrada ->> 'request_id')::uuid;
    emitido := (atestado ->> 'emitido_em')::timestamptz;
    expira := (atestado ->> 'expira_em')::timestamptz;
    convite := (entrada ->> 'convite_id')::uuid;
    tentativa := (entrada ->> 'tentativa_id')::uuid;
    paciente := (entrada ->> 'paciente_id')::uuid;
    usuario_prova := (entrada ->> 'usuario_id')::uuid;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    return sem_permissao;
  end;
  if not coalesce(atestado ->> 'operacao' = 'api.convite_familiar_link'
    and atestado ->> 'usuario_id' = ator::text and atestado ->> 'session_id' = sessao_id
    and atestado ->> 'request_id' = req::text
    and emitido <= clock_timestamp() and expira > clock_timestamp()
    and expira - emitido between interval '0 seconds' and interval '30 seconds'
    and identidade.verificar_assinatura_atestado(
      p_transporte ->> 'entrada_canonica', p_transporte ->> 'dados_canonicos',
      entrada - 'atestado', atestado - 'mac', atestado ->> 'mac'
    ), false) then
    return sem_permissao;
  end if;
  sessao := api.consultar_sessao_nativa(req);
  if sessao #>> '{usuario,perfil}' is distinct from 'administrador'
    or sessao #>> '{usuario,id}' is distinct from ator::text
    or sessao #>> '{usuario,ativo}' is distinct from 'true'
    or sessao ->> 'session_id' is distinct from sessao_id then
    return sem_permissao;
  end if;

  if acao = 'listar' then
    if paciente is null then return sem_permissao; end if;
    select coalesce(jsonb_agg(jsonb_build_object('convite_id', l.convite_id, 'expira_em', l.expira_em)
        order by l.convite_id), '[]'::jsonb) into itens
      from identidade.convite_familiar_link l
      join identidade.convite_familiar c on c.id = l.convite_id
      where c.paciente_id = paciente and l.tentativa_id = c.prova_tentativa_id
        and coalesce(c.tentativa_envio_id, c.ultima_tentativa_id) = l.tentativa_id
        and c.prova_expira_em > clock_timestamp() and c.estado <> 'ativado'
        and c.acesso_revogado_em is null;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'convite_familiar.listar_links', 'convite_familiar', null, paciente,
        'permitido', req);
    return jsonb_build_object('ok', true, 'itens', itens);
  end if;

  if convite is null then return sem_permissao; end if;

  if acao = 'revogar' then
    -- Disponível com o interruptor desligado: fechar nunca depende de abrir.
    -- Mesma ordem de travas da geração: o convite antes do link. Convite já ativado não tem
    -- geração em curso (e a política de UPDATE não o trava); só o link sai.
    select c.id, c.paciente_id, c.estado, c.tentativa_envio_id, c.prova_tentativa_id into atual
      from identidade.convite_familiar c where c.id = convite for update;
    travado := found;
    delete from identidade.convite_familiar_link l where l.convite_id = convite
      returning l.tentativa_id into link_tentativa;
    if travado then
      if link_tentativa is not null and atual.prova_tentativa_id = link_tentativa then
        update identidade.convite_familiar set prova_tentativa_id = null, prova_usuario_id = null,
            prova_modo = null, prova_expira_em = null, atualizado_em = clock_timestamp()
          where id = convite;
        revogado := true;
      end if;
      -- Uma geração interrompida (reserva sem prova, ou a do próprio link) não prende o convite.
      if atual.tentativa_envio_id is not null and (atual.tentativa_envio_id = link_tentativa
          or atual.prova_tentativa_id is distinct from atual.tentativa_envio_id) then
        update identidade.convite_familiar set ultima_tentativa_id = tentativa_envio_id,
            tentativa_envio_id = null, prova_tentativa_id = null, prova_usuario_id = null,
            prova_modo = null, prova_expira_em = null, atualizado_em = clock_timestamp()
          where id = convite and tentativa_envio_id = atual.tentativa_envio_id;
        revogado := true;
      end if;
    end if;
    revogado := revogado or link_tentativa is not null;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'convite_familiar.revogar_link', 'convite_familiar', convite,
        case when travado then atual.paciente_id end, 'permitido', req);
    return jsonb_build_object('ok', true, 'revogado', revogado);
  end if;

  -- vincular: grava a tentativa reservada (reenvio_familiar_privado, 'reservar') e o link.
  if not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.convite_familiar.link_ativo' and valor = 'true'::jsonb) then
    return '{"ok":false,"codigo":"link_desligado"}';
  end if;
  begin
    expira := (entrada ->> 'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    return sem_permissao;
  end;
  if tentativa is null or usuario_prova is null or expira is null
    or jsonb_typeof(entrada -> 'email') is distinct from 'string'
    or length(entrada ->> 'email') > 254
    or (entrada ->> 'email') is distinct from lower(btrim(entrada ->> 'email'))
    or jsonb_typeof(entrada -> 'email_hmac') is distinct from 'string'
    or coalesce(entrada ->> 'modo', '') not in ('nova', 'existente')
    or coalesce(entrada ->> 'digest', '') !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(entrada -> 'prova') is distinct from 'object'
    or (entrada -> 'prova') - array['formato', 'nonce', 'ciphertext'] <> '{}'::jsonb then
    return sem_permissao;
  end if;
  select c.id, c.paciente_id, c.email_hmac, c.prova_tentativa_id into atual
    from identidade.convite_familiar c
    where c.id = convite and c.tentativa_envio_id = tentativa and c.estado <> 'ativado'
      and c.acesso_preautorizado_id is not null and c.acesso_revogado_em is null
    for update;
  if not found or atual.email_hmac is distinct from entrada ->> 'email_hmac'
    or atual.prova_tentativa_id is not distinct from tentativa
    or expira <= clock_timestamp() or expira > clock_timestamp() + interval '24 hours' then
    return indisponivel;
  end if;
  destinatario := auth_privado.destinatario_convite_familiar(entrada ->> 'email', atual.email_hmac,
    convite, atual.paciente_id);
  if destinatario ->> 'modo' is distinct from entrada ->> 'modo'
    or destinatario ->> 'usuario_id' is distinct from usuario_prova::text then
    return indisponivel;
  end if;
  update identidade.convite_familiar
    set prova_tentativa_id = tentativa, prova_usuario_id = usuario_prova,
        prova_modo = entrada ->> 'modo', prova_expira_em = expira, atualizado_em = clock_timestamp()
    where id = convite;
  delete from identidade.convite_familiar_link where convite_id = convite;
  insert into identidade.convite_familiar_link(convite_id, tentativa_id, token_digest, prova_cifrada, expira_em, gerado_por)
    values (convite, tentativa, entrada ->> 'digest', entrada -> 'prova', expira, ator);
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
    values (gen_random_uuid(), ator, 'convite_familiar.gerar_link', 'convite_familiar', convite,
      atual.paciente_id, 'permitido', req);
  return jsonb_build_object('ok', true, 'expira_em', expira);
end $$;
revoke all on function api.convite_familiar_link_privado(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.convite_familiar_link_privado(jsonb) to authenticated;

-- Resgate do link aberto pela família. Só o executor interno do cofre (servidor) alcança; o
-- anônimo nunca chega à tabela. Resposta nula é a mesma para qualquer motivo de recusa.
create function identidade.resgatar_link_convite_familiar(p_digest text, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  janela_atual timestamptz;
  tentativas_atuais integer;
  agora timestamptz := clock_timestamp();
  achado uuid;
  caso uuid;
  prova jsonb;
begin
  if auth_privado.uid() is not null or p_request_id is null
    or not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.convite_familiar.link_ativo' and valor = 'true'::jsonb) then
    return null;
  end if;
  select janela, tentativas into strict janela_atual, tentativas_atuais
    from operacao.convite_familiar_link_limite where id for update;
  if janela_atual < date_trunc('minute', agora) then
    update operacao.convite_familiar_link_limite set janela = date_trunc('minute', agora), tentativas = 1 where id;
  elsif tentativas_atuais >= 60 then
    return '{"limite":true}';
  else
    update operacao.convite_familiar_link_limite set tentativas = tentativas + 1 where id;
  end if;
  if coalesce(p_digest, '') ~ '^[0-9a-f]{64}$' then
    select l.convite_id, l.prova_cifrada, c.paciente_id into achado, prova, caso
      from identidade.convite_familiar_link l
      join identidade.convite_familiar c on c.id = l.convite_id
      where l.token_digest = p_digest and l.tentativa_id = c.prova_tentativa_id
        and coalesce(c.tentativa_envio_id, c.ultima_tentativa_id) = l.tentativa_id
        and c.prova_expira_em > agora and l.expira_em > agora and c.estado <> 'ativado'
        and c.acesso_preautorizado_id is not null and c.acesso_revogado_em is null;
  end if;
  insert into auditoria.evento(id, operador_restrito, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
    values (gen_random_uuid(), 'convite_familiar.link', 'convite_familiar.resgatar_link', 'convite_familiar',
      achado, caso, case when achado is null then 'negado' else 'permitido' end, p_request_id);
  if achado is null then return null; end if;
  -- A Edge abre a prova com o token recebido; o convite é o AAD.
  return jsonb_build_object('convite_id', achado, 'prova', prova);
end $$;
revoke all on function identidade.resgatar_link_convite_familiar(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function identidade.resgatar_link_convite_familiar(text, uuid) to ffcmapp_vault_executor;

-- A ativação de um ticket que veio de link respeita a chave do banco: com ela desligada, o aceite
-- fecha também para quem já resgatou (revisão do #375, achado 3). Ticket sem link (caixa da
-- bancada) não é afetado.
create function identidade.link_convite_familiar_fechado(p_convite uuid, p_tentativa uuid)
returns boolean language sql stable security definer set search_path = '' set row_security = on as $$
  select exists (select 1 from identidade.convite_familiar_link l
      where l.convite_id = p_convite and l.tentativa_id = p_tentativa)
    and not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.convite_familiar.link_ativo' and valor = 'true'::jsonb)
$$;
revoke all on function identidade.link_convite_familiar_fechado(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function identidade.link_convite_familiar_fechado(uuid, uuid) to ffcmapp_vault_executor;
reset role;

revoke create on schema api, identidade from ffcmapp_convite_link_owner;
revoke ffcmapp_convite_link_owner from current_user granted by current_user;

do $$
declare
  dono regrole := 'ffcmapp_convite_link_owner'::regrole;
  falhas text[];
begin
  select array_agg(nome) into falhas from (values
    ('rpc_dono', not exists (select 1 from pg_proc where oid = 'api.convite_familiar_link_privado(jsonb)'::regprocedure
      and proowner = dono and prosecdef and proconfig @> array['search_path=""', 'row_security=on'])),
    ('resgate_dono', not exists (select 1 from pg_proc
      where oid = 'identidade.resgatar_link_convite_familiar(text,uuid)'::regprocedure
      and proowner = dono and prosecdef and proconfig @> array['search_path=""', 'row_security=on'])),
    ('fechado_dono', not exists (select 1 from pg_proc
      where oid = 'identidade.link_convite_familiar_fechado(uuid,uuid)'::regprocedure
      and proowner = dono and prosecdef and proconfig @> array['search_path=""', 'row_security=on'])),
    ('fechado_publico', has_function_privilege('authenticated', 'identidade.link_convite_familiar_fechado(uuid,uuid)', 'EXECUTE')
      or has_function_privilege('anon', 'identidade.link_convite_familiar_fechado(uuid,uuid)', 'EXECUTE')),
    ('fechado_executor', not has_function_privilege('ffcmapp_vault_executor',
      'identidade.link_convite_familiar_fechado(uuid,uuid)', 'EXECUTE')),
    ('papel_atributos', exists (select 1 from pg_roles where oid = dono and (rolbypassrls or rolsuper or rolcanlogin))),
    -- A filiação ADMIN implícita do criador (PostgreSQL 16) fica; nenhuma com SET ou INHERIT.
    ('papel_membros', exists (select 1 from pg_auth_members where roleid = dono
      and (grantor = current_user::regrole or set_option or inherit_option))),
    ('papel_migrador', not (select rolsuper from pg_roles where rolname = current_user)
      and (pg_has_role(current_user, dono, 'SET') or pg_has_role(current_user, dono, 'USAGE'))),
    ('create_api', has_schema_privilege(dono, 'api', 'CREATE')),
    ('create_identidade', has_schema_privilege(dono, 'identidade', 'CREATE')),
    ('convite_insert_delete', has_table_privilege(dono, 'identidade.convite_familiar', 'INSERT,DELETE')),
    ('convite_email', has_column_privilege(dono, 'identidade.convite_familiar', 'email_cifrado', 'SELECT')),
    ('convite_motivo', has_column_privilege(dono, 'identidade.convite_familiar', 'motivo_cifrado', 'SELECT')),
    ('convite_estado', has_column_privilege(dono, 'identidade.convite_familiar', 'estado', 'UPDATE')),
    ('link_update', has_table_privilege(dono, 'identidade.convite_familiar_link', 'UPDATE')),
    ('rpc_anon', has_function_privilege('anon', 'api.convite_familiar_link_privado(jsonb)', 'EXECUTE')),
    ('resgate_anon', has_function_privilege('anon', 'identidade.resgatar_link_convite_familiar(text,uuid)', 'EXECUTE')),
    ('resgate_authenticated', has_function_privilege('authenticated', 'identidade.resgatar_link_convite_familiar(text,uuid)', 'EXECUTE')),
    ('resgate_service_role', has_function_privilege('service_role', 'identidade.resgatar_link_convite_familiar(text,uuid)', 'EXECUTE')),
    ('resgate_executor', not has_function_privilege('ffcmapp_vault_executor',
      'identidade.resgatar_link_convite_familiar(text,uuid)', 'EXECUTE')),
    ('link_executor', has_table_privilege('ffcmapp_vault_executor', 'identidade.convite_familiar_link', 'SELECT')),
    ('link_authenticated', has_table_privilege('authenticated', 'identidade.convite_familiar_link', 'SELECT')),
    ('link_rls', not exists (select 1 from pg_class where oid = 'identidade.convite_familiar_link'::regclass
      and relrowsecurity and relforcerowsecurity)),
    ('interruptor', not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.convite_familiar.link_ativo' and valor = 'false'::jsonb))
  ) as c(nome, falhou) where falhou;
  if falhas is not null then
    raise exception 'CATALOGO_CONVITE_LINK_INVALIDO: %', array_to_string(falhas, ', ');
  end if;
end $$;
commit;
