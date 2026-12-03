-- Apenas na pilha descartável, sob a trava ffcm-pilha.
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
select gen_random_uuid(), chave, to_jsonb(:'ativo'::boolean), 'booleano', chave, 'servidor'
from unnest(array[
  'ffcm.acessos.ativo', 'ffcm.avisos.ativos', 'ffcm.diario.ativo',
  'ffcm.diario.conversao_tarefa_ativa', 'ffcm.tarefas.ativas', 'ffcm.tarefas.escrita_ativa',
  'ffcm.tarefas.barreira_ativa', 'ffcm.estado_emocional.ativo', 'ffcm.ficha_plantao.ativo',
  'ffcm.financeiro.ativo', 'ffcm.papel_declarado.ativo', 'ffcm.realizacao_compromisso.ativo',
  'ffcm.substituicao_cm.ativo', 'ffcm.turno.ativo'
]) as flags(chave)
on conflict (chave) do update set valor = excluded.valor;
