-- [TESTE] Rodada isolada de rollback no segundo contêiner do runner.
\set ON_ERROR_STOP on
select cadastro_relato_portal_bancada.exigir_clone();

do $$
begin
  if current_user <> 'postgres' or (select rolsuper from pg_roles where rolname=current_user)
    or pg_has_role(current_user,'ffcmapp_atestado_verificador_owner','SET')
    or exists (select 1 from pg_auth_members m join pg_roles r on r.oid=m.roleid
      where m.member=current_user::regrole and m.grantor=current_user::regrole
        and r.rolname in ('ffcmapp_auth_nativo_owner','ffcmapp_sessao_familiar_owner','ffcmapp_atestado_verificador_owner')
        and not pg_has_role(current_user,r.oid,'SET'))
    or to_regrole('ffcmapp_cadastro_relato_portal_owner') is not null
    or to_regclass('cadastro.cadastro_relato_portal_rascunho') is not null
    or to_regclass('cadastro.cadastro_relato_portal_original') is not null
    or to_regprocedure('api.cadastro_relato_portal(jsonb)') is not null
    or to_regrole('ffcmapp_cadastro_relato_portal_expurgo_owner') is not null
    or to_regprocedure('operacao.expurgar_rascunhos_relato_portal()') is not null
    or exists (select 1 from identidade.configuracao_sistema
      where chave='ffcm.cadastro_relato_portal.retencao_ativa') then
    raise exception 'CADASTRO_RELATO_PORTAL_PRECONDICAO_ROLLBACK';
  end if;
end $$;

-- O último dono do laço tem filiação própria sem SET. Os dois primeiros
-- chegam a conceder EXECUTE antes do ponto em que a migration deve falhar.
grant ffcmapp_atestado_verificador_owner to current_user
  with inherit false, set false granted by current_user;
create temporary table crp_membros_negativo as
select m.* from pg_auth_members m where member=current_user::regrole
  and roleid in ('ffcmapp_auth_nativo_owner'::regrole,'ffcmapp_sessao_familiar_owner'::regrole,
    'ffcmapp_atestado_verificador_owner'::regrole);
create temporary table crp_acl_negativo as
select oid, proacl from pg_proc where oid in (
  'api.consultar_sessao_nativa(uuid)'::regprocedure,
  'api.consultar_sessao_familiar_nativa(uuid)'::regprocedure,
  'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)'::regprocedure
);

-- O programa roda dentro do contêiner. Usa outra conexão psql em autocommit,
-- com ON_ERROR_STOP, para que o término da sessão provoque rollback.
create temporary table crp_resultado_negativo (marca text);
\copy crp_resultado_negativo from program 'saida=$(psql -X -q -h localhost -d postgres -U postgres -v ON_ERROR_STOP=1 -v VERBOSITY=terse -f /repo/supabase/migrations/20261219410000_cadastro_relato_portal.sql 2>&1); codigo=$?; if test "$codigo" -eq 3 && echo "$saida" | grep -Eq "ERROR:[[:space:]]*MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET$"; then echo MIGRATION_RECUSADA; else echo "$saida" >&2; exit 1; fi'

do $$
begin
  if (select array_agg(marca) from crp_resultado_negativo) is distinct from array['MIGRATION_RECUSADA']
    or to_regrole('ffcmapp_cadastro_relato_portal_owner') is not null
    or to_regclass('cadastro.cadastro_relato_portal_rascunho') is not null
    or to_regclass('cadastro.cadastro_relato_portal_original') is not null
    or to_regprocedure('api.cadastro_relato_portal(jsonb)') is not null
    or to_regrole('ffcmapp_cadastro_relato_portal_expurgo_owner') is not null
    or to_regprocedure('operacao.expurgar_rascunhos_relato_portal()') is not null
    or exists (select 1 from identidade.configuracao_sistema
      where chave='ffcm.cadastro_relato_portal.retencao_ativa')
    or exists (select 1 from pg_policy where polname ~ '^relato_portal_')
    or exists (select 1 from crp_acl_negativo a left join pg_proc p using (oid)
      where p.oid is null or a.proacl is distinct from p.proacl) then
    raise exception 'CADASTRO_RELATO_PORTAL_ROLLBACK_INCOMPLETO';
  end if;

  if exists (
    with depois as (
      select m.* from pg_auth_members m where member=current_user::regrole
        and roleid in ('ffcmapp_auth_nativo_owner'::regrole,'ffcmapp_sessao_familiar_owner'::regrole,
          'ffcmapp_atestado_verificador_owner'::regrole)
    )
    (select * from depois except select * from crp_membros_negativo)
    union all
    (select * from crp_membros_negativo except select * from depois)
  ) then raise exception 'CADASTRO_RELATO_PORTAL_RESIDUO_DE_MEMBROS'; end if;
end $$;

revoke ffcmapp_atestado_verificador_owner from current_user granted by current_user;
do $$ begin raise notice 'CADASTRO_RELATO_PORTAL_ROLLBACK_OK'; end $$;
