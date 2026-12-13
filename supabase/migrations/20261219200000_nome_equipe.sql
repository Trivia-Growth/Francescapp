begin;
set local lock_timeout = '5s';
-- M1b (13/12/2026, autorizado pelo dono): nome de verdade da pessoa da equipe nas listas da
-- Administração, no lugar do e-mail. OpenSpec: openspec/changes/nome-equipe-servidor.
--
-- Onde o nome existia: só em `identidade.acesso_gerenciado.nome_cifrado` (contas criadas em
-- Configuração › Acessos, cifra de aplicação com AAD da linha do acesso). O convite de Equipe
-- (`identidade.concessao_equipe`) guardava só o e-mail.
--
-- O que muda:
--   1. `identidade.concessao_equipe` ganha `nome_cifrado` (nulo para quem já existe; envelope
--      cifrado na Edge com AAD {tabela concessao_equipe, registro_id da concessão, campo nome}) e
--      `nome_versao` (concorrência otimista da correção). Nenhum papel lê a coluna nova sem grant
--      explícito abaixo.
--   2. As três listas que a Administradora já lê (Equipe/Aprovadores, Quem aprova plano de crise,
--      Quem vê o financeiro) devolvem o nome cifrado SOMENTE quando a entrada pede
--      (`com_nome: true`). Sem o pedido a resposta fica byte a byte como antes: a Edge publicada
--      (contrato estrito) segue funcionando entre a migration e a publicação da Edge nova.
--      Origem do nome: o da concessão; sem ele, o do acesso gerenciado ligado à concessão. A Edge
--      decifra cada um com o AAD da própria linha. A autorização dessas três funções (só
--      Administrador) não muda: o nome chega a quem já recebia o e-mail da mesma pessoa.
--   3. Convite (`operacao.criar_concessao_equipe_privado`) aceita `nome` (envelope) e o grava.
--      Opcional no banco para não quebrar a Edge publicada; a Edge nova o exige.
--   4. `api.nome_concessao_equipe_privado`: a Administradora preenche ou corrige o nome de uma
--      pessoa da equipe. Mesmo transporte atestado, mesma autenticação e idempotência de
--      `operacao.habilitacao_plano_crise_privada`; auditada em `auditoria.evento`
--      (`api.gravar_nome_concessao_equipe`, sem o nome).
--
-- O que NÃO muda: nenhuma policy nova para `authenticated`, `anon` ou Família; o catálogo do
-- Financeiro (`api.financeiro_catalogo_privado`) continua sem nome; `auth.users` não é lido.
--
-- Reversão: supabase/drafts/rollback_20261219200000_nome_equipe.sql (só com o dono). Ensaio:
-- supabase/tests/nome_equipe_producao.sql (scripts/testar-nome-equipe-producao-local.sh).

-- 1. Colunas ----------------------------------------------------------------------------------
alter table identidade.concessao_equipe add column if not exists nome_cifrado jsonb;
alter table identidade.concessao_equipe add column if not exists nome_versao integer not null default 0;
alter table identidade.concessao_equipe drop constraint if exists concessao_nome_cifrado_formato_chk;
alter table identidade.concessao_equipe add constraint concessao_nome_cifrado_formato_chk check (
  nome_cifrado is null or (
    jsonb_typeof(nome_cifrado) = 'object'
    and nome_cifrado - array['formato', 'key_id', 'nonce', 'ciphertext', 'tag'] = '{}'::jsonb
    and nome_cifrado ->> 'formato' = '1'
    and nullif(nome_cifrado ->> 'key_id', '') is not null
    and nullif(nome_cifrado ->> 'nonce', '') is not null
    and nullif(nome_cifrado ->> 'ciphertext', '') is not null
    and length(nome_cifrado ->> 'ciphertext') <= 4096
    and nullif(nome_cifrado ->> 'tag', '') is not null
  ) is true);
alter table identidade.concessao_equipe drop constraint if exists concessao_nome_versao_chk;
alter table identidade.concessao_equipe add constraint concessao_nome_versao_chk
  check (nome_versao between 0 and 2147483646);

-- 2. Origem do nome ---------------------------------------------------------------------------
-- SECURITY INVOKER: lê com os grants e as policies de quem chama (só os donos das três listas).
create or replace function identidade.nome_equipe_cifrado(p_concessao uuid, p_nome jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select case
    when p_nome is not null then jsonb_build_object('origem', 'concessao', 'cifra', p_nome)
    else (select jsonb_build_object('origem', 'acesso', 'operacao_id', g.operacao_id, 'cifra', g.nome_cifrado)
      from identidade.acesso_gerenciado g where g.concessao_id = p_concessao)
  end
$$;
revoke all on function identidade.nome_equipe_cifrado(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function identidade.nome_equipe_cifrado(uuid, jsonb)
  to ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner;

grant select (nome_cifrado) on identidade.concessao_equipe
  to ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner;
grant insert (nome_cifrado) on identidade.concessao_equipe to ffcmapp_criar_equipe_owner;
grant select (operacao_id, concessao_id, nome_cifrado) on identidade.acesso_gerenciado
  to ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner;
drop policy if exists nome_equipe_acesso_leitura on identidade.acesso_gerenciado;
create policy nome_equipe_acesso_leitura on identidade.acesso_gerenciado for select
  to ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner
  using (concessao_id is not null);

-- 3. Troca de trecho de corpo, conferida (mesmo padrão de 20261210100000): a âncora precisa
-- aparecer exatamente o número de vezes esperado; corpo, dono, ACL, SECURITY e configuração
-- ficam como estavam. Marca já presente = já aplicado (reexecução aceita).
create function pg_temp.nm_trocar(p_assinatura text, p_antes text, p_depois text, p_vezes integer, p_marca text)
returns void language plpgsql as $f$
declare
  alvo oid := to_regprocedure(p_assinatura); fonte text; dono text; esquema text; acl aclitem[]; seguranca boolean; config text[];
  migrador text := current_user; vezes integer; tinha_set boolean; tinha_create boolean;
begin
  if alvo is null then raise exception 'NM_FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, r.rolname, n.nspname, p.proacl, p.prosecdef, p.proconfig into fonte, dono, esquema, acl, seguranca, config
    from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  if position(p_marca in fonte) > 0 then return; end if;
  vezes := (length(fonte) - length(replace(fonte, p_antes, ''))) / length(p_antes);
  if vezes <> p_vezes then
    raise exception 'NM_ANCORA_DIVERGENTE: % (% de %)', p_assinatura, vezes, p_vezes;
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
  if (select p.proacl from pg_proc p where p.oid = alvo) is distinct from acl
    or (select p.prosecdef from pg_proc p where p.oid = alvo) is distinct from seguranca
    or (select p.proconfig from pg_proc p where p.oid = alvo) is distinct from config
    or (select r.rolname from pg_proc p join pg_roles r on r.oid = p.proowner where p.oid = alvo) <> dono then
    raise exception 'NM_FUNCAO_NAO_PRESERVADA: %', p_assinatura;
  end if;
end $f$;

-- 3a. Equipe (e Aprovadores, que leem a mesma lista).
select pg_temp.nm_trocar('operacao.listar_concessoes_equipe_privado(jsonb)',
  $a$e - array['request_id','limite','cursor','estado','atestado'] <> '{}'::jsonb$a$,
  $d$e - array['request_id','limite','cursor','estado','atestado','com_nome'] <> '{}'::jsonb
  or (e ? 'com_nome' and e->'com_nome' is distinct from 'true'::jsonb)$d$,
  1, $m$'atestado','com_nome']$m$);
select pg_temp.nm_trocar('operacao.listar_concessoes_equipe_privado(jsonb)',
  $a$c.usuario_id,c.versao,u.ativo
   from identidade.concessao_equipe c$a$,
  $d$c.usuario_id,c.versao,u.ativo,
   case when e ? 'com_nome' then identidade.nome_equipe_cifrado(c.id,c.nome_cifrado) end nome
   from identidade.concessao_equipe c$d$,
  1, $m$identidade.nome_equipe_cifrado(c.id,c.nome_cifrado) end nome$m$);
select pg_temp.nm_trocar('operacao.listar_concessoes_equipe_privado(jsonb)',
  $a$'versao',n.versao,'ativo',n.ativo)$a$,
  $d$'versao',n.versao,'ativo',n.ativo)||case when e ? 'com_nome' then jsonb_build_object('nome',n.nome) else '{}'::jsonb end$d$,
  1, $m$jsonb_build_object('nome',n.nome)$m$);

-- 3b. Quem aprova plano de crise e 3c. Quem vê o financeiro: o mesmo recorte nas duas.
select pg_temp.nm_trocar(f,
  $a$'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado'] <> '{}'::jsonb$a$,
  $d$'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado', 'com_nome'] <> '{}'::jsonb$d$,
  1, $m$'atestado', 'com_nome'] <> '{}'::jsonb$m$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;
select pg_temp.nm_trocar(f,
  $a$if e - array['request_id', 'atestado'] <> '{}'::jsonb then$a$,
  $d$if e - array['request_id', 'atestado', 'com_nome'] <> '{}'::jsonb
      or (e ? 'com_nome' and e->'com_nome' is distinct from 'true'::jsonb) then$d$,
  1, $m$if e - array['request_id', 'atestado', 'com_nome']$m$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;
-- Gravar a marca não aceita o pedido de nome (só a lista o devolve).
select pg_temp.nm_trocar(f,
  $a$if alvo is null or jsonb_typeof(e->'versao_esperada') is distinct from 'number'$a$,
  $d$if alvo is null or e ? 'com_nome' or jsonb_typeof(e->'versao_esperada') is distinct from 'number'$d$,
  1, $m$if alvo is null or e ? 'com_nome' or$m$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;
select pg_temp.nm_trocar(f,
  $a$from (select q.id, q.usuario_id, q.email_cifrado, q.perfil, q.estado,$a$,
  $d$from (select q.id, q.usuario_id, q.email_cifrado, q.nome_cifrado, q.perfil, q.estado,$d$,
  1, $m$q.email_cifrado, q.nome_cifrado, q.perfil$m$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;
select pg_temp.nm_trocar('operacao.habilitacao_plano_crise_privada(jsonb)',
  $a$'habilitado', c.habilitado_plano_crise, 'versao', c.habilitacao_versao)
      order by c.criada_em, c.id)$a$,
  $d$'habilitado', c.habilitado_plano_crise, 'versao', c.habilitacao_versao)
        || case when e ? 'com_nome' then jsonb_build_object('nome', identidade.nome_equipe_cifrado(c.id, c.nome_cifrado)) else '{}'::jsonb end
      order by c.criada_em, c.id)$d$,
  1, $m$jsonb_build_object('nome', identidade.nome_equipe_cifrado(c.id, c.nome_cifrado))$m$);
select pg_temp.nm_trocar('operacao.financeiro_concessao_privada(jsonb)',
  $a$'habilitado', c.habilitado_financeiro, 'versao', c.habilitacao_financeira_versao)
      order by c.criada_em, c.id)$a$,
  $d$'habilitado', c.habilitado_financeiro, 'versao', c.habilitacao_financeira_versao)
        || case when e ? 'com_nome' then jsonb_build_object('nome', identidade.nome_equipe_cifrado(c.id, c.nome_cifrado)) else '{}'::jsonb end
      order by c.criada_em, c.id)$d$,
  1, $m$jsonb_build_object('nome', identidade.nome_equipe_cifrado(c.id, c.nome_cifrado))$m$);

-- 3d. Convite com nome.
select pg_temp.nm_trocar('operacao.criar_concessao_equipe_privado(jsonb)',
  $a$'candidatos_idempotencia','reserva_id','geracao_reserva'] <> '{}'::jsonb$a$,
  $d$'candidatos_idempotencia','reserva_id','geracao_reserva','nome'] <> '{}'::jsonb$d$,
  1, $m$'geracao_reserva','nome']$m$);
-- O nome, quando vem, passa pela mesma validação estrita dos outros envelopes.
select pg_temp.nm_trocar('operacao.criar_concessao_equipe_privado(jsonb)',
  $a$jsonb_array_elements(jsonb_build_array(e->'email',e->'motivo'))$a$,
  $d$jsonb_array_elements(jsonb_build_array(e->'email',e->'motivo')||case when e ? 'nome' then jsonb_build_array(e->'nome') else '[]'::jsonb end)$d$,
  1, $m$then jsonb_build_array(e->'nome')$m$);
select pg_temp.nm_trocar('operacao.criar_concessao_equipe_privado(jsonb)',
  $a$criado_por_usuario_id,motivo_cifrado)
    values(acesso,e->'email',e->>'email_hmac',e->>'perfil',e->>'metodo','pendente',ator,e->'motivo');$a$,
  $d$criado_por_usuario_id,motivo_cifrado,nome_cifrado)
    values(acesso,e->'email',e->>'email_hmac',e->>'perfil',e->>'metodo','pendente',ator,e->'motivo',e->'nome');$d$,
  1, $m$motivo_cifrado,nome_cifrado)$m$);

-- 4. Correção do nome pela Administradora -----------------------------------------------------
do $$ begin
  if not exists(select 1 from pg_roles where rolname = 'ffcmapp_nome_equipe_owner') then
    create role ffcmapp_nome_equipe_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
  end if;
end $$;
do $$ begin
  if not pg_has_role(current_user, 'ffcmapp_nome_equipe_owner', 'SET') then
    execute format('grant ffcmapp_nome_equipe_owner to %I with inherit false, set true', current_user);
  end if;
end $$;
grant usage on schema api, auditoria, auth_privado, bloqueios_auth, identidade, operacao, public to ffcmapp_nome_equipe_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), auth_privado.sessoes(), auth_privado.identidades(),
  bloqueios_auth.travar(uuid, uuid) to ffcmapp_nome_equipe_owner;
-- Funções de outros donos: só o próprio dono concede (membership temporária, inherit false).
do $$
declare migrador text := current_user; alvo text; dono text; tinha boolean;
begin
  foreach alvo in array array['identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)',
    'identidade.contexto_acesso_vigente(boolean)', 'identidade.cadastro_gerenciado_proprio(boolean)'] loop
    select r.rolname into strict dono from pg_proc p join pg_roles r on r.oid = p.proowner where p.oid = alvo::regprocedure;
    tinha := pg_has_role(migrador, dono, 'SET');
    if not tinha then
      if exists(select 1 from pg_auth_members where roleid = dono::regrole and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET: %', dono;
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
    end if;
    perform set_config('role', dono, true);
    execute format('grant execute on function %s to ffcmapp_nome_equipe_owner', alvo);
    perform set_config('role', migrador, true);
    if not tinha then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
  end loop;
end $$;

grant select (id, perfil, ativo), update (versao) on public.usuario to ffcmapp_nome_equipe_owner;
grant select (id, usuario_id, perfil, metodo, estado, subject_google, nome_cifrado, nome_versao),
  update (nome_cifrado, nome_versao) on identidade.concessao_equipe to ffcmapp_nome_equipe_owner;
grant select (dominio_workspace, google_unico_oauth_confirmado), update (dominio_workspace)
  on identidade.configuracao_auth_nativo to ffcmapp_nome_equipe_owner;
grant select (usuario_id, concessao_id), update (concessao_id) on identidade.excecao_tecnica to ffcmapp_nome_equipe_owner;
grant select (session_id, usuario_id, concessao_id, metodo, revogada_em, encerrada_em), update (revogada_em)
  on identidade.sessao to ffcmapp_nome_equipe_owner;
grant select, insert, delete on operacao.requisicao to ffcmapp_nome_equipe_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id) on auditoria.evento to ffcmapp_nome_equipe_owner;

drop policy if exists nome_equipe_usuario_select on public.usuario;
create policy nome_equipe_usuario_select on public.usuario for select to ffcmapp_nome_equipe_owner
  using (id = (select auth_privado.uid()));
drop policy if exists nome_equipe_usuario_lock on public.usuario;
create policy nome_equipe_usuario_lock on public.usuario for update to ffcmapp_nome_equipe_owner
  using (id = (select auth_privado.uid())) with check (false);
drop policy if exists nome_equipe_concessao_select on identidade.concessao_equipe;
create policy nome_equipe_concessao_select on identidade.concessao_equipe for select to ffcmapp_nome_equipe_owner using (true);
-- Só a correção do nome passa: os demais campos nem têm grant de escrita.
drop policy if exists nome_equipe_concessao_update on identidade.concessao_equipe;
create policy nome_equipe_concessao_update on identidade.concessao_equipe for update to ffcmapp_nome_equipe_owner
  using (true) with check (nome_cifrado is not null);
drop policy if exists nome_equipe_config_select on identidade.configuracao_auth_nativo;
create policy nome_equipe_config_select on identidade.configuracao_auth_nativo for select to ffcmapp_nome_equipe_owner using (true);
drop policy if exists nome_equipe_config_lock on identidade.configuracao_auth_nativo;
create policy nome_equipe_config_lock on identidade.configuracao_auth_nativo for update to ffcmapp_nome_equipe_owner
  using (true) with check (false);
drop policy if exists nome_equipe_excecao_select on identidade.excecao_tecnica;
create policy nome_equipe_excecao_select on identidade.excecao_tecnica for select to ffcmapp_nome_equipe_owner
  using (usuario_id = (select auth_privado.uid()));
drop policy if exists nome_equipe_excecao_lock on identidade.excecao_tecnica;
create policy nome_equipe_excecao_lock on identidade.excecao_tecnica for update to ffcmapp_nome_equipe_owner
  using (usuario_id = (select auth_privado.uid())) with check (false);
drop policy if exists nome_equipe_sessao_select on identidade.sessao;
create policy nome_equipe_sessao_select on identidade.sessao for select to ffcmapp_nome_equipe_owner
  using (usuario_id = (select auth_privado.uid()));
drop policy if exists nome_equipe_sessao_lock on identidade.sessao;
create policy nome_equipe_sessao_lock on identidade.sessao for update to ffcmapp_nome_equipe_owner
  using (usuario_id = (select auth_privado.uid())) with check (false);
drop policy if exists nome_equipe_requisicao on operacao.requisicao;
create policy nome_equipe_requisicao on operacao.requisicao to ffcmapp_nome_equipe_owner
  using (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_nome_concessao_equipe')
  with check (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_nome_concessao_equipe');
drop policy if exists nome_equipe_auditoria on auditoria.evento;
create policy nome_equipe_auditoria on auditoria.evento for insert to ffcmapp_nome_equipe_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and acao = 'api.gravar_nome_concessao_equipe'
    and tipo_objeto = 'concessao_equipe');

-- Autenticação copiada literalmente de `operacao.habilitacao_plano_crise_privada` (contexto das
-- contas gerenciadas, depois Google Workspace e exceção técnica): só Administrador vigente.
create or replace function operacao.gravar_nome_concessao_equipe_privada(p_transporte jsonb) returns jsonb
language plpgsql set search_path = '' as $_$
#variable_conflict use_variable
declare
  e jsonb := p_transporte->'entrada'; a jsonb := e->'atestado';
  ator uuid; sessao uuid; req uuid; alvo uuid; auditoria_id uuid;
  inicio timestamptz; fim timestamptz; concessao uuid; dominio text; sujeito text;
  google record; autorizado boolean := false; repeticao boolean := false;
  anterior operacao.requisicao; resultado jsonb; acao text; atual integer;
begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
    or p_transporte - array['entrada', 'entrada_canonica', 'dados_canonicos'] <> '{}'::jsonb
    or jsonb_typeof(e) is distinct from 'object'
    or e - array['request_id', 'concessao_id', 'nome', 'versao_esperada',
      'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado'] <> '{}'::jsonb
    or jsonb_typeof(a) is distinct from 'object' then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  begin
    ator := auth_privado.uid(); sessao := (auth_privado.jwt()->>'session_id')::uuid;
    req := (e->>'request_id')::uuid; alvo := (e->>'concessao_id')::uuid;
    auditoria_id := (e->>'auditoria_id')::uuid;
    inicio := (a->>'emitido_em')::timestamptz; fim := (a->>'expira_em')::timestamptz;
    acao := a->>'operacao';
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end;
  if ator is null or sessao is null or req is null or inicio is null or fim is null
    or acao is distinct from 'api.gravar_nome_concessao_equipe'
    or a->>'usuario_id' is distinct from ator::text or a->>'session_id' is distinct from sessao::text
    or a->>'request_id' is distinct from req::text
    or inicio > clock_timestamp() or fim <= clock_timestamp() or fim <= inicio or fim - inicio > interval '30 seconds'
    or identidade.verificar_assinatura_atestado(p_transporte->>'entrada_canonica', p_transporte->>'dados_canonicos', e - 'atestado', a - 'mac', a->>'mac') is distinct from true then
    raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
 declare contexto_gerenciado jsonb; begin
  contexto_gerenciado:=identidade.contexto_acesso_vigente(false);
  if contexto_gerenciado->>'perfil' in ('administrador') then
   autorizado:=true;
   concessao:=(contexto_gerenciado->>'concessao_id')::uuid;
  end if;
 end;
 if not autorizado and not identidade.cadastro_gerenciado_proprio(false) then
 if bloqueios_auth.travar(ator, sessao) is true then
    select dominio_workspace into dominio from identidade.configuracao_auth_nativo where google_unico_oauth_confirmado for share;
    if found and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr') = 'array' then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method' = 'oauth') then
      select i.provider_id, i.identity_data into google from auth_privado.identidades() i where i.user_id = ator and i.provider = 'google'
        and bloqueios_auth.travar(ator, sessao)
        and exists(select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp()))
        and (select count(*) from auth_privado.identidades() j where j.user_id = ator and j.provider = 'google') = 1;
      if google.identity_data->>'sub' = google.provider_id and google.identity_data->>'email_verified' = 'true' and google.identity_data#>>'{custom_claims,hd}' = dominio then
        select c.id, c.subject_google into concessao, sujeito from identidade.concessao_equipe c
          where c.usuario_id = ator and c.estado = 'vinculada' and c.metodo = 'google_workspace' and c.perfil = 'administrador' for share;
        if found and sujeito = google.provider_id then
          perform 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = 'administrador' for share;
          if found then
            perform 1 from identidade.sessao s where s.session_id = sessao and s.usuario_id = ator and s.concessao_id = concessao
              and s.metodo = 'google_workspace' and s.revogada_em is null and s.encerrada_em is null for share;
            if found then
              perform 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp());
              autorizado := found;
            end if;
          end if;
        end if;
      end if;
    end if;
    if not autorizado and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr') = 'array' then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method' = 'password') then
      select c.id into concessao from identidade.concessao_equipe c
        where c.usuario_id = ator and c.estado = 'vinculada' and c.metodo = 'tecnica' and c.perfil = 'administrador' for share;
      if found then
        perform 1 from public.usuario u where u.id = ator and u.ativo and u.perfil = 'administrador' for share;
        if found then
          perform 1 from identidade.excecao_tecnica x where x.usuario_id = ator and x.concessao_id = concessao for share;
          if found then
            perform 1 from identidade.sessao s where s.session_id = sessao and s.usuario_id = ator and s.concessao_id = concessao
              and s.metodo = 'tecnica' and s.revogada_em is null and s.encerrada_em is null for share;
            if found then
              perform 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp());
              autorizado := found;
            end if;
          end if;
        end if;
      end if;
    end if;
  end if;
 end if; -- autenticador legado só quando contexto não admitiu

  if not autorizado or fim <= clock_timestamp() then
    if exists(select 1 from public.usuario where id = ator) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'concessao_equipe', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;
  if alvo is null or jsonb_typeof(e->'versao_esperada') is distinct from 'number'
    or coalesce(e->>'versao_esperada', '') !~ '^(0|[1-9][0-9]*)$'
    or (e->>'versao_esperada')::bigint >= 2147483646
    or jsonb_typeof(e->'nome') is distinct from 'object'
    or coalesce(length(btrim(e->>'chave_idempotencia')) between 1 and 256, false) is not true
    or coalesce(e->>'digest_idempotencia', '') !~ '^[A-Za-z0-9_-]{43}$'
    or auditoria_id is null then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  insert into operacao.requisicao(id, ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id, resultado_versao)
    values(gen_random_uuid(), ator, 'api.gravar_nome_concessao_equipe', e->>'chave_idempotencia', e->>'digest_idempotencia', 'concluida', alvo, (e->>'versao_esperada')::integer + 1)
    on conflict (ator_usuario_id, operacao, chave_idempotencia) do nothing returning * into anterior;
  if not found then
    select * into anterior from operacao.requisicao r where r.ator_usuario_id = ator
      and r.operacao = 'api.gravar_nome_concessao_equipe' and r.chave_idempotencia = e->>'chave_idempotencia';
    if anterior.digest_entrada is distinct from e->>'digest_idempotencia' or anterior.estado is distinct from 'concluida'
      or anterior.resultado_id is distinct from alvo or anterior.resultado_versao is distinct from (e->>'versao_esperada')::integer + 1
      or not exists(select 1 from identidade.concessao_equipe c where c.id = alvo and c.nome_versao = (e->>'versao_esperada')::integer + 1) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'concessao_equipe', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito_idempotencia'), 'request_id', req);
    end if;
    repeticao := true;
  else
    select c.nome_versao into atual from identidade.concessao_equipe c where c.id = alvo for update;
    if not found or atual <> (e->>'versao_esperada')::integer then
      delete from operacao.requisicao where id = anterior.id;
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, 'concessao_equipe', alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito'), 'request_id', req);
    end if;
    update identidade.concessao_equipe set nome_cifrado = e->'nome', nome_versao = atual + 1
      where id = alvo and nome_versao = atual;
  end if;
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(case when repeticao then gen_random_uuid() else auditoria_id end, ator, acao, 'concessao_equipe', alvo, 'permitido', req);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  if fim <= clock_timestamp() or not exists(select 1 from auth_privado.sessoes() s where s.id = sessao and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  select jsonb_build_object('concessao_id', c.id, 'nome', c.nome_cifrado, 'versao', c.nome_versao)
    into resultado from identidade.concessao_equipe c where c.id = alvo;
  return jsonb_build_object('ok', true, 'dados', resultado, 'request_id', req);
end $_$;
revoke all on function operacao.gravar_nome_concessao_equipe_privada(jsonb) from public, anon, authenticated, service_role;
grant execute on function operacao.gravar_nome_concessao_equipe_privada(jsonb) to ffcmapp_nome_equipe_owner;

-- Criada já como o dono (reexecução de `create or replace` exige ser o dono).
grant create on schema api to ffcmapp_nome_equipe_owner;
set local role ffcmapp_nome_equipe_owner;
create or replace function api.nome_concessao_equipe_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare req uuid; alvo uuid;
begin
  begin
    return operacao.gravar_nome_concessao_equipe_privada(p_transporte);
  exception when sqlstate 'PZ001' then
    req := (p_transporte#>>'{entrada,request_id}')::uuid;
    alvo := (p_transporte#>>'{entrada,concessao_id}')::uuid;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values(gen_random_uuid(), auth_privado.uid(), 'api.gravar_nome_concessao_equipe', 'concessao_equipe', alvo, 'negado', req);
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end;
end $$;
revoke all on function api.nome_concessao_equipe_privado(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.nome_concessao_equipe_privado(jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_nome_equipe_owner;
revoke ffcmapp_nome_equipe_owner from current_user;

commit;
