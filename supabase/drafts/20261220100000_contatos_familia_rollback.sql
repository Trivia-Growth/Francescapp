-- REVERSÃO COMPLETA de 20261220100000_contatos_familia (2C-2). Não é migration: só com decisão do
-- dono, depois de desligar a entrada da Edge (FFCM_CONTATOS_FAMILIA_ATIVADO). Ensaiada pela prova
-- supabase/tests/contatos_familia_reversao_producao.sql (reverte → confere → reaplica, duas vezes).
--
-- O QUE PRESERVA: os contatos da equipe, os eventos de auditoria (append-only) e as marcas de
-- leitura de aviso (tabela imutável; o tipo `cadastro_familia` continua valendo, é da 2C-1).
-- O QUE REMOVE: a RPC api.contato_familia, o histórico cadastro.alteracao_contato_familia e seu
-- gatilho, a coluna contato_paciente.familia_usuario_id (e o índice), a chave
-- ffcm.portal_familia.contatos_familia_ativa, as políticas contato_familia_*, o braço dos contatos
-- na projeção de avisos e o papel ffcmapp_contato_familia_owner.
--
-- BLOQUEIO: se houver histórico ou contato escrito pela família, recusa e não muda nada. Os
-- contatos da família ficariam sem dono identificado; para descartar o histórico e manter esses
-- contatos como contatos do caso, rode antes, na mesma transação:
--   select set_config('ffcmapp.contatos_familia_descartar', 'sim', true);
begin;
set local lock_timeout = '5s';

do $$
begin
  if current_setting('ffcmapp.contatos_familia_descartar', true) is distinct from 'sim'
    and ((to_regclass('cadastro.alteracao_contato_familia') is not null
        and exists (select 1 from cadastro.alteracao_contato_familia))
      or (exists (select 1 from information_schema.columns where table_schema = 'cadastro'
          and table_name = 'contato_paciente' and column_name = 'familia_usuario_id')
        and exists (select 1 from cadastro.contato_paciente where familia_usuario_id is not null))) then
    raise exception 'CONTATOS_FAMILIA_PRESENTES: há histórico ou contato da família; descarte explícito exigido';
  end if;
end $$;

-- 1. Avisos: retira exatamente o braço que a migration acrescentou.
do $$
declare
  projecao text;
  braco constant text := $trecho$
  union all
  select l.paciente_id, l.destinatario_usuario_id, l.por_substituicao,
    'cadastro_familia', 'contato_familia:' || x.id::text, x.criado_em, null::text
  from lideranca l
  join cadastro.alteracao_contato_familia x on x.paciente_id = l.paciente_id
  where x.tipo <> 'reversao' and x.criado_em > now() - interval '30 days'$trecho$;
begin
  select prosrc into strict projecao from pg_proc where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure;
  if position(braco in projecao) > 0 then
    execute format('create or replace function cadastro.avisos_pessoa(p_usuario uuid, p_tarefas_disponiveis boolean)
      returns jsonb language sql stable security invoker set search_path = %L as %L', '', replace(projecao, braco, ''));
  end if;
  if position('contato_familia' in (select prosrc from pg_proc
      where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) > 0 then
    raise exception 'REVERSAO_AVISOS_DIVERGENTE_CONTATOS_FAMILIA';
  end if;
end $$;

-- 2. Políticas nas tabelas compartilhadas e a chave.
drop policy if exists contato_familia_vinculo on cadastro.acesso_paciente;
drop policy if exists contato_familia_vinculo_trava on cadastro.acesso_paciente;
drop policy if exists contato_familia_paciente on cadastro.paciente;
drop policy if exists contato_familia_paciente_trava on cadastro.paciente;
drop policy if exists contato_familia_ler on cadastro.contato_paciente;
drop policy if exists contato_familia_incluir on cadastro.contato_paciente;
drop policy if exists contato_familia_corrigir on cadastro.contato_paciente;
drop policy if exists contato_familia_retirar on cadastro.contato_paciente;
drop policy if exists contato_familia_interruptores on identidade.configuracao_sistema;
drop policy if exists contato_familia_auditar on auditoria.evento;
delete from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.contatos_familia_ativa';

-- 3. Histórico e coluna de dono.
drop table if exists cadastro.alteracao_contato_familia;
drop function if exists cadastro.impedir_alteracao_contato_familia();
drop index if exists cadastro.contato_paciente_familia_idx;
alter table cadastro.contato_paciente drop column if exists familia_usuario_id;

-- 4. Papel. Os EXECUTE concedidos por outros donos saem pelas mãos desses donos.
do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  if not exists (select 1 from pg_roles where rolname = 'ffcmapp_contato_familia_owner') then return; end if;
  for alvo in select * from (values
      ('ffcmapp_auth_nativo_owner', 'api.consultar_sessao_nativa(uuid)'),
      ('ffcmapp_sessao_familiar_owner', 'api.consultar_sessao_familiar_nativa(uuid)'),
      ('ffcmapp_atestado_verificador_owner', 'identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)')
    ) as alvos(dono, assinatura) loop
    tinha_set := pg_has_role(migrador, alvo.dono, 'SET');
    if not tinha_set then
      execute format('grant %I to %I with inherit false, set true granted by %I', alvo.dono, migrador, migrador);
    end if;
    perform set_config('role', alvo.dono, true);
    execute format('revoke execute on function %s from ffcmapp_contato_familia_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
    end if;
  end loop;
end $$;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ffcmapp_contato_familia_owner') then
    execute format('grant ffcmapp_contato_familia_owner to %I with inherit true, set true granted by %I',
      current_user, current_user);
    drop owned by ffcmapp_contato_familia_owner;
    execute format('revoke ffcmapp_contato_familia_owner from %I granted by %I', current_user, current_user);
    drop role ffcmapp_contato_familia_owner;
  end if;
end $$;

do $$
begin
  if to_regprocedure('api.contato_familia(jsonb)') is not null
    or to_regclass('cadastro.alteracao_contato_familia') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_contato_familia_owner')
    or exists (select 1 from pg_policies where policyname like 'contato_familia%')
    or exists (select 1 from information_schema.columns where table_schema = 'cadastro'
      and table_name = 'contato_paciente' and column_name = 'familia_usuario_id')
    or exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.contatos_familia_ativa') then
    raise exception 'REVERSAO_CONTATOS_FAMILIA_INCOMPLETA';
  end if;
end $$;
commit;
