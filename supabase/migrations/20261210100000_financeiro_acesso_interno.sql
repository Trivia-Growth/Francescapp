begin;
set local lock_timeout = '5s';
-- Orca 27 · Login por e-mail e senha para o perfil Financeiro (pendência registrada no #219).
--
-- Caminho oficial: a Administradora cria em Configuração › Acessos uma conta interna com função
-- `financeiro`; a pessoa confirma o e-mail e entra por /api/auth/interno com o perfil próprio do
-- #219 (só financeiro, nada clínico, sem vínculo de caso). Os controles são os das demais contas
-- internas: reserva atestada só pelo Administrador, confirmação do e-mail por OTP antes da
-- primeira entrada, concessão `interno` vinculada, sessão própria e auditoria de cada passo.
--
-- O que muda:
--   1. `identidade.acesso_gerenciado.funcao` admite `financeiro`, e a reserva em
--      `api.acesso_gerenciado_privado` aceita a função. A confirmação e o contexto de sessão já
--      derivam o perfil da função sem lista fixa (`case_manager` vira `profissional`; as demais
--      valem como perfil): a conta nasce com `public.usuario.perfil = 'financeiro'` e concessão
--      `financeiro`/`interno` vinculada, como o perfil do #219 já admite. Só por e-mail e senha:
--      a conta Financeiro por Google continua pelo convite de Equipe do #219, e a reserva
--      gerenciada com função `financeiro` e método Google é entrada inválida.
--   2. Audiência financeira (`operacao.financeiro_audiencia_privada`): ganha o caminho da conta
--      interna. A autenticação vem do contexto compartilhado das contas gerenciadas
--      (`identidade.contexto_acesso_vigente`: conta Auth confirmada, HMAC do e-mail aprovado,
--      acesso ativo, concessão e sessão `interno` vigentes). A regra de quem entra é a mesma dos
--      caminhos Google e técnico: concessão vinculada no perfil da conta, com perfil
--      `administrador` ou `financeiro`, ou marca `habilitado_financeiro`. Sem este caminho a conta
--      interna entrava e era recusada em todo o módulo (despesa, comprovante, valor, apuração,
--      catálogo), porque a audiência só conhecia sessão Google e técnica.
--
-- O que NÃO muda:
--   - `identidade.concessao_interna_ativa` (gate do turno) continua só com administrador,
--     case_manager e profissional: a conta Financeiro interna fica fora dele por ausência.
--   - O gatilho do #219 em `cadastro.acesso_paciente` recusa vínculo de caso a qualquer conta com
--     perfil `financeiro`, inclusive a interna; as leituras clínicas autorizam por lista fechada
--     de perfis e o gate comum de turno recusa o perfil.
--   - `api.financeiro_conversao_privado` continua recusando conta de acesso gerenciado: a conta
--     interna do Financeiro já nasce no perfil; não há o que converter.
--
-- Reversão: supabase/drafts/20261210100000_financeiro_acesso_interno_rollback.sql (aborta se já
-- houver acesso gerenciado com função `financeiro`; não roda sem o dono).

-- 1. Função da conta gerenciada -------------------------------------------------------------
alter table identidade.acesso_gerenciado drop constraint acesso_gerenciado_funcao_check;
alter table identidade.acesso_gerenciado add constraint acesso_gerenciado_funcao_check
  check (funcao in ('administrador', 'case_manager', 'familia', 'profissional', 'financeiro'));

-- Troca de trecho de corpo de função, conferida: a âncora precisa aparecer exatamente o número de
-- vezes esperado. Corpo, dono, ACL, SECURITY e configuração ficam como estavam; só o trecho muda.
-- Já aplicado (marca presente) é aceito, para reexecução.
create function pg_temp.fai_trocar(p_assinatura text, p_antes text, p_depois text, p_vezes integer, p_marca text)
returns void language plpgsql as $f$
declare
  alvo oid := to_regprocedure(p_assinatura); fonte text; dono text; esquema text; acl aclitem[]; seguranca boolean; config text[];
  migrador text := current_user; vezes integer; tinha_set boolean; tinha_create boolean;
begin
  if alvo is null then raise exception 'FAI_FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, r.rolname, n.nspname, p.proacl, p.prosecdef, p.proconfig into fonte, dono, esquema, acl, seguranca, config
    from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  if position(p_marca in fonte) > 0 then return; end if;
  vezes := (length(fonte) - length(replace(fonte, p_antes, ''))) / length(p_antes);
  if vezes <> p_vezes then
    raise exception 'FAI_ANCORA_DIVERGENTE: % (% de %)', p_assinatura, vezes, p_vezes;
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
    raise exception 'FAI_FUNCAO_NAO_PRESERVADA: %', p_assinatura;
  end if;
end $f$;

select pg_temp.fai_trocar('api.acesso_gerenciado_privado(jsonb)',
  $a$e->>'funcao' not in ('administrador','case_manager','familia','profissional')$a$,
  $d$e->>'funcao' not in ('administrador','case_manager','familia','profissional','financeiro') or (e->>'funcao'='financeiro' and e->>'metodo' is distinct from 'interno')$d$,
  1, $m$'profissional','financeiro')$m$);

-- 2. Audiência financeira: caminho da conta interna ----------------------------------------
-- O dono da audiência passa a chamar o contexto das contas gerenciadas (SECURITY DEFINER do
-- dono de acessos). Só o próprio dono concede: a membership temporária tem inherit false.
do $$
declare migrador text := current_user; tinha boolean := pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET');
begin
  if not tinha then
    if exists(select 1 from pg_auth_members where roleid = 'ffcmapp_acessos_owner'::regrole
      and member = migrador::regrole and grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET: ffcmapp_acessos_owner';
    end if;
    execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I', migrador, migrador);
  end if;
  perform set_config('role', 'ffcmapp_acessos_owner', true);
  grant execute on function identidade.contexto_acesso_vigente(boolean) to ffcmapp_financeiro_audiencia_owner;
  perform set_config('role', migrador, true);
  if not tinha then
    execute format('revoke ffcmapp_acessos_owner from %I granted by %I', migrador, migrador);
  end if;
end $$;

select pg_temp.fai_trocar('operacao.financeiro_audiencia_privada(uuid,uuid)',
  $a$  return autorizado;$a$,
  $d$  -- Caminho da conta interna (Configuração › Acessos, e-mail e senha). Autenticação pelo
  -- contexto das contas gerenciadas; regra de audiência igual à dos outros caminhos.
  if not autorizado and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr') = 'array' then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method' = 'password') then
    declare contexto_interno jsonb := identidade.contexto_acesso_vigente(false);
    begin
      if contexto_interno->>'metodo' = 'interno'
        and contexto_interno->>'usuario_id' = p_ator::text
        and contexto_interno->>'session_id' = p_sessao::text
        and contexto_interno->>'perfil' = perfil_ator then
        perform 1 from identidade.concessao_equipe c
          where c.id = (contexto_interno->>'concessao_id')::uuid and c.usuario_id = p_ator
            and c.estado = 'vinculada' and c.metodo = 'interno' and c.perfil = perfil_ator
            and (c.perfil in ('administrador', 'financeiro') or c.habilitado_financeiro) for share;
        autorizado := found;
      end if;
    end;
  end if;
  return autorizado;$d$,
  1, $m$contexto_interno$m$);

commit;
