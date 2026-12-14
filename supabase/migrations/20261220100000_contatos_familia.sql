-- Jornada #59, 2C-2 · a família mantém os próprios contatos para a equipe (decisão do dono de
-- 14/12/2026; desenho reports/francescapp-2b-2c/desenho.md, D2C-1, D2C-4 e D2C-5).
--
--   - A conta de família vinculada (sessão dedicada ou conta gerenciada com perfil família) vê,
--     acrescenta e corrige SÓ os próprios contatos (telefone e e-mail), gravados em
--     `cadastro.contato_paciente` com `familia_usuario_id`. Os contatos da equipe e os de outras
--     contas nunca aparecem para a família e ela não os altera. Nada é removido pela família.
--   - Cada inclusão ou correção vira linha imutável em `cadastro.alteracao_contato_familia`, com o
--     valor anterior e o novo cifrados (domínio AAD do histórico, tabela própria). O banco nunca vê
--     texto. O CM titular recebe aviso (mesmo tipo `cadastro_familia`, sem conteúdo).
--   - Quem gere o caso (`cadastro.gere_caso`: CM com vínculo, inclusive substituto, ou
--     Administradora) vê o histórico e desfaz: correção volta ao valor anterior; inclusão retira o
--     contato. A reversão é nova linha; o histórico não é apagado.
--   - Revisão otimista pela `versao` do contato; idempotência por (autor, comando_id); limite de
--     10 alterações e 4 contatos próprios por conta.
--
-- Interruptores: `ffcm.portal_familia.contatos_familia_ativa` (nasce `false`) fecha SÓ as ações da
-- família; o histórico e o Desfazer da equipe continuam com ela desligada. A entrada da Edge
-- `FFCM_CONTATOS_FAMILIA_ATIVADO` nasce ausente. Para parar a família, desligue a chave do banco.
--
-- Reversão completa e ensaiada: supabase/drafts/20261220100000_contatos_familia_rollback.sql
-- (a prova `contatos_familia_reversao_producao.sql` reverte e reaplica duas vezes). Recusa rodar se
-- houver histórico ou contato da família gravado, salvo descarte explícito.
begin;
set local lock_timeout = '5s';
set local createrole_self_grant = '';
-- Reaplicar sobre uma aplicação existente aborta sem mudar nada: reverta antes.
do $$
begin
  if to_regclass('cadastro.alteracao_contato_familia') is not null
    or to_regprocedure('api.contato_familia(jsonb)') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_contato_familia_owner')
    or exists (select 1 from information_schema.columns where table_schema = 'cadastro'
      and table_name = 'contato_paciente' and column_name = 'familia_usuario_id')
    or exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.portal_familia.contatos_familia_ativa') then
    raise exception 'CONTATOS_FAMILIA_JA_APLICADA: reverta antes com supabase/drafts/20261220100000_contatos_familia_rollback.sql';
  end if;
end $$;

-- Dono do contato quando ele foi escrito pela família; nulo nos contatos da equipe.
alter table cadastro.contato_paciente add column familia_usuario_id uuid references public.usuario(id);
create index contato_paciente_familia_idx on cadastro.contato_paciente (paciente_id, familia_usuario_id)
  where familia_usuario_id is not null;

create table cadastro.alteracao_contato_familia (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente(id),
  -- Sem chave estrangeira: a reversão de uma inclusão retira o contato e o histórico fica.
  contato_id uuid not null,
  contato_tipo text not null check (contato_tipo in ('email', 'telefone')),
  tipo text not null check (tipo in ('inclusao', 'correcao', 'reversao')),
  autor_id uuid not null references public.usuario(id),
  vinculo_id uuid,
  comando_id uuid not null,
  revertida_id uuid references cadastro.alteracao_contato_familia(id),
  valor_anterior jsonb,
  valor_novo jsonb,
  -- Cópia exata do envelope gravado no contato por esta linha (nulo quando a reversão retira o
  -- contato). Comparar com o vigente diz, sem decifrar, se ele mudou de novo depois.
  envelope_contato jsonb,
  -- Só na correção: o envelope que o contato tinha antes dela. O Desfazer o restaura byte a byte,
  -- sem recifrar, e a inclusão anterior continua retirável (revisão do #371, achado 1).
  envelope_contato_anterior jsonb,
  criado_em timestamptz not null default clock_timestamp(),
  constraint alteracao_contato_familia_comando_uq unique (autor_id, comando_id),
  constraint alteracao_contato_familia_reversao_uq unique (revertida_id),
  constraint alteracao_contato_familia_vinculo_chk check ((tipo <> 'reversao') = (vinculo_id is not null)),
  constraint alteracao_contato_familia_revertida_chk check ((tipo = 'reversao') = (revertida_id is not null)),
  constraint alteracao_contato_familia_valor_chk check ((
    (tipo = 'inclusao' and valor_anterior is null and valor_novo is not null and envelope_contato is not null)
    or (tipo = 'correcao' and valor_anterior is not null and valor_novo is not null and envelope_contato is not null
      and envelope_contato_anterior is not null)
    or (tipo = 'reversao' and valor_anterior is not null and (valor_novo is null) = (envelope_contato is null))
  ) is true),
  constraint alteracao_contato_familia_envelopes_chk check ((
    (valor_anterior is null or operacao.envelope_cifrado_valido(valor_anterior))
    and (valor_novo is null or operacao.envelope_cifrado_valido(valor_novo))
    and (envelope_contato is null or operacao.envelope_cifrado_valido(envelope_contato))
    and (envelope_contato_anterior is null or operacao.envelope_cifrado_valido(envelope_contato_anterior))
    and ((tipo = 'correcao') = (envelope_contato_anterior is not null))
  ) is true)
);
create index alteracao_contato_familia_paciente_idx
  on cadastro.alteracao_contato_familia (paciente_id, criado_em desc, id desc);
create index alteracao_contato_familia_autor_idx on cadastro.alteracao_contato_familia (autor_id, criado_em);
create index alteracao_contato_familia_contato_idx on cadastro.alteracao_contato_familia (contato_id, criado_em desc);

alter table cadastro.alteracao_contato_familia enable row level security;
alter table cadastro.alteracao_contato_familia force row level security;
revoke all on cadastro.alteracao_contato_familia from public, anon, authenticated, service_role;

create function cadastro.impedir_alteracao_contato_familia() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Alterações de contato pela família são imutáveis';
end $$;
revoke all on function cadastro.impedir_alteracao_contato_familia() from public, anon, authenticated, service_role;
create trigger alteracao_contato_familia_imutavel
  before update or delete on cadastro.alteracao_contato_familia
  for each row execute function cadastro.impedir_alteracao_contato_familia();

insert into identidade.configuracao_sistema(id, chave, valor, tipo, rotulo, descricao, exposicao)
  values (gen_random_uuid(), 'ffcm.portal_familia.contatos_familia_ativa', 'false', 'booleano',
    'Família mantém os próprios contatos',
    'Desligada até autorização. Ligada, a família vinculada acrescenta e corrige os próprios contatos pelo Portal; a equipe recebe aviso e pode desfazer. Desligada, só a família é fechada. Não autoriza ninguém.',
    'servidor');

create role ffcmapp_contato_familia_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_contato_familia_owner to current_user with inherit false, set true granted by current_user;
grant usage, create on schema api to ffcmapp_contato_familia_owner;
grant usage on schema cadastro, auditoria, identidade, auth_privado, bloqueios_auth, operacao
  to ffcmapp_contato_familia_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid),
  cadastro.gere_caso(uuid,uuid), operacao.envelope_cifrado_valido(jsonb) to ffcmapp_contato_familia_owner;

do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  for alvo in select * from (values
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
    execute format('grant execute on function %s to ffcmapp_contato_familia_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'FILIACAO_TEMPORARIA_CONTATOS_FAMILIA';
      end if;
    end if;
  end loop;
end $$;

-- Grants mínimos por coluna. DELETE só no contato, limitado por política aos da família.
grant select, insert on cadastro.alteracao_contato_familia to ffcmapp_contato_familia_owner;
grant select (id, paciente_id, tipo, valor_cifrado, versao, criado_em, familia_usuario_id),
  insert (id, paciente_id, tipo, valor_cifrado, familia_usuario_id),
  update (valor_cifrado, versao, atualizado_em), delete
  on cadastro.contato_paciente to ffcmapp_contato_familia_owner;
grant select (id), update (versao) on cadastro.paciente to ffcmapp_contato_familia_owner;
grant select (id, paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_contato_familia_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_contato_familia_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
  on auditoria.evento to ffcmapp_contato_familia_owner;

create policy contato_familia_vinculo on cadastro.acesso_paciente for select
  to ffcmapp_contato_familia_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy contato_familia_vinculo_trava on cadastro.acesso_paciente for update
  to ffcmapp_contato_familia_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);
create policy contato_familia_paciente on cadastro.paciente for select
  to ffcmapp_contato_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id)
    or cadastro.gere_caso((select auth_privado.uid()), id));
create policy contato_familia_paciente_trava on cadastro.paciente for update
  to ffcmapp_contato_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id)
    or cadastro.gere_caso((select auth_privado.uid()), id)) with check (false);
-- A família só enxerga e escreve os próprios contatos; quem gere o caso alcança os da família
-- (para desfazer). Os contatos da equipe ficam fora do alcance deste papel.
create policy contato_familia_ler on cadastro.contato_paciente for select
  to ffcmapp_contato_familia_owner
  using (familia_usuario_id is not null and (familia_usuario_id = (select auth_privado.uid())
    or cadastro.gere_caso((select auth_privado.uid()), paciente_id)));
create policy contato_familia_incluir on cadastro.contato_paciente for insert
  to ffcmapp_contato_familia_owner
  with check (familia_usuario_id = (select auth_privado.uid())
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = contato_paciente.paciente_id));
create policy contato_familia_corrigir on cadastro.contato_paciente for update
  to ffcmapp_contato_familia_owner
  using (familia_usuario_id is not null and (familia_usuario_id = (select auth_privado.uid())
    or cadastro.gere_caso((select auth_privado.uid()), paciente_id)))
  with check (familia_usuario_id is not null and (familia_usuario_id = (select auth_privado.uid())
    or cadastro.gere_caso((select auth_privado.uid()), paciente_id)));
create policy contato_familia_retirar on cadastro.contato_paciente for delete
  to ffcmapp_contato_familia_owner
  using (familia_usuario_id is not null and cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy contato_familia_interruptores on identidade.configuracao_sistema for select
  to ffcmapp_contato_familia_owner
  using (chave in ('ffcm.portal_familia.ativo', 'ffcm.portal_familia.contatos_familia_ativa'));
create policy contato_familia_historico on cadastro.alteracao_contato_familia for select
  to ffcmapp_contato_familia_owner
  using (autor_id = (select auth_privado.uid()) or cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy contato_familia_registrar on cadastro.alteracao_contato_familia for insert
  to ffcmapp_contato_familia_owner
  with check (autor_id = (select auth_privado.uid())
    and ((tipo <> 'reversao' and exists (select 1 from cadastro.acesso_paciente a
        where a.id = alteracao_contato_familia.vinculo_id
          and a.paciente_id = alteracao_contato_familia.paciente_id))
      or (tipo = 'reversao' and cadastro.gere_caso((select auth_privado.uid()), paciente_id))));
create policy contato_familia_auditar on auditoria.evento for insert
  to ffcmapp_contato_familia_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'contato_familia'
    and acao in ('contato_familia.consultar', 'contato_familia.incluir', 'contato_familia.corrigir',
      'contato_familia.historico', 'contato_familia.desfazer'));

set local role ffcmapp_contato_familia_owner;
create function api.contato_familia(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  acao text := entrada->>'acao';
  ator uuid := auth_privado.uid();
  sessao_id text := auth_privado.jwt()->>'session_id';
  familia boolean := acao in ('consultar', 'incluir', 'corrigir');
  gravar boolean := acao in ('incluir', 'corrigir', 'desfazer');
  permitidas text[];
  sessao jsonb;
  perfil text;
  req uuid;
  paciente uuid;
  vinculo uuid;
  alvo_id uuid;
  comando uuid;
  contato uuid;
  revertida uuid;
  esperada integer;
  emitido timestamptz;
  expira timestamptz;
  atual record;
  registro record;
  origem record;
  objeto_auditado uuid;
  repeticao boolean := false;
  resposta jsonb;
  codigo text;
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('consultar', 'incluir', 'corrigir', 'historico', 'desfazer')
    or jsonb_typeof(entrada) is distinct from 'object'
    or pg_column_size(p_transporte) > 60000 then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  emitido := (atestado->>'emitido_em')::timestamptz;
  expira := (atestado->>'expira_em')::timestamptz;
  req := (entrada->>'request_id')::uuid;
  if not coalesce(atestado->>'operacao' = 'contato_familia.' || acao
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

  -- Lista fechada de chaves por ação.
  permitidas := array['request_id', 'paciente_id', 'acao', 'atestado'] || case acao
    when 'incluir' then array['id', 'comando_id', 'contato_id', 'contato_tipo', 'valor', 'valor_novo']
    when 'corrigir' then array['id', 'comando_id', 'contato_id', 'versao_esperada', 'valor', 'valor_novo', 'valor_anterior']
    -- No Desfazer, o envelope do contato vem do banco (o anterior guardado); a Edge só cifra o
    -- histórico.
    when 'desfazer' then array['id', 'comando_id', 'alteracao_id', 'valor_novo', 'valor_anterior']
    -- O histórico aceita buscar uma alteração pelo ID (o Desfazer não depende da página).
    when 'historico' then array['alteracao_id']
    else array[]::text[] end;
  paciente := (entrada->>'paciente_id')::uuid;
  alvo_id := (entrada->>'id')::uuid;
  comando := (entrada->>'comando_id')::uuid;
  contato := (entrada->>'contato_id')::uuid;
  revertida := (entrada->>'alteracao_id')::uuid;
  esperada := (entrada->>'versao_esperada')::integer;
  -- `valor` vai para o contato (AAD do contato); `valor_novo`/`valor_anterior`, para o histórico.
  if entrada - permitidas <> '{}'::jsonb or paciente is null
    or (gravar and (alvo_id is null or comando is null or not (entrada ? 'valor_novo')
      or (entrada->'valor_novo' <> 'null'::jsonb and not operacao.envelope_cifrado_valido(entrada->'valor_novo'))))
    -- A família sempre escreve um valor, no contato e no histórico.
    or (acao in ('incluir', 'corrigir') and (contato is null
      or jsonb_typeof(entrada->'valor') is distinct from 'object'
      or not operacao.envelope_cifrado_valido(entrada->'valor')
      or entrada->'valor_novo' = 'null'::jsonb))
    or (acao = 'incluir' and coalesce(entrada->>'contato_tipo', '') not in ('email', 'telefone'))
    or (acao = 'corrigir' and (esperada is null or esperada < 1 or esperada >= 2147483647
      or jsonb_typeof(entrada->'valor_anterior') is distinct from 'object'
      or not operacao.envelope_cifrado_valido(entrada->'valor_anterior')))
    or (acao = 'desfazer' and (revertida is null
      or jsonb_typeof(entrada->'valor_anterior') is distinct from 'object'
      or not operacao.envelope_cifrado_valido(entrada->'valor_anterior'))) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if bloqueios_auth.travar(ator, sessao_id::uuid) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  <<autorizar>>
  begin
    -- A chave do banco fecha só a família; a equipe mantém histórico e Desfazer.
    if familia and not (exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.portal_familia.contatos_familia_ativa' and valor = 'true'::jsonb)
      and exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.portal_familia.ativo' and valor = 'true'::jsonb)) then
      codigo := 'nao_encontrado';
      exit autorizar;
    end if;
    sessao := case when familia
      then coalesce(api.consultar_sessao_familiar_nativa(req), api.consultar_sessao_nativa(req))
      else api.consultar_sessao_nativa(req) end;
    if sessao->>'session_id' is distinct from sessao_id
      or sessao#>>'{usuario,id}' is distinct from ator::text
      or sessao#>>'{usuario,ativo}' is distinct from 'true' then
      codigo := 'nao_autenticado';
      exit autorizar;
    end if;
    perfil := sessao#>>'{usuario,perfil}';
    if (familia and perfil is distinct from 'familia')
      or (not familia and coalesce(perfil, '') not in ('profissional', 'administrador')) then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    -- Auth → paciente → vínculo, a ordem da revogação.
    if gravar then
      perform 1 from cadastro.paciente p where p.id = paciente for update;
    else
      perform 1 from cadastro.paciente p where p.id = paciente for share;
    end if;
    if not found then
      codigo := 'sem_permissao';
      exit autorizar;
    end if;
    if familia or perfil = 'profissional' then
      select a.id into vinculo from cadastro.acesso_paciente a
        where a.usuario_id = ator and a.paciente_id = paciente and a.revogada_em is null for share;
      if not found then
        codigo := 'sem_permissao';
        exit autorizar;
      end if;
    end if;
    if not familia and not cadastro.gere_caso(ator, paciente) then
      codigo := 'sem_permissao';
    end if;
  end autorizar;

  if codigo is null and gravar then
    -- Idempotência por (autor, comando), depois da trava do paciente.
    select x.* into registro from cadastro.alteracao_contato_familia x
      where x.autor_id = ator and x.comando_id = comando;
    if registro.id is not null then
      if registro.paciente_id is distinct from paciente
        or registro.tipo is distinct from (case acao when 'incluir' then 'inclusao'
          when 'corrigir' then 'correcao' else 'reversao' end)
        -- Na inclusão o ID do contato nasce a cada tentativa; vale o comando. Na correção, o contato.
        or (acao = 'corrigir' and registro.contato_id is distinct from contato)
        or (acao = 'desfazer' and registro.revertida_id is distinct from revertida) then
        codigo := 'conflito_idempotencia';
      else
        objeto_auditado := registro.id;
        repeticao := true;
      end if;
    elsif acao in ('incluir', 'corrigir') and (select count(*) from cadastro.alteracao_contato_familia x
        where x.autor_id = ator and x.tipo <> 'reversao'
          and x.criado_em > clock_timestamp() - interval '24 hours') >= 10 then
      codigo := 'limite_excedido';
    elsif acao = 'incluir' then
      if (select count(*) from cadastro.contato_paciente c
          where c.paciente_id = paciente and c.familia_usuario_id = ator) >= 4 then
        codigo := 'limite_excedido';
      else
        insert into cadastro.contato_paciente(id, paciente_id, tipo, valor_cifrado, familia_usuario_id)
          values (contato, paciente, entrada->>'contato_tipo', entrada->'valor', ator);
        insert into cadastro.alteracao_contato_familia(id, paciente_id, contato_id, contato_tipo, tipo,
            autor_id, vinculo_id, comando_id, valor_novo, envelope_contato)
          values (alvo_id, paciente, contato, entrada->>'contato_tipo', 'inclusao', ator, vinculo, comando,
            entrada->'valor_novo', entrada->'valor')
          returning * into registro;
        objeto_auditado := registro.id;
      end if;
    elsif acao = 'corrigir' then
      select c.id, c.tipo, c.versao, c.valor_cifrado into atual from cadastro.contato_paciente c
        where c.id = contato and c.paciente_id = paciente and c.familia_usuario_id = ator;
      if atual.id is null then
        codigo := 'nao_encontrado';
      elsif atual.versao is distinct from esperada then
        codigo := 'conflito_versao';
      else
        update cadastro.contato_paciente c set valor_cifrado = entrada->'valor', versao = c.versao + 1,
            atualizado_em = clock_timestamp()
          where c.id = contato;
        insert into cadastro.alteracao_contato_familia(id, paciente_id, contato_id, contato_tipo, tipo,
            autor_id, vinculo_id, comando_id, valor_anterior, valor_novo, envelope_contato,
            envelope_contato_anterior)
          values (alvo_id, paciente, contato, atual.tipo, 'correcao', ator, vinculo, comando,
            entrada->'valor_anterior', entrada->'valor_novo', entrada->'valor', atual.valor_cifrado)
          returning * into registro;
        objeto_auditado := registro.id;
      end if;
    else
      select x.* into origem from cadastro.alteracao_contato_familia x
        where x.id = revertida and x.paciente_id = paciente and x.tipo <> 'reversao';
      select c.id, c.valor_cifrado into atual from cadastro.contato_paciente c
        where c.id = origem.contato_id and c.paciente_id = paciente and c.familia_usuario_id is not null;
      if origem.id is null then
        codigo := 'nao_encontrado';
      elsif exists (select 1 from cadastro.alteracao_contato_familia r where r.revertida_id = origem.id)
        or atual.id is null or atual.valor_cifrado is distinct from origem.envelope_contato
        -- Correção volta ao anterior (histórico com valor); inclusão retira o contato (sem valor).
        or (origem.tipo = 'inclusao') is distinct from (entrada->'valor_novo' = 'null'::jsonb) then
        codigo := 'conflito_versao';
      else
        if origem.tipo = 'inclusao' then
          delete from cadastro.contato_paciente c where c.id = origem.contato_id;
        else
          -- O envelope anterior guardado pela correção, sem recifrar: a cadeia de Desfazer segue.
          update cadastro.contato_paciente c set valor_cifrado = origem.envelope_contato_anterior,
              versao = c.versao + 1, atualizado_em = clock_timestamp()
            where c.id = origem.contato_id;
        end if;
        insert into cadastro.alteracao_contato_familia(id, paciente_id, contato_id, contato_tipo, tipo,
            autor_id, comando_id, revertida_id, valor_anterior, valor_novo, envelope_contato)
          values (alvo_id, paciente, origem.contato_id, origem.contato_tipo, 'reversao', ator, comando,
            origem.id, entrada->'valor_anterior', nullif(entrada->'valor_novo', 'null'::jsonb),
            case when origem.tipo = 'correcao' then origem.envelope_contato_anterior end)
          returning * into registro;
        objeto_auditado := registro.id;
      end if;
    end if;
    if codigo is null then
      resposta := jsonb_build_object('alteracao', jsonb_build_object('id', registro.id,
        'contato_id', registro.contato_id, 'valor_novo', registro.valor_novo, 'repeticao', repeticao));
    end if;
  end if;

  if codigo is null and familia then
    -- Só os contatos desta conta; os da equipe e os de outras contas não aparecem.
    resposta := coalesce(resposta, '{}'::jsonb) || jsonb_build_object('paciente_id', paciente,
      'contatos', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo,
          'valor', c.valor_cifrado, 'versao', c.versao,
          'ultima_alteracao', (select jsonb_build_object('tipo', x.tipo, 'em', x.criado_em)
            from cadastro.alteracao_contato_familia x where x.contato_id = c.id
            order by x.criado_em desc, x.id desc limit 1))
        order by c.criado_em, c.id)
        from cadastro.contato_paciente c where c.paciente_id = paciente and c.familia_usuario_id = ator),
        '[]'::jsonb));
  elsif codigo is null then
    resposta := coalesce(resposta, '{}'::jsonb) || jsonb_build_object('itens', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'contato_id', x.contato_id,
          'contato_tipo', x.contato_tipo, 'tipo', x.tipo, 'criado_em', x.criado_em,
          'valor_anterior', x.valor_anterior, 'valor_novo', x.valor_novo,
          'desfeita', exists (select 1 from cadastro.alteracao_contato_familia r where r.revertida_id = x.id),
          'pode_desfazer', x.tipo <> 'reversao'
            and not exists (select 1 from cadastro.alteracao_contato_familia r where r.revertida_id = x.id)
            and exists (select 1 from cadastro.contato_paciente c where c.id = x.contato_id
              and c.valor_cifrado is not distinct from x.envelope_contato))
        order by x.criado_em desc, x.id desc)
      from (select * from cadastro.alteracao_contato_familia y where y.paciente_id = paciente
          and (acao <> 'historico' or revertida is null or y.id = revertida)
        order by y.criado_em desc, y.id desc limit 20) x), '[]'::jsonb));
  end if;

  if sessao#>>'{usuario,id}' = ator::text then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'contato_familia.' || acao, 'contato_familia',
        case when codigo is null then objeto_auditado end,
        case when codigo is null then paciente end,
        case when codigo is null then 'permitido' else 'negado' end, req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  return case when codigo is null then resposta else jsonb_build_object('erro', jsonb_build_object('codigo', codigo)) end;
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
    or numeric_value_out_of_range then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  -- Colisão dos IDs gerados pela Edge: mesmo conflito neutro da revisão.
  when unique_violation then
    return '{"erro":{"codigo":"conflito_versao"}}';
end $$;

revoke all on function api.contato_familia(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.contato_familia(jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_contato_familia_owner;
revoke ffcmapp_contato_familia_owner from current_user granted by current_user;

-- Aviso ao CM titular: mesmo tipo da 2C-1 (`cadastro_familia`), chave própria, sem conteúdo.
grant select (id, paciente_id, tipo, criado_em) on cadastro.alteracao_contato_familia to ffcmapp_avisos_owner;
create policy contato_familia_avisos on cadastro.alteracao_contato_familia for select
  to ffcmapp_avisos_owner
  using (exists (select 1 from cadastro.acesso_paciente a
    where a.paciente_id = alteracao_contato_familia.paciente_id));

do $$
declare
  projecao text;
  origem constant text := $trecho$  union all select * from relato$trecho$;
  braco constant text := $trecho$
  union all
  select l.paciente_id, l.destinatario_usuario_id, l.por_substituicao,
    'cadastro_familia', 'contato_familia:' || x.id::text, x.criado_em, null::text
  from lideranca l
  join cadastro.alteracao_contato_familia x on x.paciente_id = l.paciente_id
  where x.tipo <> 'reversao' and x.criado_em > now() - interval '30 days'$trecho$;
begin
  select prosrc into strict projecao from pg_proc
    where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure;
  if position('contato_familia' in projecao) = 0 then
    if length(projecao) - length(replace(projecao, origem, '')) <> length(origem)
      or position('cadastro_familia' in projecao) = 0 then
      raise exception 'PROJECAO_AVISOS_DIVERGENTE_CONTATOS_FAMILIA';
    end if;
    execute format('create or replace function cadastro.avisos_pessoa(p_usuario uuid, p_tarefas_disponiveis boolean)
      returns jsonb language sql stable security invoker set search_path = %L as %L', '',
      replace(projecao, origem, origem || braco));
  end if;
end $$;

revoke all on function cadastro.avisos_pessoa(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function cadastro.avisos_pessoa(uuid, boolean) to ffcmapp_avisos_owner;

do $$
declare dono regrole := 'ffcmapp_contato_familia_owner'::regrole;
begin
  if not exists (select 1 from pg_proc where oid = 'api.contato_familia(jsonb)'::regprocedure
      and proowner = dono and prosecdef and proconfig @> array['search_path=""', 'row_security=on'])
    or exists (select 1 from pg_roles where oid = dono and (rolbypassrls or rolsuper or rolcanlogin))
    or exists (select 1 from pg_auth_members where roleid = dono and (grantor = current_user::regrole
      or set_option or inherit_option))
    or (not (select rolsuper from pg_roles where rolname = current_user)
      and (pg_has_role(current_user, dono, 'SET') or pg_has_role(current_user, dono, 'USAGE')))
    or has_schema_privilege(dono, 'api', 'CREATE')
    or has_table_privilege(dono, 'cadastro.alteracao_contato_familia', 'UPDATE,DELETE')
    or has_table_privilege(dono, 'cadastro.paciente', 'DELETE,INSERT')
    or has_column_privilege(dono, 'cadastro.paciente', 'nome_cifrado', 'SELECT,UPDATE')
    or has_column_privilege(dono, 'cadastro.paciente', 'nome_preferencia_cifrado', 'SELECT,UPDATE')
    or has_function_privilege('anon', 'api.contato_familia(jsonb)', 'EXECUTE')
    or not exists (select 1 from pg_class where oid = 'cadastro.alteracao_contato_familia'::regclass
      and relrowsecurity and relforcerowsecurity)
    or not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.portal_familia.contatos_familia_ativa' and valor = 'false'::jsonb)
    or position('contato_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) = 0
    or position('contato_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid)'::regprocedure)) > 0 then
    raise exception 'CATALOGO_CONTATOS_FAMILIA_INVALIDO';
  end if;
end $$;
commit;
