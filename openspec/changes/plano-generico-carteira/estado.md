# Estado — plano-generico-carteira

**Atualizado em:** 06/12/2026 · **Branch:** `claude/plano-generico-lista` · **Por:** Claude (worker Orca)

## Onde está

A migration e a prova estão prontas, e as ressalvas da revisão foram tratadas (ver 1.5a). `verificar:base-producao`, com todas as migrations novas e esta prova, deu exit 0.

## Última tarefa concluída

- `tasks.md` 1.4: medição de depois registrada nas tarefas (ganho parcial; o resto depende das conexões quentes, frente C).
- `tasks.md` 1.3. Tempos na prova, sobre o esquema de produção, 6 chamadas por modo:
  - plano genérico: enriquecimento entre 21,7 e 24,6 ms; resumo entre 24,2 e 27,0 ms;
  - padrão: enriquecimento entre 69,3 e 183,6 ms; resumo entre 24,9 e 71,4 ms.
- `PLANO_GENERICO_PARIDADE_OK`.

## Próximo passo

- 1.5b: ativação e CI. Depois, a frente B (tela da lista), que começa pela execução do resumo e do enriquecimento com carteira grande.

## Bloqueadores

- Nada em produção. O efeito na Nano só se confirma depois do release autorizado.

## Decisões vigentes nesta mudança

- Coordenação, 06/12/2026: frente A antes da tela da lista (B). A frente C (conexões quentes) é só proposta, sem aplicar.

## Pendente de confirmação do solicitante

- Nenhuma.
