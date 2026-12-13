-- RASCUNHO DE REVERSÃO de 20261219200000_nome_equipe. Só com autorização do dono, como `postgres`,
-- e somente diante de regressão confirmada. Transação única explícita (begin/commit abaixo): uma
-- falha no meio não deixa o banco meio revertido.
-- Ordem na publicação: reverter primeiro o site e a Edge (a Edge nova pede `com_nome` e manda
-- `nome` no convite, que o banco revertido recusa); depois este arquivo.
--
-- Perda de dado: os nomes gravados em `identidade.concessao_equipe.nome_cifrado` (convites novos e
-- correções da Administradora, na parte 2) somem. Por isso aborta se houver algum, a menos que a sessão
-- declare a decisão do dono: `set ffcm.reversao_nome_equipe = 'descartar_nomes';`. Os nomes das
-- contas de Acessos (`identidade.acesso_gerenciado`) não são tocados.
--
-- Ensaiada em scripts/testar-nome-equipe-producao-local.sh (aplica, reverte, confere e reaplica).
begin;
set local lock_timeout = '2s';

do $$ begin
  if to_regclass('identidade.concessao_equipe') is not null
    and exists(select 1 from pg_attribute where attrelid = 'identidade.concessao_equipe'::regclass
      and attname = 'nome_cifrado' and not attisdropped)
    and current_setting('ffcm.reversao_nome_equipe', true) is distinct from 'descartar_nomes' then
    if exists(select 1 from identidade.concessao_equipe where nome_cifrado is not null) then
      raise exception 'NM_REVERSAO_COM_NOMES';
    end if;
  end if;
end $$;

-- Desfaz trecho de corpo (inverso de pg_temp.nm_trocar). Já desfeito é aceito.
create or replace function pg_temp.nm_desfazer(p_assinatura text, p_atual text, p_anterior text) returns void
language plpgsql as $f$
declare
  alvo oid := to_regprocedure(p_assinatura); fonte text; dono text; esquema text; acl aclitem[]; seguranca boolean; config text[];
  migrador text := current_user; tinha_set boolean; tinha_create boolean;
begin
  if alvo is null then raise exception 'NM_FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, r.rolname, n.nspname, p.proacl, p.prosecdef, p.proconfig into fonte, dono, esquema, acl, seguranca, config
    from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  if position(p_atual in fonte) = 0 then return; end if;
  if (length(fonte) - length(replace(fonte, p_atual, ''))) / length(p_atual) <> 1 then
    raise exception 'NM_REVERSAO_DIVERGENTE: %', p_assinatura;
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
  execute replace(pg_get_functiondef(alvo), fonte, replace(fonte, p_atual, p_anterior));
  perform set_config('role', migrador, true);
  if not tinha_create then execute format('revoke create on schema %I from %I', esquema, dono); end if;
  if not tinha_set then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
  if (select p.proacl from pg_proc p where p.oid = alvo) is distinct from acl
    or (select p.prosecdef from pg_proc p where p.oid = alvo) is distinct from seguranca
    or (select p.proconfig from pg_proc p where p.oid = alvo) is distinct from config
    or (select r.rolname from pg_proc p join pg_roles r on r.oid = p.proowner where p.oid = alvo) <> dono then
    raise exception 'NM_FUNCAO_NAO_PRESERVADA: %', p_assinatura;
  end if;
end $f$;

-- 1. Corpos das funções, na ordem inversa da migration.
select pg_temp.nm_desfazer('operacao.criar_concessao_equipe_privado(jsonb)',
  $d$jsonb_array_elements(jsonb_build_array(e->'email',e->'motivo')||case when e ? 'nome' then jsonb_build_array(e->'nome') else '[]'::jsonb end)$d$,
  $a$jsonb_array_elements(jsonb_build_array(e->'email',e->'motivo'))$a$);
select pg_temp.nm_desfazer('operacao.criar_concessao_equipe_privado(jsonb)',
  $d$criado_por_usuario_id,motivo_cifrado,nome_cifrado)
    values(acesso,e->'email',e->>'email_hmac',e->>'perfil',e->>'metodo','pendente',ator,e->'motivo',e->'nome');$d$,
  $a$criado_por_usuario_id,motivo_cifrado)
    values(acesso,e->'email',e->>'email_hmac',e->>'perfil',e->>'metodo','pendente',ator,e->'motivo');$a$);
select pg_temp.nm_desfazer('operacao.criar_concessao_equipe_privado(jsonb)',
  $d$'candidatos_idempotencia','reserva_id','geracao_reserva','nome'] <> '{}'::jsonb$d$,
  $a$'candidatos_idempotencia','reserva_id','geracao_reserva'] <> '{}'::jsonb$a$);

select pg_temp.nm_desfazer('operacao.financeiro_concessao_privada(jsonb)',
  $d$'habilitado', c.habilitado_financeiro, 'versao', c.habilitacao_financeira_versao)
        || case when e ? 'com_nome' then jsonb_build_object('nome', identidade.nome_equipe_cifrado(c.id, c.nome_cifrado)) else '{}'::jsonb end
      order by c.criada_em, c.id)$d$,
  $a$'habilitado', c.habilitado_financeiro, 'versao', c.habilitacao_financeira_versao)
      order by c.criada_em, c.id)$a$);
select pg_temp.nm_desfazer('operacao.habilitacao_plano_crise_privada(jsonb)',
  $d$'habilitado', c.habilitado_plano_crise, 'versao', c.habilitacao_versao)
        || case when e ? 'com_nome' then jsonb_build_object('nome', identidade.nome_equipe_cifrado(c.id, c.nome_cifrado)) else '{}'::jsonb end
      order by c.criada_em, c.id)$d$,
  $a$'habilitado', c.habilitado_plano_crise, 'versao', c.habilitacao_versao)
      order by c.criada_em, c.id)$a$);
select pg_temp.nm_desfazer(f,
  $d$from (select q.id, q.usuario_id, q.email_cifrado, q.nome_cifrado, q.perfil, q.estado,$d$,
  $a$from (select q.id, q.usuario_id, q.email_cifrado, q.perfil, q.estado,$a$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;
select pg_temp.nm_desfazer(f,
  $d$if alvo is null or e ? 'com_nome' or jsonb_typeof(e->'versao_esperada') is distinct from 'number'$d$,
  $a$if alvo is null or jsonb_typeof(e->'versao_esperada') is distinct from 'number'$a$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;
select pg_temp.nm_desfazer(f,
  $d$if e - array['request_id', 'atestado', 'com_nome'] <> '{}'::jsonb
      or (e ? 'com_nome' and e->'com_nome' is distinct from 'true'::jsonb) then$d$,
  $a$if e - array['request_id', 'atestado'] <> '{}'::jsonb then$a$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;
select pg_temp.nm_desfazer(f,
  $d$'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado', 'com_nome'] <> '{}'::jsonb$d$,
  $a$'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado'] <> '{}'::jsonb$a$)
  from unnest(array['operacao.habilitacao_plano_crise_privada(jsonb)', 'operacao.financeiro_concessao_privada(jsonb)']) f;

select pg_temp.nm_desfazer('operacao.listar_concessoes_equipe_privado(jsonb)',
  $d$'versao',n.versao,'ativo',n.ativo)||case when e ? 'com_nome' then jsonb_build_object('nome',n.nome) else '{}'::jsonb end$d$,
  $a$'versao',n.versao,'ativo',n.ativo)$a$);
select pg_temp.nm_desfazer('operacao.listar_concessoes_equipe_privado(jsonb)',
  $d$c.usuario_id,c.versao,u.ativo,
   case when e ? 'com_nome' then identidade.nome_equipe_cifrado(c.id,c.nome_cifrado) end nome
   from identidade.concessao_equipe c$d$,
  $a$c.usuario_id,c.versao,u.ativo
   from identidade.concessao_equipe c$a$);
select pg_temp.nm_desfazer('operacao.listar_concessoes_equipe_privado(jsonb)',
  $d$e - array['request_id','limite','cursor','estado','atestado','com_nome'] <> '{}'::jsonb
  or (e ? 'com_nome' and e->'com_nome' is distinct from 'true'::jsonb)$d$,
  $a$e - array['request_id','limite','cursor','estado','atestado'] <> '{}'::jsonb$a$);

-- 2. Leitura do nome pelas três listas e convite.
drop policy if exists nome_equipe_acesso_leitura on identidade.acesso_gerenciado;
revoke select (operacao_id, concessao_id, nome_cifrado) on identidade.acesso_gerenciado
  from ffcmapp_listar_equipe_owner, ffcmapp_habilitacao_crise_owner, ffcmapp_financeiro_concessao_owner;
drop function if exists identidade.nome_equipe_cifrado(uuid, jsonb);

-- 3. Coluna (os grants de coluna saem junto). Um só ALTER, por último.
alter table identidade.concessao_equipe
  drop constraint if exists concessao_nome_cifrado_formato_chk,
  drop column if exists nome_cifrado;

commit;
