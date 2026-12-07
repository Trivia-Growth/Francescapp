# Estado da mudança

Fatia do item 34, problema 12, iniciada de `origin/main` em `b07768ac`. A área obrigatória já vem da consulta existente. A data civil identifica o dia da passagem, e resumo preenche o campo obrigatório de atividade. As regras de validação e autorização existentes atendem ao fluxo. Próximo passo: implementar e provar na pilha local.

A tarefa 1.1 está concluída. `scripts/local/com-vez-js.sh pnpm exec vitest run web/passagem-turno.test.ts web/hoje-profissional.test.tsx`: 16 testes passaram; confirmação exige resumo, preserva pendências e bloqueia encerramento se a publicação falha. `pnpm run verificar:rapido` passou. Prova conectada e revisão independente pendentes.

PR #306 em draft. As revisões independentes do diff `b07768ac...fccacf9e` apontaram o risco de trocar o turno alvo após o clique, a data presa à montagem e revalidação concorrente com a publicação. Corrigidos no fluxo. A segunda rodada focada em `web/turno-proprio.test.ts` e `web/passagem-turno.test.ts` passou 24 testes, incluindo alvo obsoleto e revalidação durante a publicação.

Revisão incremental `fccacf9e..655be88c` confirmou as correções. O único ajuste residual foi exibir, na revisão do reenvio, a mesma área congelada no comando idempotente. A prova conectada aguarda a fila global.
