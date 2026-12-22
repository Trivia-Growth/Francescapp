-- REVERSÃO COMPLETA de 20261221100000_convite_familiar_link (convite da família por link). Não é
-- migration: só com decisão do dono, depois de desligar a entrada da Edge
-- (FFCM_CONVITE_FAMILIAR_LINK_ATIVO ausente) e a chave do banco. Ensaiada pela prova
-- supabase/tests/convite_familiar_link_reversao_producao.sql (reverte → confere → reaplica, duas vezes).
--
-- O QUE PRESERVA: o convite, a pré-autorização, a tentativa e o aceite do #348 (tabela
-- identidade.convite_familiar e suas funções), e os eventos de auditoria (append-only).
-- O QUE REMOVE: a RPC api.convite_familiar_link_privado, o resgate
-- identidade.resgatar_link_convite_familiar, a consulta identidade.link_convite_familiar_fechado, as tabelas identidade.convite_familiar_link e
-- operacao.convite_familiar_link_limite, a chave ffcm.convite_familiar.link_ativo, as políticas
-- convite_link_* e o papel ffcmapp_convite_link_owner.
--
-- BLOQUEIO: se houver link gravado, recusa e não muda nada (um link vigente deixaria a tentativa
-- correspondente sem ticket resgatável, mas ainda vigente no convite). Para descartar os links e
-- encerrar as tentativas deles, rode antes, na mesma transação:
--   select set_config('ffcmapp.convite_link_descartar', 'sim', true);
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('identidade.convite_familiar_link') is not null
    and exists (select 1 from identidade.convite_familiar_link) then
    if current_setting('ffcmapp.convite_link_descartar', true) is distinct from 'sim' then
      raise exception 'CONVITE_LINK_PRESENTE: há link gravado; descarte explícito exigido';
    end if;
    -- Descarte: a tentativa de cada link deixa de valer (a prova sai do convite).
    update identidade.convite_familiar c set prova_tentativa_id = null, prova_usuario_id = null,
        prova_modo = null, prova_expira_em = null, atualizado_em = clock_timestamp()
      from identidade.convite_familiar_link l
      where l.convite_id = c.id and c.prova_tentativa_id = l.tentativa_id and c.estado <> 'ativado';
  end if;
end $$;

drop function if exists api.convite_familiar_link_privado(jsonb);
drop function if exists identidade.resgatar_link_convite_familiar(text, uuid);
drop function if exists identidade.link_convite_familiar_fechado(uuid, uuid);

drop policy if exists convite_link_convite on identidade.convite_familiar;
drop policy if exists convite_link_convite_update on identidade.convite_familiar;
drop policy if exists convite_link_interruptor on identidade.configuracao_sistema;
drop policy if exists convite_link_auditar on auditoria.evento;
delete from identidade.configuracao_sistema where chave = 'ffcm.convite_familiar.link_ativo';

drop table if exists identidade.convite_familiar_link;
drop table if exists operacao.convite_familiar_link_limite;

-- Papel. Os EXECUTE concedidos por outros donos saem pelas mãos desses donos.
do $$
declare alvo record; dono text; migrador text := current_user; tinha_set boolean;
begin
  if not exists (select 1 from pg_roles where rolname = 'ffcmapp_convite_link_owner') then return; end if;
  for alvo in select * from (values
      ('api.consultar_sessao_nativa(uuid)'),
      ('identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)'),
      ('auth_privado.destinatario_convite_familiar(text,text,uuid,uuid)')
    ) as alvos(assinatura) loop
    select r.rolname into strict dono from pg_proc p join pg_roles r on r.oid = p.proowner
      where p.oid = alvo.assinatura::regprocedure;
    tinha_set := dono = migrador or pg_has_role(migrador, dono, 'SET');
    if not tinha_set then
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
    end if;
    perform set_config('role', dono, true);
    execute format('revoke execute on function %s from ffcmapp_convite_link_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
    end if;
  end loop;
  revoke all on function auth_privado.uid(), auth_privado.jwt() from ffcmapp_convite_link_owner;
  revoke all on schema api, identidade, auditoria, auth_privado, operacao from ffcmapp_convite_link_owner;
  revoke all on identidade.convite_familiar, identidade.configuracao_sistema, auditoria.evento
    from ffcmapp_convite_link_owner;
  drop role ffcmapp_convite_link_owner;
end $$;

do $$
begin
  if to_regclass('identidade.convite_familiar_link') is not null
    or to_regclass('operacao.convite_familiar_link_limite') is not null
    or to_regprocedure('api.convite_familiar_link_privado(jsonb)') is not null
    or to_regprocedure('identidade.resgatar_link_convite_familiar(text,uuid)') is not null
    or to_regprocedure('identidade.link_convite_familiar_fechado(uuid,uuid)') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_convite_link_owner')
    or exists (select 1 from pg_policies where policyname like 'convite_link%')
    or exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.convite_familiar.link_ativo')
    or to_regprocedure('identidade.prova_convite_familiar_vigente(uuid,uuid,uuid,text)') is null then
    raise exception 'REVERSAO_CONVITE_LINK_INCOMPLETA';
  end if;
end $$;
commit;
