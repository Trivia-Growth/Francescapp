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

\if :ativo
-- Origem fictícia publicada. A consulta da conversão só devolve o recibo, sem decifrar a origem.
insert into cadastro.diario_registro (id, paciente_id, tipo, autor_usuario_id)
values ('40000000-0000-4000-8000-000000000031', '40000000-0000-4000-8000-000000000031',
        'evolucao_profissional', '10000000-0000-4000-8000-000000000002');
insert into cadastro.diario_registro_versao
  (id, diario_registro_id, versao, estado, audiencia, conteudo_cifrado,
   criado_por_usuario_id, aconteceu_em, area)
values (gen_random_uuid(), '40000000-0000-4000-8000-000000000031', 1, 'publicado', 'equipe',
        '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}',
        '10000000-0000-4000-8000-000000000002', '2026-11-18', 'Psicologia');
\endif
