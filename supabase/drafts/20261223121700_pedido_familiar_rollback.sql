-- Somente psql no ensaio local descartável. Sem descarte, CASCADE ou DROP OWNED.
-- Bloquear a entrada antes. Em caso de dados, manter desligada e preservar o esquema.
\set ON_ERROR_STOP on
begin;
set local lock_timeout = '5s';
set local row_security = off;
do $$
begin
  if current_setting('ffcmapp.ensaio_pedido_local',true) is distinct from 'descartavel'
    or current_user <> 'postgres' or current_database() <> 'postgres'
    or inet_server_addr() is not null and not (inet_server_addr() <<= inet '127.0.0.0/8' or inet_server_addr() = inet '::1')
    or to_regclass('identidade.pedido_familiar') is null or to_regclass('identidade.recibo_familiar') is null
    or to_regprocedure('api.pedido_familiar(jsonb)') is null
    or not exists (select 1 from pg_proc where oid='api.pedido_familiar(jsonb)'::regprocedure
        and proowner='ffcmapp_pedido_familiar_owner'::regrole)
    or not exists(select 1 from pg_trigger where tgrelid='cadastro.acesso_paciente'::regclass
      and tgname='pedido_baixar' and tgfoid='identidade.pedido_baixar_vinculo()'::regprocedure)
    or not exists(select 1 from pg_proc where oid='identidade.pedido_baixar_vinculo()'::regprocedure
      and proowner='ffcmapp_pedido_baixa_owner'::regrole)
    or exists (select 1 from pg_auth_members where roleid in
      ('ffcmapp_pedido_familiar_owner'::regrole,'ffcmapp_pedido_baixa_owner'::regrole)
      and (set_option or inherit_option or grantor=current_user::regrole)) then
    raise exception 'PEDIDO_PREFLIGHT_INVALIDO';
  end if;
  perform 1 from identidade.configuracao_sistema
    where chave='ffcm.pedido_familiar.ativo' and valor='false'::jsonb for update;
  if not found then raise exception 'PEDIDO_CHAVE_NAO_DESLIGADA'; end if;
end $$;
-- Bloquear primeiro a origem do gatilho, antes das tabelas de destino.
lock table cadastro.acesso_paciente in access exclusive mode;
lock table identidade.pedido_familiar, identidade.recibo_familiar in access exclusive mode;
\ir 20261223121700_pedido_familiar_guarda.sql
select pg_temp.pedido_guarda_reversao();

grant ffcmapp_pedido_familiar_owner to current_user with inherit false, set true granted by current_user;
set local role ffcmapp_pedido_familiar_owner;
drop function api.pedido_familiar(jsonb);
reset role;
revoke ffcmapp_pedido_familiar_owner from current_user granted by current_user;

drop trigger pedido_baixar on cadastro.acesso_paciente;
drop trigger pedido_minimizar on identidade.pedido_familiar;
drop function identidade.pedido_minimizar_decisao();
grant ffcmapp_pedido_baixa_owner to current_user with inherit false, set true granted by current_user;
set local role ffcmapp_pedido_baixa_owner;
drop function identidade.pedido_baixar_vinculo();
reset role;
revoke ffcmapp_pedido_baixa_owner from current_user granted by current_user;
drop policy baixa_auditoria on auditoria.evento;
revoke all on auditoria.evento from ffcmapp_pedido_baixa_owner;
revoke all on schema auditoria,identidade from ffcmapp_pedido_baixa_owner;

drop policy pedido_auditoria on auditoria.evento;
drop policy pedido_convite on identidade.convite_familiar;
drop policy pedido_caso_trava on cadastro.paciente;
drop policy pedido_caso on cadastro.paciente;
drop policy pedido_vinculo_trava on cadastro.acesso_paciente;
drop policy pedido_vinculo on cadastro.acesso_paciente;
drop policy pedido_conta_trava on public.usuario;
drop policy pedido_conta on public.usuario;
drop policy pedido_config on identidade.configuracao_sistema;
drop policy pedido_situacao on cadastro.acompanhamento_caso;
-- A policy consulta recibo_familiar. A FK do recibo exige remover o recibo antes do pedido.
drop policy baixa_pedido on identidade.pedido_familiar;
drop table identidade.recibo_familiar;
drop table identidade.pedido_familiar;
delete from identidade.configuracao_sistema where chave='ffcm.pedido_familiar.ativo';

-- Desfazer EXECUTE com o concedente de origem, preservando filiações anteriores.
do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  for alvo in select * from (values
      ('ffcmapp_email_hmac_owner', 'identidade.email_auth_hmac_nativo(uuid)'),
      ('ffcmapp_acessos_owner', 'identidade.contexto_acesso_vigente(boolean)'),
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
    execute format('revoke execute on function %s from ffcmapp_pedido_familiar_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'FILIACAO_TEMPORARIA_PEDIDO_FAMILIAR';
      end if;
    end if;
  end loop;
end $$;

revoke all on function auth_privado.uid(),auth_privado.jwt(),bloqueios_auth.travar(uuid,uuid),
  operacao.envelope_cifrado_valido(jsonb),cadastro.case_manager_atual(uuid),cadastro.alcance_edicao_caso(uuid,uuid),
  cadastro.gere_caso(uuid,uuid) from ffcmapp_pedido_familiar_owner;
revoke all on public.usuario,cadastro.paciente,cadastro.acompanhamento_caso,cadastro.acesso_paciente,
  identidade.convite_familiar,identidade.configuracao_sistema,auditoria.evento from ffcmapp_pedido_familiar_owner;
revoke all on schema api,public,cadastro,auditoria,identidade,auth_privado,bloqueios_auth,operacao
  from ffcmapp_pedido_familiar_owner;
drop role ffcmapp_pedido_baixa_owner;
drop role ffcmapp_pedido_familiar_owner;
do $$
begin
  if to_regprocedure('api.pedido_familiar(jsonb)') is not null
    or to_regclass('identidade.pedido_familiar') is not null or to_regclass('identidade.recibo_familiar') is not null
    or to_regrole('ffcmapp_pedido_familiar_owner') is not null
    or to_regrole('ffcmapp_pedido_baixa_owner') is not null
    or to_regprocedure('identidade.pedido_baixar_vinculo()') is not null
    or to_regprocedure('identidade.pedido_minimizar_decisao()') is not null
    or exists(select 1 from pg_trigger where tgrelid='cadastro.acesso_paciente'::regclass and tgname='pedido_baixar')
    or exists (select 1 from identidade.configuracao_sistema where chave='ffcm.pedido_familiar.ativo')
    or to_regprocedure('api.convite_familiar_link_privado(jsonb)') is null
    or to_regprocedure('api.materializar_acesso_familiar_nativa(uuid)') is null then
    raise exception 'PEDIDO_REVERSAO_INCOMPLETA';
  end if;
end $$;
commit;
