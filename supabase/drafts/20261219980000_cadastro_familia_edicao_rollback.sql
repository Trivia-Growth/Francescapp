-- REVERSÃO COMPLETA de 20261219980000_cadastro_familia_edicao (2C-1). Não é migration: só com
-- decisão do dono, depois de desligar a entrada da Edge (FFCM_CADASTRO_FAMILIA_ATIVADO).
-- Ensaiada pela prova supabase/tests/cadastro_familia_reversao_producao.sql (aplica → reverte →
-- confere o catálogo → reaplica, duas vezes na mesma sessão).
--
-- O QUE PRESERVA: os valores atuais de `cadastro.paciente` (inclusive um nome de preferência
-- escrito pela família ou restaurado pela equipe) e os eventos de auditoria (append-only).
-- O QUE REMOVE: a RPC api.cadastro_familia, o histórico cadastro.alteracao_cadastro_familia e seu
-- gatilho, a chave ffcm.portal_familia.edicao_cadastro_ativa, as políticas cadastro_familia_* das
-- tabelas compartilhadas, o tipo de aviso `cadastro_familia` (projeção v2, lista de tipos
-- marcáveis e constraint) e o papel ffcmapp_cadastro_familia_owner. As marcas de leitura desse
-- tipo ficam (a tabela é imutável); com elas, a constraint restaurada fica `not valid`.
--
-- BLOQUEIO: se houver histórico gravado, recusa e não muda nada. Para descartar o histórico de
-- forma explícita, rode antes, na mesma transação:
--   select set_config('ffcmapp.cadastro_familia_descartar_historico', 'sim', true);
begin;
set local lock_timeout = '5s';

-- A 2C-2 (contatos) usa o tipo de aviso desta fatia: reverta-a antes, na ordem inversa.
do $$
begin
  if to_regprocedure('api.contato_familia(jsonb)') is not null then
    raise exception 'CADASTRO_FAMILIA_DEPENDENTE: reverta antes a 2C-2 com supabase/drafts/20261220100000_contatos_familia_rollback.sql';
  end if;
end $$;

do $$
begin
  if to_regclass('cadastro.alteracao_cadastro_familia') is not null
    and exists (select 1 from cadastro.alteracao_cadastro_familia)
    and current_setting('ffcmapp.cadastro_familia_descartar_historico', true) is distinct from 'sim' then
    raise exception 'CADASTRO_FAMILIA_HISTORICO_PRESENTE: o histórico tem alterações; descarte explícito exigido';
  end if;
end $$;

-- 1. Avisos: devolve exatamente os trechos que a migration trocou.
do $$
declare
  projecao text;
  operacao text := pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure);
  braco constant text := $trecho$
  union all
  select l.paciente_id, l.destinatario_usuario_id, l.por_substituicao,
    'cadastro_familia', 'cadastro_familia:' || x.id::text, x.criado_em, null::text
  from lideranca l
  join cadastro.alteracao_cadastro_familia x on x.paciente_id = l.paciente_id
  where x.tipo = 'familia' and x.criado_em > now() - interval '30 days'$trecho$;
  marcar_novo constant text := $trecho$'relato_em_atencao', 'vinculo_profissional', 'cadastro_familia')$trecho$;
  versionado_novo constant text := $trecho$or (tipo in ('vinculo_profissional', 'cadastro_familia') and not (e ? 'tarefas_disponiveis'))$trecho$;
  anterior text;
  comentario jsonb;
begin
  select prosrc into strict projecao from pg_proc where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure;
  if position(braco in projecao) > 0 then
    execute format('create or replace function cadastro.avisos_pessoa(p_usuario uuid, p_tarefas_disponiveis boolean)
      returns jsonb language sql stable security invoker set search_path = %L as %L', '', replace(projecao, braco, ''));
  end if;
  if position(marcar_novo in operacao) > 0 then
    operacao := replace(operacao, marcar_novo, $trecho$'relato_em_atencao', 'vinculo_profissional')$trecho$);
    operacao := replace(operacao, versionado_novo,
      $trecho$or (tipo = 'vinculo_profissional' and not (e ? 'tarefas_disponiveis'))$trecho$);
    execute operacao;
  end if;
  if position('cadastro_familia' in (select prosrc from pg_proc where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure)) > 0
    or position('cadastro_familia' in pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure)) > 0 then
    raise exception 'REVERSAO_AVISOS_DIVERGENTE_CADASTRO_FAMILIA';
  end if;

  -- `cadastro.aviso_leitura` é imutável: as marcas de leitura do tipo ficam. A constraint guarda,
  -- no comentário, a expressão e o comentário anteriores; volta `not valid` e só é validada se
  -- não houver marca do tipo (com marcas, segue valendo para as linhas novas).
  select obj_description(c.oid, 'pg_constraint')::jsonb into comentario
    from pg_constraint c
    where c.conrelid = 'cadastro.aviso_leitura'::regclass and c.conname = 'aviso_leitura_tipo_check';
  anterior := comentario->>'expressao_anterior';
  if anterior is not null and position(quote_literal('cadastro_familia') in anterior) = 0 then
    alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
    execute format('alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check check (%s) not valid', anterior);
    if not exists (select 1 from cadastro.aviso_leitura where tipo = 'cadastro_familia') then
      alter table cadastro.aviso_leitura validate constraint aviso_leitura_tipo_check;
    end if;
    execute format('comment on constraint aviso_leitura_tipo_check on cadastro.aviso_leitura is %L',
      comentario->>'comentario_anterior');
  end if;
end $$;

-- 2. Políticas nas tabelas compartilhadas e a chave.
drop policy if exists cadastro_familia_vinculo on cadastro.acesso_paciente;
drop policy if exists cadastro_familia_vinculo_trava on cadastro.acesso_paciente;
drop policy if exists cadastro_familia_paciente on cadastro.paciente;
drop policy if exists cadastro_familia_paciente_alterar on cadastro.paciente;
drop policy if exists cadastro_familia_interruptores on identidade.configuracao_sistema;
drop policy if exists cadastro_familia_auditar on auditoria.evento;
delete from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.edicao_cadastro_ativa';

-- 3. Histórico (com as políticas próprias, a do papel dos avisos e o gatilho de imutabilidade).
drop table if exists cadastro.alteracao_cadastro_familia;
drop function if exists cadastro.impedir_alteracao_cadastro_familia();

-- 4. Papel. Os EXECUTE concedidos por outros donos saem pelas mãos desses donos (mesma filiação
-- temporária da migration, preservando as filiações preexistentes do migrador).
do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  if not exists (select 1 from pg_roles where rolname = 'ffcmapp_cadastro_familia_owner') then return; end if;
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
    execute format('revoke execute on function %s from ffcmapp_cadastro_familia_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
    end if;
  end loop;
end $$;

-- A filiação temporária (com herança) permite remover o que o papel possui e os demais
-- privilégios concedidos a ele; depois o papel sai.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ffcmapp_cadastro_familia_owner') then
    execute format('grant ffcmapp_cadastro_familia_owner to %I with inherit true, set true granted by %I',
      current_user, current_user);
    drop owned by ffcmapp_cadastro_familia_owner;
    execute format('revoke ffcmapp_cadastro_familia_owner from %I granted by %I', current_user, current_user);
    drop role ffcmapp_cadastro_familia_owner;
  end if;
end $$;

do $$
begin
  if to_regprocedure('api.cadastro_familia(jsonb)') is not null
    or to_regclass('cadastro.alteracao_cadastro_familia') is not null
    or exists (select 1 from pg_roles where rolname = 'ffcmapp_cadastro_familia_owner')
    or exists (select 1 from pg_policies where policyname like 'cadastro_familia%')
    or exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.edicao_cadastro_ativa') then
    raise exception 'REVERSAO_CADASTRO_FAMILIA_INCOMPLETA';
  end if;
end $$;
commit;
