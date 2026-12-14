-- REVERSÃO COMPLETA de 20261219990000_relato_portal_incorporacao (2B). Não é migration: só com
-- decisão do dono, depois de publicar a Edge e o site anteriores (a entrada é a mesma da 2A).
-- Ensaiada pela prova supabase/tests/relato_portal_incorporacao_reversao_producao.sql (reverte →
-- confere o catálogo → reaplica, duas vezes na mesma sessão).
--
-- O QUE PRESERVA: os relatos enviados pela família (cadastro.cadastro_relato_portal_original, da
-- 2A), as versões da Anamnese já gravadas (inclusive as entradas incorporadas, que continuam no
-- texto e no Histórico) e os eventos de auditoria (append-only).
-- O QUE REMOVE: a RPC api.relato_portal_cm, a marca cadastro.relato_portal_incorporacao e seu
-- gatilho, o gatilho de imutabilidade do original criado aqui, as políticas relato_portal_cm_* das
-- tabelas compartilhadas e o papel ffcmapp_relato_portal_cm_owner.
--
-- BLOQUEIO: se houver incorporação gravada, recusa e não muda nada. Para descartar as marcas de
-- forma explícita, rode antes, na mesma transação:
--   select set_config('ffcmapp.relato_portal_descartar_incorporacoes', 'sim', true);
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('cadastro.relato_portal_incorporacao') is not null
    and exists (select 1 from cadastro.relato_portal_incorporacao)
    and current_setting('ffcmapp.relato_portal_descartar_incorporacoes', true) is distinct from 'sim' then
    raise exception 'RELATO_PORTAL_INCORPORACAO_PRESENTE: há relatos incorporados; descarte explícito exigido';
  end if;
end $$;

-- 1. Políticas nas tabelas compartilhadas.
drop policy if exists relato_portal_cm_paciente on cadastro.paciente;
drop policy if exists relato_portal_cm_paciente_trava on cadastro.paciente;
drop policy if exists relato_portal_cm_original on cadastro.cadastro_relato_portal_original;
drop policy if exists relato_portal_cm_interruptor on identidade.configuracao_sistema;
drop policy if exists relato_portal_cm_auditar on auditoria.evento;

-- 2. A marca (com as políticas próprias e o gatilho) e o gatilho do original.
drop table if exists cadastro.relato_portal_incorporacao;
drop function if exists cadastro.impedir_alteracao_relato_portal_incorporacao();
drop trigger if exists cadastro_relato_portal_original_imutavel on cadastro.cadastro_relato_portal_original;
drop function if exists cadastro.impedir_alteracao_relato_portal_original();

-- 3. Papel. Os EXECUTE concedidos por outros donos saem pelas mãos desses donos (mesma filiação
-- temporária da migration, preservando as filiações preexistentes do migrador).
do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  if not exists (select 1 from pg_roles where rolname = 'ffcmapp_relato_portal_cm_owner') then return; end if;
  for alvo in select * from (values
      ('ffcmapp_auth_nativo_owner', 'api.consultar_sessao_nativa(uuid)'),
      ('ffcmapp_atestado_verificador_owner', 'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)'),
      ('ffcmapp_anamnese_owner', 'api.anamnese_privada(jsonb)')
    ) as alvos(dono, assinatura) loop
    tinha_set := pg_has_role(migrador, alvo.dono, 'SET');
    if not tinha_set then
      execute format('grant %I to %I with inherit false, set true granted by %I', alvo.dono, migrador, migrador);
    end if;
    perform set_config('role', alvo.dono, true);
    execute format('revoke execute on function %s from ffcmapp_relato_portal_cm_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
    end if;
  end loop;
end $$;

-- A filiação temporária (com herança) permite remover o que o papel possui (a RPC) e os demais
-- privilégios concedidos a ele; depois o papel sai.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ffcmapp_relato_portal_cm_owner') then
    execute format('grant ffcmapp_relato_portal_cm_owner to %I with inherit true, set true granted by %I',
      current_user, current_user);
    drop owned by ffcmapp_relato_portal_cm_owner;
    execute format('revoke ffcmapp_relato_portal_cm_owner from %I granted by %I', current_user, current_user);
    drop role ffcmapp_relato_portal_cm_owner;
  end if;
end $$;

do $$
begin
  if to_regprocedure('api.relato_portal_cm(jsonb)') is not null
    or to_regclass('cadastro.relato_portal_incorporacao') is not null
    or to_regprocedure('cadastro.impedir_alteracao_relato_portal_original()') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_relato_portal_cm_owner')
    or exists (select 1 from pg_policies where policyname like 'relato_portal_cm%') then
    raise exception 'REVERSAO_RELATO_PORTAL_INCORPORACAO_INCOMPLETA';
  end if;
end $$;
commit;
