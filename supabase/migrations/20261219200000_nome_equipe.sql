begin;
-- Lock curto: produção é Free/Nano e a migration é aplicada fora do horário de uso. Se uma
-- tabela estiver ocupada, falha rápido e é refeita, em vez de enfileirar pedidos atrás dela.
set local lock_timeout = '2s';
-- M1b (13/12/2026, autorizado pelo dono): nome de verdade da pessoa da equipe nas listas da
-- Administração, no lugar do e-mail. OpenSpec: openspec/changes/nome-equipe-servidor.
--
-- Onde o nome existia: só em `identidade.acesso_gerenciado.nome_cifrado` (contas criadas em
-- Configuração › Acessos, cifra de aplicação com AAD da linha do acesso). O convite de Equipe
-- (`identidade.concessao_equipe`) guardava só o e-mail.
--
-- O que muda:
--   1. `identidade.concessao_equipe` ganha `nome_cifrado` (nulo para quem já existe; envelope
--      cifrado na Edge com AAD {tabela concessao_equipe, registro_id da concessão, campo nome}).
--      Nenhum papel lê a coluna nova sem grant explícito abaixo.
--   2. As três listas que a Administradora já lê (Equipe/Aprovadores, Quem aprova plano de crise,
--      Quem vê o financeiro) devolvem o nome cifrado SOMENTE quando a entrada pede
--      (`com_nome: true`). Sem o pedido a resposta fica byte a byte como antes: a Edge publicada
--      (contrato estrito) segue funcionando entre a migration e a publicação da Edge nova.
--      Origem do nome: o da concessão; sem ele, o do acesso gerenciado ligado à concessão. A Edge
--      decifra cada um com o AAD da própria linha. A autorização dessas três funções (só
--      Administrador) não muda: o nome chega a quem já recebia o e-mail da mesma pessoa.
--   3. Convite (`operacao.criar_concessao_equipe_privado`) aceita `nome` (envelope) e o grava.
--      Opcional no banco para não quebrar a Edge publicada; a Edge nova o exige.
--
-- Ordem dos passos: primeiro as funções (não travam tabela; os corpos plpgsql só resolvem a
-- coluna nova ao executar, já depois do commit); por último as mudanças de tabela, para segurar
-- o AccessExclusiveLock de `concessao_equipe` e `acesso_gerenciado` o menor tempo possível.
--
-- Fica para a parte 2, junto com a rota e a tela que a chamam (nada vai a produção sem uso): a
-- correção do nome pela Administradora (RPC, papel e policies).
--
-- O que NÃO muda: nenhuma policy nova para `authenticated`, `anon` ou Família; o catálogo do
-- Financeiro (`api.financeiro_catalogo_privado`) continua sem nome; `auth.users` não é lido.
--
-- Reversão: supabase/drafts/rollback_20261219200000_nome_equipe.sql (só com o dono). Ensaio:
-- supabase/tests/nome_equipe_producao.sql (scripts/testar-nome-equipe-producao-local.sh).


-- 1. Origem do nome ---------------------------------------------------------------------------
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

-- 2. Troca de trecho de corpo, conferida (mesmo padrão de 20261210100000): a âncora precisa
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

-- 2a. Equipe (e Aprovadores, que leem a mesma lista).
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

-- 2b. Quem aprova plano de crise e 2c. Quem vê o financeiro: o mesmo recorte nas duas.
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

-- 2d. Convite com nome.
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

-- 3. Coluna, grants e policy, por último (locks de tabela até o commit) -------------------------
-- Um só ALTER: um só pedido de lock na tabela.
alter table identidade.concessao_equipe
  add column if not exists nome_cifrado jsonb,
  drop constraint if exists concessao_nome_cifrado_formato_chk,
  add constraint concessao_nome_cifrado_formato_chk check (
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

grant select (nome_cifrado) on identidade.concessao_equipe
  to ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner;
grant insert (nome_cifrado) on identidade.concessao_equipe to ffcmapp_criar_equipe_owner;
grant select (operacao_id, concessao_id, nome_cifrado) on identidade.acesso_gerenciado
  to ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner;
drop policy if exists nome_equipe_acesso_leitura on identidade.acesso_gerenciado;
create policy nome_equipe_acesso_leitura on identidade.acesso_gerenciado for select
  to ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner
  using (concessao_id is not null);

commit;
