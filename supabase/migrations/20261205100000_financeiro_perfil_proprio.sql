begin;
set local lock_timeout = '5s';
-- Fatia 7 das jornadas (Orca 27). Decisão D1 do dono de 04/12/2026: o Financeiro vira PERFIL
-- DE CONTA PRÓPRIO, `financeiro`, com escopo só financeiro em todos os casos e sem acesso
-- clínico, sem exigir vínculo com o caso.
--
-- O que muda:
--   1. `public.usuario.perfil` e `identidade.concessao_equipe.perfil` admitem `financeiro`. A
--      sessão (Google Workspace e técnica) já devolve o perfil da concessão sem lista fixa;
--      `operacao.criar_concessao_equipe_privado` passa a aceitar convite com esse perfil.
--   2. Audiência financeira (`operacao.financeiro_audiencia_privada`): o perfil `financeiro`
--      entra ao lado do administrador. A marca `habilitado_financeiro` do profissional continua
--      valendo até a conversão (contas de produção não mudam sozinhas).
--   3. Despesa: o perfil `financeiro` alcança todos os casos, como o administrador (gate da
--      RPC e policy RESTRICTIVE de `financeiro.despesa_lancamento`, que também cobre o
--      comprovante no Storage). O profissional habilitado continua precisando de vínculo
--      (regra de 02/12/2026, 20261202160000).
--   4. `api.financeiro_catalogo_privado`: equipe e casos por NOME (cifrado; a Edge decifra) para
--      trocar os campos de identificador da tela. Só identificação: nenhum dado clínico.
--   5. `api.financeiro_conversao_privado`: ação do Administrador que converte uma conta
--      profissional habilitada no financeiro em conta `financeiro`. Exige que a conta não tenha
--      vínculo de caso vigente nem acesso gerenciado, e encerra as sessões abertas dela.
--   6. Gatilho em `cadastro.acesso_paciente`: conta `financeiro` nunca tem vínculo de caso
--      vigente. Fecha, no dado, todo caminho clínico que autoriza só por vínculo (turno,
--      anexos, recibos) e a corrida entre conceder vínculo e converter a conta.
--
-- O que NÃO muda: nenhuma função clínica é reescrita; só o gate comum de turno ganha a recusa
-- explícita do perfil (ver abaixo). Diário, Anamnese, Plano, Saúde, Turno,
-- Tarefas e a Carteira autorizam por lista fechada de perfis (`administrador`, `profissional`
-- ou só `profissional`), então o perfil novo fica fora delas por ausência, provado em
-- supabase/tests/financeiro_perfil_proprio_producao.sql. A concessão de vínculo de caso
-- (`ffcmapp_conceder_acesso_owner`) só enxerga destinatário profissional ou administrador.
--
-- Reversão: supabase/drafts/rollback_financeiro_perfil_proprio.sql. Impacto (só leitura):
-- supabase/drafts/impacto_financeiro_perfil_proprio.sql. Nenhum dos dois roda sem o dono.

-- 1. Perfil de conta ------------------------------------------------------------------------
alter table public.usuario drop constraint usuario_perfil_check;
alter table public.usuario add constraint usuario_perfil_check
  check (perfil in ('administrador', 'profissional', 'familia', 'financeiro'));
alter table identidade.concessao_equipe drop constraint concessao_equipe_perfil_check;
alter table identidade.concessao_equipe add constraint concessao_equipe_perfil_check
  check (perfil in ('administrador', 'profissional', 'financeiro'));

-- Troca de trecho de corpo de função, conferida: a âncora precisa aparecer exatamente o número
-- de vezes esperado. Corpo, dono, ACL, SECURITY e configuração ficam como estavam; só o trecho
-- muda. Já aplicado (âncora ausente e substituto presente) é aceito, para reexecução.
create function pg_temp.fp_trocar(p_assinatura text, p_antes text, p_depois text, p_vezes integer)
returns void language plpgsql as $f$
declare
  alvo oid := to_regprocedure(p_assinatura); fonte text; dono text; esquema text;
  migrador text := current_user; vezes integer; tinha_set boolean; tinha_create boolean;
begin
  if alvo is null then raise exception 'FP_FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, r.rolname, n.nspname into fonte, dono, esquema
    from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  vezes := (length(fonte) - length(replace(fonte, p_antes, ''))) / length(p_antes);
  if vezes = 0 and position(p_depois in fonte) > 0 then return; end if;
  if vezes <> p_vezes then
    raise exception 'FP_ANCORA_DIVERGENTE: % (% de %)', p_assinatura, vezes, p_vezes;
  end if;
  tinha_set := pg_has_role(migrador, dono, 'SET');
  if not tinha_set then
    if exists(select 1 from pg_auth_members m where m.roleid = dono::regrole
      and m.member = migrador::regrole and m.grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET: %', dono;
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
  end if;
  tinha_create := has_schema_privilege(dono, esquema, 'CREATE');
  if not tinha_create then execute format('grant create on schema %I to %I', esquema, dono); end if;
  perform set_config('role', dono, true);
  execute replace(pg_get_functiondef(alvo), fonte, replace(fonte, p_antes, p_depois));
  perform set_config('role', migrador, true);
  if not tinha_create then execute format('revoke create on schema %I from %I', esquema, dono); end if;
  if not tinha_set then
    execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
  end if;
end $f$;

-- Convite de equipe com o perfil novo (só Google Workspace, como hoje).
select pg_temp.fp_trocar('operacao.criar_concessao_equipe_privado(jsonb)',
  $a$coalesce(e->>'perfil','') not in ('administrador','profissional')$a$,
  $d$coalesce(e->>'perfil','') not in ('administrador','profissional','financeiro')$d$, 1);

-- 2. Audiência financeira: administrador, perfil financeiro ou profissional ainda marcado.
select pg_temp.fp_trocar('operacao.financeiro_audiencia_privada(uuid,uuid)',
  $a$and (c.perfil = 'administrador' or c.habilitado_financeiro) for share;$a$,
  $d$and (c.perfil in ('administrador', 'financeiro') or c.habilitado_financeiro) for share;$d$, 2);

-- Gate comum das operações de turno (execução, anexos, ficha de plantão, localização,
-- relatório, recibo de exportação): autoriza por vínculo, sem lista de perfil. A conta
-- Financeiro é recusada aqui também, além do gatilho que a impede de ter vínculo.
select pg_temp.fp_trocar('operacao.autorizar_execucao_turno(jsonb,text[])',
  $a$if ctx is null then raise insufficient_privilege;end if;$a$,
  $d$if ctx is null or ctx->>'perfil' = 'financeiro' then raise insufficient_privilege;end if;$d$, 1);

-- 3. Despesa: o perfil financeiro alcança todos os casos, sem vínculo.
select pg_temp.fp_trocar('operacao.financeiro_despesa_privada(jsonb)',
  $a$where u.id = ator and u.ativo and u.perfil = 'administrador')$a$,
  $d$where u.id = ator and u.ativo and u.perfil in ('administrador', 'financeiro'))$d$, 2);

drop policy if exists financeiro_owner_despesa_vinculo on financeiro.despesa_lancamento;
create policy financeiro_owner_despesa_vinculo on financeiro.despesa_lancamento as restrictive for all to ffcmapp_financeiro_owner
 using (
  exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil in ('administrador','financeiro'))
  or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
   and ap.paciente_id=financeiro.despesa_lancamento.paciente_id and ap.revogada_em is null))
 with check (
  exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil in ('administrador','financeiro'))
  or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
   and ap.paciente_id=financeiro.despesa_lancamento.paciente_id and ap.revogada_em is null));

-- 4. Catálogo do financeiro ---------------------------------------------------------------
-- Papel próprio: enxerga identificação da equipe e o nome cifrado dos casos, nada além. Não
-- recebe select em nenhuma tabela clínica (diário, anamnese, plano, saúde, turno, tarefa).
create role ffcmapp_financeiro_catalogo_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_financeiro_catalogo_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_financeiro_catalogo_owner;
grant usage on schema public, identidade, cadastro, operacao, auditoria, auth_privado to ffcmapp_financeiro_catalogo_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt() to ffcmapp_financeiro_catalogo_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_financeiro_catalogo_owner;
grant select (id, usuario_id, perfil, estado, email_cifrado, criada_em) on identidade.concessao_equipe to ffcmapp_financeiro_catalogo_owner;
grant select (id, nome_cifrado, criado_em) on cadastro.paciente to ffcmapp_financeiro_catalogo_owner;
grant select (usuario_id, paciente_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_financeiro_catalogo_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id) on auditoria.evento to ffcmapp_financeiro_catalogo_owner;
create policy financeiro_catalogo_usuario on public.usuario for select to ffcmapp_financeiro_catalogo_owner using (true);
-- Vinculadas e encerradas: quem saiu ou foi convertido continua escolhível para consultar o
-- histórico (apuração de turnos antigos); a tela separa quem pode receber valor novo.
create policy financeiro_catalogo_concessao on identidade.concessao_equipe for select to ffcmapp_financeiro_catalogo_owner
  using (estado in ('vinculada', 'revogada') and usuario_id is not null);
create policy financeiro_catalogo_paciente on cadastro.paciente for select to ffcmapp_financeiro_catalogo_owner using (true);
create policy financeiro_catalogo_acesso on cadastro.acesso_paciente for select to ffcmapp_financeiro_catalogo_owner
  using (usuario_id = (select auth_privado.uid()));
create policy financeiro_catalogo_auditoria on auditoria.evento for insert to ffcmapp_financeiro_catalogo_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'catalogo_financeiro'
    and acao = 'api.listar_catalogo_financeiro');

create function api.financeiro_catalogo_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
#variable_conflict use_variable
declare
  e jsonb := p_transporte->'entrada'; ctx jsonb; ator uuid; sessao uuid; req uuid; acao text;
  fim timestamptz; perfil_ator text; equipe jsonb; casos jsonb;
begin
  ctx := operacao.financeiro_atestado_privada(p_transporte, array['api.listar_catalogo_financeiro']);
  if ctx is null then raise exception using errcode = '42501', message = 'SEM_PERMISSAO'; end if;
  ator := (ctx->>'ator')::uuid; sessao := (ctx->>'sessao')::uuid;
  req := (ctx->>'request_id')::uuid; acao := ctx->>'operacao';
  fim := (ctx->>'expira_em')::timestamptz;
  if e - array['request_id', 'atestado'] <> '{}'::jsonb then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  if not operacao.financeiro_audiencia_privada(ator, sessao) or fim <= clock_timestamp() then
    if exists(select 1 from public.usuario where id = ator) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'catalogo_financeiro', null, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;
  select u.perfil into perfil_ator from public.usuario u where u.id = ator and u.ativo;
  -- O e-mail cifrado vai só para a Edge, que o reduz a um rótulo de nome; a interface não
  -- recebe o endereço.
  -- Uma linha por pessoa: a concessão mais recente. `ativo` diz se pode receber lançamento
  -- novo (conta ativa e concessão vinculada no perfil atual); as demais servem ao histórico.
  select coalesce(jsonb_agg(jsonb_build_object('usuario_id', q.usuario_id, 'concessao_id', q.id,
      'perfil', q.perfil, 'ativo', q.ativo, 'email_cifrado', q.email_cifrado) order by q.criada_em, q.id), '[]'::jsonb)
    into equipe
    from (select distinct on (c.usuario_id) c.id, c.usuario_id, u.perfil, c.email_cifrado, c.criada_em,
        (u.ativo and c.estado = 'vinculada' and u.perfil = c.perfil) as ativo
      from identidade.concessao_equipe c join public.usuario u on u.id = c.usuario_id
      where u.perfil in ('administrador', 'profissional', 'financeiro')
      order by c.usuario_id, (c.estado = 'vinculada') desc, c.criada_em desc, c.id limit 500) q;
  -- Casos: todos para administrador e financeiro; o profissional ainda marcado vê só os casos
  -- com vínculo vigente (regra de 02/12/2026). Só identificador e nome cifrado.
  select coalesce(jsonb_agg(jsonb_build_object('paciente_id', q.id, 'nome_cifrado', q.nome_cifrado)
      order by q.criado_em, q.id), '[]'::jsonb)
    into casos
    from (select p.id, p.nome_cifrado, p.criado_em from cadastro.paciente p
      where perfil_ator in ('administrador', 'financeiro')
        or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id = ator
          and ap.paciente_id = p.id and ap.revogada_em is null)
      order by p.criado_em, p.id limit 1000) q;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(gen_random_uuid(), ator, acao, 'catalogo_financeiro', null, 'permitido', req);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  return jsonb_build_object('ok', true, 'dados', jsonb_build_object('equipe', equipe, 'casos', casos), 'request_id', req);
end $$;
revoke all on function api.financeiro_catalogo_privado(jsonb) from public, anon, authenticated, service_role;
alter function api.financeiro_catalogo_privado(jsonb) owner to ffcmapp_financeiro_catalogo_owner;

-- 5. Conversão de conta pelo Administrador -------------------------------------------------
-- Converte uma concessão de profissional marcada no financeiro em conta `financeiro`. O gate
-- é a audiência financeira (sessão, concessão e conta vigentes) mais o perfil administrador
-- do ator: só o Administrador converte. Não decifra nada e não toca em dado clínico.
create role ffcmapp_financeiro_conversao_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_financeiro_conversao_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_financeiro_conversao_owner;
grant usage on schema public, identidade, cadastro, operacao, auditoria, auth_privado to ffcmapp_financeiro_conversao_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes() to ffcmapp_financeiro_conversao_owner;
grant select (id, perfil, ativo, versao), update (perfil, versao, atualizado_em) on public.usuario to ffcmapp_financeiro_conversao_owner;
grant select (id, usuario_id, perfil, estado, habilitado_financeiro, habilitado_plano_crise,
    habilitacao_financeira_versao, versao, email_cifrado),
  update (perfil, habilitado_financeiro, habilitacao_financeira_versao, habilitacao_financeira_por_usuario_id,
    habilitacao_financeira_em, versao, atualizada_em)
  on identidade.concessao_equipe to ffcmapp_financeiro_conversao_owner;
grant select (usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_financeiro_conversao_owner;
-- Acesso gerenciado deriva o perfil de `funcao` na admissão: converter só a concessão deixaria
-- a pessoa sem entrar. Lido só para recusar.
grant usage on schema identidade to ffcmapp_financeiro_conversao_owner;
grant select (usuario_id, concessao_id) on identidade.acesso_gerenciado to ffcmapp_financeiro_conversao_owner;
create policy financeiro_conversao_acesso_gerenciado on identidade.acesso_gerenciado for select to ffcmapp_financeiro_conversao_owner using (true);
grant select (session_id, usuario_id, revogada_em, encerrada_em), update (encerrada_em) on identidade.sessao to ffcmapp_financeiro_conversao_owner;
grant select, insert, delete on operacao.requisicao to ffcmapp_financeiro_conversao_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id) on auditoria.evento to ffcmapp_financeiro_conversao_owner;
create policy financeiro_conversao_usuario on public.usuario for select to ffcmapp_financeiro_conversao_owner using (true);
-- Só a troca para `financeiro` passa; nenhuma outra escrita de perfil.
create policy financeiro_conversao_usuario_update on public.usuario for update to ffcmapp_financeiro_conversao_owner
  using (perfil = 'profissional' and id <> (select auth_privado.uid())) with check (perfil = 'financeiro');
create policy financeiro_conversao_concessao on identidade.concessao_equipe for select to ffcmapp_financeiro_conversao_owner using (true);
create policy financeiro_conversao_concessao_update on identidade.concessao_equipe for update to ffcmapp_financeiro_conversao_owner
  using (perfil = 'profissional' and estado = 'vinculada' and habilitado_financeiro)
  with check (perfil = 'financeiro' and not habilitado_financeiro);
create policy financeiro_conversao_acesso on cadastro.acesso_paciente for select to ffcmapp_financeiro_conversao_owner using (true);
create policy financeiro_conversao_sessao on identidade.sessao for select to ffcmapp_financeiro_conversao_owner using (true);
create policy financeiro_conversao_sessao_update on identidade.sessao for update to ffcmapp_financeiro_conversao_owner
  using (revogada_em is null and encerrada_em is null and usuario_id <> (select auth_privado.uid()))
  with check (encerrada_em is not null);
create policy financeiro_conversao_requisicao on operacao.requisicao to ffcmapp_financeiro_conversao_owner
  using (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.converter_conta_financeiro')
  with check (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.converter_conta_financeiro');
create policy financeiro_conversao_auditoria on auditoria.evento for insert to ffcmapp_financeiro_conversao_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'concessao_equipe'
    and acao = 'api.converter_conta_financeiro');

create function api.financeiro_conversao_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
#variable_conflict use_variable
declare
  e jsonb := p_transporte->'entrada'; ctx jsonb; ator uuid; sessao uuid; req uuid; acao text;
  fim timestamptz; alvo uuid; auditoria_id uuid; esperada integer; anterior operacao.requisicao;
  c record; repeticao boolean := false; codigo text;
begin
  ctx := operacao.financeiro_atestado_privada(p_transporte, array['api.converter_conta_financeiro']);
  if ctx is null then raise exception using errcode = '42501', message = 'SEM_PERMISSAO'; end if;
  ator := (ctx->>'ator')::uuid; sessao := (ctx->>'sessao')::uuid;
  req := (ctx->>'request_id')::uuid; acao := ctx->>'operacao';
  fim := (ctx->>'expira_em')::timestamptz;
  if e - array['request_id', 'concessao_id', 'versao_esperada', 'chave_idempotencia',
      'digest_idempotencia', 'auditoria_id', 'atestado'] <> '{}'::jsonb
    or jsonb_typeof(e->'versao_esperada') is distinct from 'number'
    or coalesce(e->>'versao_esperada', '') !~ '^(0|[1-9][0-9]{0,8})$'
    or coalesce(length(btrim(e->>'chave_idempotencia')) between 1 and 256, false) is not true
    or coalesce(e->>'digest_idempotencia', '') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  begin
    alvo := (e->>'concessao_id')::uuid; auditoria_id := (e->>'auditoria_id')::uuid;
  exception when invalid_text_representation then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end;
  if alvo is null or auditoria_id is null then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  esperada := (e->>'versao_esperada')::integer;
  if not operacao.financeiro_audiencia_privada(ator, sessao)
    or not exists(select 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = 'administrador')
    or fim <= clock_timestamp() then
    if exists(select 1 from public.usuario where id = ator) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'concessao_equipe', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;
  insert into operacao.requisicao(id, ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id, resultado_versao)
    values(gen_random_uuid(), ator, acao, e->>'chave_idempotencia', e->>'digest_idempotencia', 'concluida', alvo, esperada + 1)
    on conflict (ator_usuario_id, operacao, chave_idempotencia) do nothing returning * into anterior;
  if not found then
    select * into anterior from operacao.requisicao r where r.ator_usuario_id = ator
      and r.operacao = acao and r.chave_idempotencia = e->>'chave_idempotencia';
    if anterior.digest_entrada is distinct from e->>'digest_idempotencia' or anterior.estado is distinct from 'concluida'
      or anterior.resultado_id is distinct from alvo or anterior.resultado_versao is distinct from esperada + 1
      or not exists(select 1 from identidade.concessao_equipe x where x.id = alvo and x.perfil = 'financeiro') then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'concessao_equipe', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito_idempotencia'), 'request_id', req);
    end if;
    repeticao := true;
  else
    select x.usuario_id, x.perfil, x.estado, x.habilitado_financeiro, x.habilitado_plano_crise,
        x.habilitacao_financeira_versao, x.versao
      into c from identidade.concessao_equipe x where x.id = alvo for update;
    -- A conta é travada ANTES de ler os vínculos: a concessão de vínculo trava a mesma linha
    -- (`for share`) antes de inserir, então as duas operações se serializam. Se o vínculo
    -- chegar primeiro, a leitura abaixo o vê; se a conversão chegar primeiro, a concessão
    -- relê a conta já como `financeiro` e o gatilho do item 6 recusa o vínculo.
    if found and c.usuario_id is not null then
      perform 1 from public.usuario u where u.id = c.usuario_id for update;
    end if;
    -- Só a concessão de profissional vinculada e marcada no financeiro, na versão que a tela
    -- mostrou, de outra pessoa, com conta ativa e sem marca de crise.
    codigo := case
      when not found or c.usuario_id is null or c.usuario_id = ator or c.perfil <> 'profissional'
        or c.estado <> 'vinculada' or not c.habilitado_financeiro or c.habilitado_plano_crise
        or c.habilitacao_financeira_versao <> esperada
        or not exists(select 1 from public.usuario u where u.id = c.usuario_id and u.ativo and u.perfil = 'profissional')
        or exists(select 1 from identidade.acesso_gerenciado g where g.usuario_id = c.usuario_id or g.concessao_id = alvo)
        then 'conflito'
      -- Conta financeira não fica com caso: os vínculos são revogados antes, pela Equipe do caso.
      when exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id = c.usuario_id and ap.revogada_em is null)
        then 'vinculo_ativo'
      end;
    if codigo is not null then
      delete from operacao.requisicao where id = anterior.id;
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'concessao_equipe', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', codigo), 'request_id', req);
    end if;
    update public.usuario set perfil = 'financeiro', versao = versao + 1, atualizado_em = clock_timestamp()
      where id = c.usuario_id and perfil = 'profissional';
    if not found then raise exception using errcode = '40001', message = 'CONVERSAO_CONCORRENTE'; end if;
    update identidade.concessao_equipe set perfil = 'financeiro', habilitado_financeiro = false,
        habilitacao_financeira_versao = c.habilitacao_financeira_versao + 1,
        habilitacao_financeira_por_usuario_id = ator, habilitacao_financeira_em = clock_timestamp(),
        versao = c.versao + 1, atualizada_em = clock_timestamp()
      where id = alvo and habilitacao_financeira_versao = esperada;
    if not found then raise exception using errcode = '40001', message = 'CONVERSAO_CONCORRENTE'; end if;
    -- As sessões abertas carregam o perfil antigo: encerradas, a pessoa entra de novo já como
    -- Financeiro, com a lateral própria.
    update identidade.sessao set encerrada_em = greatest(clock_timestamp(), admitida_em)
      where usuario_id = c.usuario_id and revogada_em is null and encerrada_em is null;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(case when repeticao then gen_random_uuid() else auditoria_id end, ator, acao, 'concessao_equipe', alvo, 'permitido', req);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  if fim <= clock_timestamp() then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  return jsonb_build_object('ok', true, 'repeticao', repeticao, 'request_id', req,
    'dados', (select jsonb_build_object('concessao_id', x.id, 'usuario_id', x.usuario_id, 'perfil', x.perfil,
      'versao', x.habilitacao_financeira_versao) from identidade.concessao_equipe x where x.id = alvo));
end $$;
revoke all on function api.financeiro_conversao_privado(jsonb) from public, anon, authenticated, service_role;
alter function api.financeiro_conversao_privado(jsonb) owner to ffcmapp_financeiro_conversao_owner;

-- `admitida_em` é lida no update das sessões.
grant select (admitida_em) on identidade.sessao to ffcmapp_financeiro_conversao_owner;

-- 6. Conta Financeiro sem vínculo de caso -------------------------------------------------
create function cadastro.acesso_paciente_sem_conta_financeira() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.revogada_em is null
    and exists(select 1 from public.usuario u where u.id = new.usuario_id and u.perfil = 'financeiro') then
    raise exception using errcode = '42501', message = 'CONTA_FINANCEIRA_SEM_VINCULO';
  end if;
  return new;
end $$;
revoke all on function cadastro.acesso_paciente_sem_conta_financeira() from public, anon, authenticated, service_role;
create trigger acesso_paciente_sem_conta_financeira before insert or update of usuario_id, revogada_em
  on cadastro.acesso_paciente for each row execute function cadastro.acesso_paciente_sem_conta_financeira();

-- EXECUTE dos auxiliares de atestado e audiência pertence ao dono da audiência.
select set_config('ffcmapp.fp_migrador', current_user, true);
select set_config('ffcmapp.fp_tinha_audiencia', pg_has_role(current_user, 'ffcmapp_financeiro_audiencia_owner', 'SET')::text, true);
do $$ begin
  if current_setting('ffcmapp.fp_tinha_audiencia') = 'false' then
    if exists(select 1 from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member join pg_roles g on g.oid = m.grantor
      where r.rolname = 'ffcmapp_financeiro_audiencia_owner' and u.rolname = current_user and g.rolname = current_user) then
      raise exception 'MEMBERSHIP_AUDIENCIA_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_financeiro_audiencia_owner to %I with inherit false, set true granted by %I', current_user, current_user);
  end if;
end $$;
set local role ffcmapp_financeiro_audiencia_owner;
grant execute on function operacao.financeiro_atestado_privada(jsonb, text[]), operacao.financeiro_audiencia_privada(uuid, uuid)
  to ffcmapp_financeiro_catalogo_owner, ffcmapp_financeiro_conversao_owner;
select set_config('role', current_setting('ffcmapp.fp_migrador'), true);
do $$ begin
  if current_setting('ffcmapp.fp_tinha_audiencia') = 'false' then
    execute format('revoke ffcmapp_financeiro_audiencia_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
set local role ffcmapp_financeiro_catalogo_owner;
revoke all on function api.financeiro_catalogo_privado(jsonb) from public, anon, authenticated, service_role;
select set_config('role', current_setting('ffcmapp.fp_migrador'), true);
set local role ffcmapp_financeiro_conversao_owner;
revoke all on function api.financeiro_conversao_privado(jsonb) from public, anon, authenticated, service_role;
select set_config('role', current_setting('ffcmapp.fp_migrador'), true);
revoke create on schema api from ffcmapp_financeiro_catalogo_owner, ffcmapp_financeiro_conversao_owner;
revoke ffcmapp_financeiro_catalogo_owner from current_user;
revoke ffcmapp_financeiro_conversao_owner from current_user;
commit;
