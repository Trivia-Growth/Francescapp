-- Jornada #59, 2C-1 · a família edita o nome de preferência (decisão do dono de 14/12/2026).
--
-- Desenho aprovado (reports/francescapp-2b-2c/desenho.md, D2C-1 a D2C-5):
--   - A família vinculada (sessão dedicada ou conta gerenciada com perfil família) edita DIRETO
--     o nome de preferência do paciente. Nome civil, nascimento, situação, responsável, vínculos,
--     contatos da equipe e financeiro ficam fora (lista fechada de chaves e grant por coluna).
--   - Cada alteração vira uma linha imutável em `cadastro.alteracao_cadastro_familia`, com o
--     valor anterior e o novo cifrados pela Edge num domínio AAD próprio. O banco nunca vê texto.
--   - O CM titular recebe um aviso no sino (projeção, sem conteúdo) e a equipe que gere o caso
--     (`cadastro.gere_caso`: CM responsável com vínculo ou Administradora ativa) pode DESFAZER:
--     a reversão é uma nova linha; nada é apagado nem reescrito.
--   - Revisão otimista pela `versao` do paciente; idempotência por (autor, comando_id); limite de
--     10 alterações por conta em 24 h. Endereço não existe no cadastro (lacuna registrada).
--
-- Interruptores: `ffcm.portal_familia.edicao_cadastro_ativa` nasce `false` aqui, e a entrada da
-- Edge (`FFCM_CADASTRO_FAMILIA_ATIVADO`) nasce ausente. Sem os dois, nada é alcançável. A edição
-- da equipe (`operacao.editar_paciente_privado`, `ffcm.cadastro.edicao_ativa` e a barreira de
-- reserva) não muda.
--
-- Operação: NUNCA desligar `ffcm.portal_familia.edicao_cadastro_ativa` depois de ativar. A chave
-- fecha também o histórico e o "Desfazer" da equipe; para parar a família, desligue a entrada da
-- Edge (`FFCM_CADASTRO_FAMILIA_ATIVADO`), que só fecha as rotas.
--
-- Reversão completa e ensaiada: supabase/drafts/20261219980000_cadastro_familia_edicao_rollback.sql
-- (a prova `cadastro_familia_reversao_producao.sql` aplica, reverte e reaplica duas vezes). Ela
-- recusa rodar se houver histórico gravado, salvo descarte explícito; preserva os valores atuais
-- do cadastro e os eventos de auditoria; remove tudo o que esta migration criou.
begin;
set local lock_timeout = '5s';
-- Reaplicar sobre uma aplicação existente aborta sem mudar nada: reverta antes.
do $$
begin
  if to_regclass('cadastro.alteracao_cadastro_familia') is not null
    or to_regprocedure('api.cadastro_familia(jsonb)') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_cadastro_familia_owner')
    or exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.portal_familia.edicao_cadastro_ativa') then
    raise exception 'CADASTRO_FAMILIA_JA_APLICADA: reverta antes com supabase/drafts/20261219980000_cadastro_familia_edicao_rollback.sql';
  end if;
end $$;
-- Sem SET ou INHERIT automáticos ao criar o papel dono (mesma regra da 2A, A1/A2).
set local createrole_self_grant = '';

create table cadastro.alteracao_cadastro_familia (
  id uuid primary key,
  paciente_id uuid not null references cadastro.paciente(id),
  campo text not null check (campo = 'nome_preferencia'),
  tipo text not null check (tipo in ('familia', 'reversao')),
  autor_id uuid not null references public.usuario(id),
  -- Vínculo familiar vigente no momento da alteração; a reversão é ato da equipe, sem vínculo próprio.
  vinculo_id uuid,
  comando_id uuid not null,
  revertida_id uuid references cadastro.alteracao_cadastro_familia(id),
  versao_resultado integer not null check (versao_resultado > 1),
  -- Envelopes do histórico (AAD `cadastro.alteracao_cadastro_familia`); null = campo vazio.
  valor_anterior jsonb,
  valor_novo jsonb,
  -- Cópia exata do envelope gravado em `cadastro.paciente` por esta linha. Comparar com o vigente
  -- diz, sem decifrar, se o dado mudou de novo depois (base do "Desfazer" otimista).
  envelope_cadastro jsonb,
  criado_em timestamptz not null default clock_timestamp(),
  constraint alteracao_cadastro_familia_comando_uq unique (autor_id, comando_id),
  constraint alteracao_cadastro_familia_reversao_uq unique (revertida_id),
  constraint alteracao_cadastro_familia_vinculo_chk check ((tipo = 'familia') = (vinculo_id is not null)),
  constraint alteracao_cadastro_familia_revertida_chk check ((tipo = 'reversao') = (revertida_id is not null)),
  -- A família sempre escreve um valor; a reversão pode restaurar o vazio.
  constraint alteracao_cadastro_familia_valor_chk check ((
    (tipo = 'familia' and valor_novo is not null and envelope_cadastro is not null)
    or (tipo = 'reversao' and valor_anterior is not null
      and (valor_novo is null) = (envelope_cadastro is null))
  ) is true),
  constraint alteracao_cadastro_familia_envelopes_chk check ((
    (valor_anterior is null or operacao.envelope_cifrado_valido(valor_anterior))
    and (valor_novo is null or operacao.envelope_cifrado_valido(valor_novo))
    and (envelope_cadastro is null or operacao.envelope_cifrado_valido(envelope_cadastro))
  ) is true)
);
create index alteracao_cadastro_familia_paciente_idx
  on cadastro.alteracao_cadastro_familia (paciente_id, criado_em desc, id desc);
create index alteracao_cadastro_familia_autor_idx
  on cadastro.alteracao_cadastro_familia (autor_id, criado_em);

alter table cadastro.alteracao_cadastro_familia enable row level security;
alter table cadastro.alteracao_cadastro_familia force row level security;
revoke all on cadastro.alteracao_cadastro_familia from public, anon, authenticated, service_role;

create function cadastro.impedir_alteracao_cadastro_familia() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Alterações de cadastro pela família são imutáveis';
end $$;
revoke all on function cadastro.impedir_alteracao_cadastro_familia() from public, anon, authenticated, service_role;
create trigger alteracao_cadastro_familia_imutavel
  before update or delete on cadastro.alteracao_cadastro_familia
  for each row execute function cadastro.impedir_alteracao_cadastro_familia();

-- Nasce desligada. Ligar é decisão do dono, junto com a entrada da Edge.
insert into identidade.configuracao_sistema(id, chave, valor, tipo, rotulo, descricao, exposicao)
  values (gen_random_uuid(), 'ffcm.portal_familia.edicao_cadastro_ativa', 'false', 'booleano',
    'Família edita o nome de preferência',
    'Desligada até autorização. Ligada, a família vinculada corrige o nome de preferência pelo Portal; a equipe recebe aviso e pode desfazer. Não autoriza ninguém.',
    'servidor');

create role ffcmapp_cadastro_familia_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_cadastro_familia_owner to current_user with inherit false, set true granted by current_user;
grant usage, create on schema api to ffcmapp_cadastro_familia_owner;
grant usage on schema cadastro, auditoria, identidade, auth_privado, bloqueios_auth, operacao
  to ffcmapp_cadastro_familia_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid),
  cadastro.gere_caso(uuid,uuid), operacao.envelope_cifrado_valido(jsonb) to ffcmapp_cadastro_familia_owner;

-- Os papéis de origem concedem EXECUTE e conservam as filiações preexistentes (padrão A1/A2 da 2A).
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
    execute format('grant execute on function %s to ffcmapp_cadastro_familia_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'FILIACAO_TEMPORARIA_CADASTRO_FAMILIA';
      end if;
    end if;
  end loop;
end $$;

-- Grants mínimos por coluna. Nenhum DELETE; nenhuma coluna de identificação civil.
grant select, insert on cadastro.alteracao_cadastro_familia to ffcmapp_cadastro_familia_owner;
grant select (id, versao, nome_preferencia_cifrado),
  update (nome_preferencia_cifrado, versao, atualizado_em)
  on cadastro.paciente to ffcmapp_cadastro_familia_owner;
grant select (id, paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_cadastro_familia_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_cadastro_familia_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
  on auditoria.evento to ffcmapp_cadastro_familia_owner;

-- O papel só enxerga os vínculos vigentes do próprio ator; a trava não escreve.
create policy cadastro_familia_vinculo on cadastro.acesso_paciente for select
  to ffcmapp_cadastro_familia_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy cadastro_familia_vinculo_trava on cadastro.acesso_paciente for update
  to ffcmapp_cadastro_familia_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);
-- O paciente só é alcançado por quem tem vínculo vigente nele (a RPC exige o perfil família)
-- ou por quem gere o caso (desfazer).
create policy cadastro_familia_paciente on cadastro.paciente for select
  to ffcmapp_cadastro_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id)
    or cadastro.gere_caso((select auth_privado.uid()), id));
create policy cadastro_familia_paciente_alterar on cadastro.paciente for update
  to ffcmapp_cadastro_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id)
    or cadastro.gere_caso((select auth_privado.uid()), id))
  with check (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id)
    or cadastro.gere_caso((select auth_privado.uid()), id));
create policy cadastro_familia_interruptores on identidade.configuracao_sistema for select
  to ffcmapp_cadastro_familia_owner
  using (chave in ('ffcm.portal_familia.ativo', 'ffcm.portal_familia.edicao_cadastro_ativa'));
create policy cadastro_familia_historico on cadastro.alteracao_cadastro_familia for select
  to ffcmapp_cadastro_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = alteracao_cadastro_familia.paciente_id)
    or cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy cadastro_familia_registrar on cadastro.alteracao_cadastro_familia for insert
  to ffcmapp_cadastro_familia_owner
  with check (autor_id = (select auth_privado.uid())
    and ((tipo = 'familia' and exists (select 1 from cadastro.acesso_paciente a
        where a.id = alteracao_cadastro_familia.vinculo_id
          and a.paciente_id = alteracao_cadastro_familia.paciente_id))
      or (tipo = 'reversao' and cadastro.gere_caso((select auth_privado.uid()), paciente_id))));
create policy cadastro_familia_auditar on auditoria.evento for insert
  to ffcmapp_cadastro_familia_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'cadastro_familia'
    and acao in ('cadastro_familia.consultar', 'cadastro_familia.alterar',
      'cadastro_familia.historico', 'cadastro_familia.desfazer'));

set local role ffcmapp_cadastro_familia_owner;
create function api.cadastro_familia(p_transporte jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  entrada jsonb := p_transporte->'entrada';
  atestado jsonb := entrada->'atestado';
  acao text := entrada->>'acao';
  ator uuid := auth_privado.uid();
  sessao_id text := auth_privado.jwt()->>'session_id';
  familia boolean := acao in ('consultar', 'alterar');
  gravar boolean := acao in ('alterar', 'desfazer');
  permitidas text[];
  sessao jsonb;
  perfil text;
  req uuid;
  paciente uuid;
  vinculo uuid;
  alvo_id uuid;
  comando uuid;
  revertida uuid;
  esperada integer;
  emitido timestamptz;
  expira timestamptz;
  atual record;
  registro record;
  origem record;
  objeto_auditado uuid;
  repeticao boolean := false;
  estado jsonb;
  resposta jsonb;
  codigo text;
begin
  if ator is null or sessao_id is null or acao is null
    or acao not in ('consultar', 'alterar', 'historico', 'desfazer')
    or jsonb_typeof(entrada) is distinct from 'object'
    or pg_column_size(p_transporte) > 60000 then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  emitido := (atestado->>'emitido_em')::timestamptz;
  expira := (atestado->>'expira_em')::timestamptz;
  req := (entrada->>'request_id')::uuid;
  if not coalesce(atestado->>'operacao' = 'cadastro_familia.' || acao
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

  -- Lista fechada de chaves por ação: nome civil, nascimento, situação ou responsável nunca passam.
  permitidas := array['request_id', 'paciente_id', 'acao', 'atestado'] || case acao
    when 'alterar' then array['id', 'comando_id', 'campo', 'versao_esperada', 'valor', 'valor_novo', 'valor_anterior']
    when 'desfazer' then array['id', 'comando_id', 'alteracao_id', 'valor', 'valor_novo', 'valor_anterior']
    else array[]::text[] end;
  paciente := (entrada->>'paciente_id')::uuid;
  alvo_id := (entrada->>'id')::uuid;
  comando := (entrada->>'comando_id')::uuid;
  revertida := (entrada->>'alteracao_id')::uuid;
  esperada := (entrada->>'versao_esperada')::integer;
  -- `valor` vai para `cadastro.paciente` (AAD do campo); `valor_novo`/`valor_anterior` vão para o
  -- histórico (AAD próprio). JSON null = campo vazio: `valor` e `valor_novo` andam juntos.
  if entrada - permitidas <> '{}'::jsonb or paciente is null
    or (gravar and (alvo_id is null or comando is null
      or not (entrada ? 'valor') or not (entrada ? 'valor_novo') or not (entrada ? 'valor_anterior')
      or (entrada->'valor' = 'null'::jsonb) is distinct from (entrada->'valor_novo' = 'null'::jsonb)
      or (entrada->'valor' <> 'null'::jsonb and not operacao.envelope_cifrado_valido(entrada->'valor'))
      or (entrada->'valor_novo' <> 'null'::jsonb and not operacao.envelope_cifrado_valido(entrada->'valor_novo'))
      or (entrada->'valor_anterior' <> 'null'::jsonb
        and not operacao.envelope_cifrado_valido(entrada->'valor_anterior'))))
    -- A família sempre escreve um nome (pode partir do vazio).
    or (acao = 'alterar' and (entrada->>'campo' is distinct from 'nome_preferencia'
      or esperada is null or esperada < 1 or esperada >= 2147483647
      or entrada->'valor' = 'null'::jsonb))
    -- Desfazer devolve o anterior (que pode ser vazio) e guarda o valor da família como anterior.
    or (acao = 'desfazer' and (revertida is null or entrada->'valor_anterior' = 'null'::jsonb)) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if bloqueios_auth.travar(ator, sessao_id::uuid) is distinct from true then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;

  <<autorizar>>
  begin
    if not exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.portal_familia.edicao_cadastro_ativa' and valor = 'true'::jsonb)
      or (familia and not exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.portal_familia.ativo' and valor = 'true'::jsonb)) then
      codigo := 'nao_encontrado';
      exit autorizar;
    end if;
    -- Família: sessão dedicada ou conta gerenciada com perfil família, como nas outras rotas do
    -- Portal. Equipe: sessão nativa. O perfil e o vínculo são conferidos abaixo.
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
    -- Idempotência por (autor, comando). Depois da trava do paciente, então um retry concorrente
    -- enxerga a linha confirmada pelo primeiro pedido.
    select x.* into registro from cadastro.alteracao_cadastro_familia x
      where x.autor_id = ator and x.comando_id = comando;
    if registro.id is not null then
      if registro.paciente_id is distinct from paciente
        or registro.tipo is distinct from (case when acao = 'alterar' then 'familia' else 'reversao' end)
        or (acao = 'desfazer' and registro.revertida_id is distinct from revertida) then
        codigo := 'conflito_idempotencia';
      else
        objeto_auditado := registro.id;
        repeticao := true;
      end if;
    else
      select p.versao, p.nome_preferencia_cifrado as valor into atual from cadastro.paciente p where p.id = paciente;
      if acao = 'alterar' then
        if (select count(*) from cadastro.alteracao_cadastro_familia x
            where x.autor_id = ator and x.tipo = 'familia'
              and x.criado_em > clock_timestamp() - interval '24 hours') >= 10 then
          codigo := 'limite_excedido';
        elsif atual.versao is distinct from esperada
          -- O anterior informado precisa corresponder ao estado vigente (vazio ↔ null).
          or (atual.valor is null) is distinct from (entrada->'valor_anterior' = 'null'::jsonb) then
          codigo := 'conflito_versao';
        end if;
      else
        select x.* into origem from cadastro.alteracao_cadastro_familia x
          where x.id = revertida and x.paciente_id = paciente and x.tipo = 'familia';
        if origem.id is null then
          codigo := 'nao_encontrado';
        elsif exists (select 1 from cadastro.alteracao_cadastro_familia r where r.revertida_id = origem.id)
          or atual.valor is distinct from origem.envelope_cadastro
          or (origem.valor_anterior is null) is distinct from (entrada->'valor' = 'null'::jsonb) then
          codigo := 'conflito_versao';
        end if;
      end if;
      if codigo is null then
        update cadastro.paciente p
          set nome_preferencia_cifrado = nullif(entrada->'valor', 'null'::jsonb),
            versao = p.versao + 1, atualizado_em = clock_timestamp()
          where p.id = paciente;
        insert into cadastro.alteracao_cadastro_familia(id, paciente_id, campo, tipo, autor_id, vinculo_id,
            comando_id, revertida_id, versao_resultado, valor_anterior, valor_novo, envelope_cadastro)
          values (alvo_id, paciente, 'nome_preferencia',
            case when acao = 'alterar' then 'familia' else 'reversao' end, ator,
            case when acao = 'alterar' then vinculo end, comando,
            case when acao = 'desfazer' then revertida end, atual.versao + 1,
            nullif(entrada->'valor_anterior', 'null'::jsonb), nullif(entrada->'valor_novo', 'null'::jsonb),
            nullif(entrada->'valor', 'null'::jsonb))
          returning * into registro;
        objeto_auditado := registro.id;
      end if;
    end if;
    if codigo is null then
      -- No replay, a Edge decifra `valor_novo` e recusa se o texto pedido for outro.
      resposta := jsonb_build_object('alteracao', jsonb_build_object('id', registro.id,
        'valor_novo', registro.valor_novo, 'repeticao', repeticao));
    end if;
  end if;

  if codigo is null and (acao = 'consultar' or acao = 'alterar') then
    select jsonb_build_object('paciente_id', p.id, 'versao', p.versao,
        'nome_preferencia', p.nome_preferencia_cifrado,
        'ultima_alteracao', (select jsonb_build_object('tipo', x.tipo, 'em', x.criado_em,
            'por_voce', x.autor_id = ator)
          from cadastro.alteracao_cadastro_familia x where x.paciente_id = p.id
          order by x.criado_em desc, x.id desc limit 1))
      into estado from cadastro.paciente p where p.id = paciente;
    resposta := coalesce(resposta, '{}'::jsonb) || estado;
  elsif codigo is null then
    -- Histórico e desfazer: as 20 alterações mais recentes, com os envelopes para a Edge decifrar.
    resposta := coalesce(resposta, '{}'::jsonb) || jsonb_build_object('itens', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'campo', x.campo, 'tipo', x.tipo,
          'criado_em', x.criado_em, 'valor_anterior', x.valor_anterior, 'valor_novo', x.valor_novo,
          'desfeita', exists (select 1 from cadastro.alteracao_cadastro_familia r where r.revertida_id = x.id),
          'pode_desfazer', x.tipo = 'familia'
            and not exists (select 1 from cadastro.alteracao_cadastro_familia r where r.revertida_id = x.id)
            and x.envelope_cadastro is not distinct from p.nome_preferencia_cifrado)
        order by x.criado_em desc, x.id desc)
      from (select * from cadastro.alteracao_cadastro_familia y where y.paciente_id = paciente
        order by y.criado_em desc, y.id desc limit 20) x
      cross join cadastro.paciente p where p.id = paciente), '[]'::jsonb));
  end if;

  if sessao#>>'{usuario,id}' = ator::text then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, resultado, request_id)
      values (gen_random_uuid(), ator, 'cadastro_familia.' || acao, 'cadastro_familia',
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
  -- Colisão do ID da alteração gerado pela Edge: mesmo conflito neutro da revisão.
  when unique_violation then
    return '{"erro":{"codigo":"conflito_versao"}}';
end $$;

revoke all on function api.cadastro_familia(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.cadastro_familia(jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_cadastro_familia_owner;
revoke ffcmapp_cadastro_familia_owner from current_user granted by current_user;

-- Aviso ao CM titular (projeção, sem conteúdo) ------------------------------------------------
-- Mesmo método da 3A (20261219400000): o tipo novo entra na marca de leitura, na projeção v2
-- (`cadastro.avisos_pessoa(uuid,boolean)`, a que recebe `tarefas_disponiveis`) e na lista de
-- tipos que podem ser marcados como lidos. O cliente legado (projeção de um argumento) não recebe
-- o tipo novo; a Edge ainda o filtra para clientes da versão 2 do contrato de avisos.
grant select (id, paciente_id, tipo, criado_em) on cadastro.alteracao_cadastro_familia to ffcmapp_avisos_owner;
create policy cadastro_familia_avisos on cadastro.alteracao_cadastro_familia for select
  to ffcmapp_avisos_owner
  using (exists (select 1 from cadastro.acesso_paciente a
    where a.paciente_id = alteracao_cadastro_familia.paciente_id));

do $$
declare
  expressao text;
  comentario text;
  validado boolean;
begin
  select pg_get_expr(c.conbin, c.conrelid), obj_description(c.oid, 'pg_constraint'), c.convalidated
    into strict expressao, comentario, validado
    from pg_constraint c
    where c.conrelid = 'cadastro.aviso_leitura'::regclass
      and c.conname = 'aviso_leitura_tipo_check' and c.contype = 'c';
  if position(quote_literal('cadastro_familia') in expressao) = 0 then
    alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
    -- `not valid` + `validate`: a varredura não segura a tabela em modo exclusivo.
    execute format('alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check
      check ((%s) or tipo = %L) not valid', expressao, 'cadastro_familia');
    alter table cadastro.aviso_leitura validate constraint aviso_leitura_tipo_check;
    execute format('comment on constraint aviso_leitura_tipo_check on cadastro.aviso_leitura is %L',
      jsonb_build_object('expressao_anterior', expressao, 'comentario_anterior', comentario,
        'validado_anterior', validado)::text);
  end if;
end $$;

do $$
declare
  projecao text;
  operacao text := pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure);
  origem constant text := $trecho$  union all select * from relato$trecho$;
  marcar constant text := $trecho$'relato_em_atencao', 'vinculo_profissional')$trecho$;
  versionado constant text := $trecho$or (tipo = 'vinculo_profissional' and not (e ? 'tarefas_disponiveis'))$trecho$;
begin
  select prosrc into strict projecao from pg_proc
    where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure;
  if position('cadastro_familia' in projecao) = 0 then
    if length(projecao) - length(replace(projecao, origem, '')) <> length(origem) then
      raise exception 'PROJECAO_AVISOS_DIVERGENTE_CADASTRO_FAMILIA';
    end if;
    -- Uma alteração da família dos últimos 30 dias vira um aviso para quem lidera o caso
    -- (titular, ou quem o substitui). A chave é a própria alteração; o teor fica na origem.
    projecao := replace(projecao, origem, origem || $trecho$
  union all
  select l.paciente_id, l.destinatario_usuario_id, l.por_substituicao,
    'cadastro_familia', 'cadastro_familia:' || x.id::text, x.criado_em, null::text
  from lideranca l
  join cadastro.alteracao_cadastro_familia x on x.paciente_id = l.paciente_id
  where x.tipo = 'familia' and x.criado_em > now() - interval '30 days'$trecho$);
    execute format('create or replace function cadastro.avisos_pessoa(p_usuario uuid, p_tarefas_disponiveis boolean)
      returns jsonb language sql stable security invoker set search_path = %L as %L', '', projecao);
  end if;
  if position('cadastro_familia' in operacao) = 0 then
    if length(operacao) - length(replace(operacao, marcar, '')) <> length(marcar)
      or length(operacao) - length(replace(operacao, versionado, '')) <> length(versionado) then
      raise exception 'MARCACAO_AVISOS_DIVERGENTE_CADASTRO_FAMILIA';
    end if;
    operacao := replace(operacao, marcar, $trecho$'relato_em_atencao', 'vinculo_profissional', 'cadastro_familia')$trecho$);
    operacao := replace(operacao, versionado,
      $trecho$or (tipo in ('vinculo_profissional', 'cadastro_familia') and not (e ? 'tarefas_disponiveis'))$trecho$);
    execute operacao;
  end if;
end $$;

revoke all on function cadastro.avisos_pessoa(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function cadastro.avisos_pessoa(uuid, boolean) to ffcmapp_avisos_owner;

-- Pós-condições de catálogo (padrão da 2A).
do $$
declare dono regrole := 'ffcmapp_cadastro_familia_owner'::regrole;
begin
  if not exists (select 1 from pg_proc where oid = 'api.cadastro_familia(jsonb)'::regprocedure
      and proowner = dono and prosecdef and proconfig @> array['search_path=""', 'row_security=on'])
    or exists (select 1 from pg_roles where oid = dono and (rolbypassrls or rolsuper or rolcanlogin))
    or exists (select 1 from pg_auth_members where roleid = dono and (grantor = current_user::regrole
      or set_option or inherit_option))
    or (not (select rolsuper from pg_roles where rolname = current_user)
      and (pg_has_role(current_user, dono, 'SET') or pg_has_role(current_user, dono, 'USAGE')))
    or has_schema_privilege(dono, 'api', 'CREATE')
    or has_table_privilege(dono, 'cadastro.alteracao_cadastro_familia', 'UPDATE,DELETE')
    or has_table_privilege(dono, 'cadastro.paciente', 'DELETE,INSERT')
    or has_column_privilege(dono, 'cadastro.paciente', 'nome_cifrado', 'SELECT,UPDATE')
    or has_column_privilege(dono, 'cadastro.paciente', 'data_nascimento_cifrada', 'SELECT,UPDATE')
    or has_function_privilege('anon', 'api.cadastro_familia(jsonb)', 'EXECUTE')
    or not exists (select 1 from pg_class where oid = 'cadastro.alteracao_cadastro_familia'::regclass
      and relrowsecurity and relforcerowsecurity)
    or not exists (select 1 from identidade.configuracao_sistema
      where chave = 'ffcm.portal_familia.edicao_cadastro_ativa' and valor = 'false'::jsonb)
    or position('cadastro_familia' in pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure)) = 0
    or position('cadastro_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) = 0
    or position('cadastro_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid)'::regprocedure)) > 0 then
    raise exception 'CATALOGO_CADASTRO_FAMILIA_INVALIDO';
  end if;
end $$;
commit;
