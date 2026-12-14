-- RASCUNHO DE REVERSÃO de 20261219980000_cadastro_familia_edicao (2C-1). Não é migration.
-- Executar só com decisão do dono, numa transação, depois de desligar a entrada da Edge
-- (FFCM_CADASTRO_FAMILIA_ATIVADO) e a chave ffcm.portal_familia.edicao_cadastro_ativa.
-- Os eventos de auditoria ficam (append-only). O histórico só sai com decisão de guarda.
begin;
set local lock_timeout = '5s';

-- 1. Avisos: devolve os trechos trocados pela migration.
do $$
declare
  projecao text;
  operacao text := pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure);
  braco text;
begin
  select prosrc into strict projecao from pg_proc where oid = 'cadastro.avisos_pessoa(uuid,boolean)'::regprocedure;
  braco := substring(projecao from '\n  union all\n  select l\.paciente_id, l\.destinatario_usuario_id, l\.por_substituicao,\n    ''cadastro_familia''.*?30 days''');
  if braco is not null then
    execute format('create or replace function cadastro.avisos_pessoa(p_usuario uuid, p_tarefas_disponiveis boolean)
      returns jsonb language sql stable security invoker set search_path = %L as %L', '', replace(projecao, braco, ''));
  end if;
  operacao := replace(operacao, $t$'relato_em_atencao', 'vinculo_profissional', 'cadastro_familia')$t$,
    $t$'relato_em_atencao', 'vinculo_profissional')$t$);
  operacao := replace(operacao,
    $t$or (tipo in ('vinculo_profissional', 'cadastro_familia') and not (e ? 'tarefas_disponiveis'))$t$,
    $t$or (tipo = 'vinculo_profissional' and not (e ? 'tarefas_disponiveis'))$t$);
  execute operacao;
end $$;
delete from cadastro.aviso_leitura where tipo = 'cadastro_familia';
-- A constraint guarda a expressão anterior no comentário.
do $$
declare anterior text;
begin
  select (obj_description(c.oid, 'pg_constraint')::jsonb)->>'expressao_anterior' into anterior
    from pg_constraint c where c.conrelid = 'cadastro.aviso_leitura'::regclass and c.conname = 'aviso_leitura_tipo_check';
  if anterior is not null then
    alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
    execute format('alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check check (%s)', anterior);
  end if;
end $$;
drop policy if exists cadastro_familia_avisos on cadastro.alteracao_cadastro_familia;

-- 2. RPC e políticas.
drop function if exists api.cadastro_familia(jsonb);
drop policy if exists cadastro_familia_vinculo on cadastro.acesso_paciente;
drop policy if exists cadastro_familia_vinculo_trava on cadastro.acesso_paciente;
drop policy if exists cadastro_familia_paciente on cadastro.paciente;
drop policy if exists cadastro_familia_paciente_alterar on cadastro.paciente;
drop policy if exists cadastro_familia_interruptores on identidade.configuracao_sistema;
drop policy if exists cadastro_familia_auditar on auditoria.evento;

-- 3. Tabela (só com decisão de guarda) e chave.
-- drop table cadastro.alteracao_cadastro_familia;
-- drop function cadastro.impedir_alteracao_cadastro_familia();
delete from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.edicao_cadastro_ativa';

-- 4. Papel (depois da tabela, que tem grants para ele).
-- revoke all on all tables in schema cadastro from ffcmapp_cadastro_familia_owner; ... drop role ffcmapp_cadastro_familia_owner;
commit;
