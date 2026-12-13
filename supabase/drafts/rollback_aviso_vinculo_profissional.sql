-- Voltar à API legada antes desta reversão. O CHECK original volta a reger
-- novas gravações. Marcas históricas imutáveis da 3A permanecem na tabela.
begin;
set local lock_timeout = '5s';

do $$
declare
  operacao text := pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure);
  metadata jsonb;
  consulta_versionada constant text := $trecho$(case when e ? 'tarefas_disponiveis'
        then cadastro.avisos_pessoa(ator, (e->>'tarefas_disponiveis')::boolean)
        else cadastro.avisos_pessoa(ator) end)$trecho$;
begin
  if to_regprocedure('cadastro.avisos_pessoa(uuid,boolean)') is not null then
    operacao := replace(operacao, consulta_versionada, 'cadastro.avisos_pessoa(ator)');
    operacao := replace(operacao, $trecho$, 'vinculo_profissional')
      or (tipo = 'vinculo_profissional' and not (e ? 'tarefas_disponiveis'))$trecho$, ')');
    operacao := replace(operacao,
      $trecho$
    or (e ? 'tarefas_disponiveis' and jsonb_typeof(e->'tarefas_disponiveis') is distinct from 'boolean')$trecho$, '');
    operacao := replace(operacao, ', ' || quote_literal('tarefas_disponiveis'), '');
    if position('tarefas_disponiveis' in operacao) > 0 or position('vinculo_profissional' in operacao) > 0 then
      raise exception 'REVERSAO_OPERACAO_AVISOS_DIVERGENTE';
    end if;
    execute operacao;

    select obj_description(c.oid, 'pg_constraint')::jsonb into strict metadata
      from pg_constraint c where c.conrelid = 'cadastro.aviso_leitura'::regclass
        and c.conname = 'aviso_leitura_tipo_check';
    if metadata->>'expressao_anterior' is null then
      raise exception 'REVERSAO_CHECK_AVISOS_SEM_ORIGEM';
    end if;
    alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
    execute format('alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check
      check (%s) not valid', metadata->>'expressao_anterior');
    if (metadata->>'validado_anterior')::boolean then
      begin
        alter table cadastro.aviso_leitura validate constraint aviso_leitura_tipo_check;
      exception when check_violation then
        -- Marcas da 3A já gravadas são imutáveis.
        null;
      end;
    end if;
    execute format('comment on constraint aviso_leitura_tipo_check on cadastro.aviso_leitura is %L',
      metadata->>'comentario_anterior');
  end if;
end $$;

drop function if exists cadastro.avisos_pessoa(uuid, boolean);
drop policy if exists avisos_vinculo_atribuicao on cadastro.tarefa_atribuicao;
revoke select (paciente_id, tarefa_id, versao, responsavel_usuario_id)
  on cadastro.tarefa_atribuicao from ffcmapp_avisos_owner;
revoke select (id, concedido_em, projetar_aviso_vinculo)
  on cadastro.acesso_paciente from ffcmapp_avisos_owner;
-- Preserva a elegibilidade dos vínculos anteriores à reversão para reaplicação.
alter table cadastro.acesso_paciente alter column projetar_aviso_vinculo set default false;

commit;
