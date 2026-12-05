-- RASCUNHO DE REVERSÃO de 20261210100000_financeiro_acesso_interno. Só com autorização do dono,
-- como `postgres`, numa transação única (psql --single-transaction), e somente diante de
-- regressão confirmada. Precede a reversão do #219 (rollback_financeiro_perfil_proprio.sql), que
-- aborta enquanto o caminho interno da audiência existir.
--
-- Aborta se já houver acesso gerenciado com função `financeiro`: desfazer o esquema deixaria
-- contas sem como entrar, e o que fazer com elas (revogar ou recriar por Google) é decisão do dono.
-- Provada antes da fase E de supabase/tests/financeiro_perfil_proprio_producao.sql e na fase F
-- de supabase/tests/financeiro_acesso_interno_producao.sql, como `postgres`.
set local lock_timeout = '5s';

-- A tabela tem FORCE RLS e nenhuma policy para `postgres`: a conferência roda como o dono de
-- acessos, que enxerga todas as linhas. Lida como `postgres`, veria zero e liberaria em silêncio.
do $$
declare migrador text := current_user; tinha boolean := pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET');
  ha_contas boolean;
begin
  if not tinha then
    execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I', migrador, migrador);
  end if;
  perform set_config('role', 'ffcmapp_acessos_owner', true);
  select exists(select 1 from identidade.acesso_gerenciado where funcao = 'financeiro') into ha_contas;
  perform set_config('role', migrador, true);
  if not tinha then
    execute format('revoke ffcmapp_acessos_owner from %I granted by %I', migrador, migrador);
  end if;
  if ha_contas then raise exception 'FAI_REVERSAO_COM_CONTAS_FINANCEIRO'; end if;
end $$;

create function pg_temp.fai_desfazer(p_assinatura text, p_atual text, p_anterior text) returns void
language plpgsql as $f$
declare
  alvo oid := to_regprocedure(p_assinatura); fonte text; dono text; esquema text;
  migrador text := current_user; tinha_set boolean; tinha_create boolean;
begin
  if alvo is null then raise exception 'FAI_FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, r.rolname, n.nspname into fonte, dono, esquema
    from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  if position(p_atual in fonte) = 0 and position(p_anterior in fonte) > 0 then return; end if;
  if (length(fonte) - length(replace(fonte, p_atual, ''))) / length(p_atual) <> 1 then
    raise exception 'FAI_REVERSAO_DIVERGENTE: %', p_assinatura;
  end if;
  tinha_set := pg_has_role(migrador, dono, 'SET');
  if not tinha_set then
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
  end if;
  tinha_create := has_schema_privilege(dono, esquema, 'CREATE');
  if not tinha_create then execute format('grant create on schema %I to %I', esquema, dono); end if;
  perform set_config('role', dono, true);
  execute replace(pg_get_functiondef(alvo), fonte, replace(fonte, p_atual, p_anterior));
  perform set_config('role', migrador, true);
  if not tinha_create then execute format('revoke create on schema %I from %I', esquema, dono); end if;
  if not tinha_set then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
end $f$;

select pg_temp.fai_desfazer('operacao.financeiro_audiencia_privada(uuid,uuid)',
  $a$  -- Caminho da conta interna (Configuração › Acessos, e-mail e senha). Autenticação pelo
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
  return autorizado;$a$,
  $d$  return autorizado;$d$);

select pg_temp.fai_desfazer('api.acesso_gerenciado_privado(jsonb)',
  $a$e->>'funcao' not in ('administrador','case_manager','familia','profissional','financeiro') or (e->>'funcao'='financeiro' and e->>'metodo' is distinct from 'interno')$a$,
  $d$e->>'funcao' not in ('administrador','case_manager','familia','profissional')$d$);

do $$
declare migrador text := current_user; tinha boolean := pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET');
begin
  if not tinha then
    execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I', migrador, migrador);
  end if;
  perform set_config('role', 'ffcmapp_acessos_owner', true);
  revoke execute on function identidade.contexto_acesso_vigente(boolean) from ffcmapp_financeiro_audiencia_owner;
  perform set_config('role', migrador, true);
  if not tinha then
    execute format('revoke ffcmapp_acessos_owner from %I granted by %I', migrador, migrador);
  end if;
end $$;

alter table identidade.acesso_gerenciado drop constraint acesso_gerenciado_funcao_check;
alter table identidade.acesso_gerenciado add constraint acesso_gerenciado_funcao_check
  check (funcao in ('administrador', 'case_manager', 'familia', 'profissional'));
