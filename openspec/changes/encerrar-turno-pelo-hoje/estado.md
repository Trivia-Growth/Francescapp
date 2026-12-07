# Estado da mudança

Fatia do item 34, problema 12, iniciada de `origin/main` em `b07768ac`. A área obrigatória já vem da consulta existente. A data civil identifica o dia da passagem, e resumo preenche o campo obrigatório de atividade. As regras de validação e autorização existentes atendem ao fluxo. Próximo passo: implementar e provar na pilha local.

A tarefa 1.1 está concluída. `scripts/local/com-vez-js.sh pnpm exec vitest run web/passagem-turno.test.ts web/hoje-profissional.test.tsx`: 16 testes passaram; confirmação exige resumo, preserva pendências e bloqueia encerramento se a publicação falha. `pnpm run verificar:rapido` passou. Prova conectada e revisão independente pendentes.

PR #306 em draft. As revisões independentes do diff `b07768ac...fccacf9e` apontaram o risco de trocar o turno alvo após o clique, a data presa à montagem e revalidação concorrente com a publicação. Corrigidos no fluxo. A segunda rodada focada em `web/turno-proprio.test.ts` e `web/passagem-turno.test.ts` passou 24 testes, incluindo alvo obsoleto e revalidação durante a publicação.

Revisão incremental `fccacf9e..655be88c` confirmou as correções. O único ajuste residual foi exibir, na revisão do reenvio, a mesma área congelada no comando idempotente. A prova conectada aguarda a fila global.

Tarefa 1.2 concluída na pilha descartável `clinico`. A primeira prova publicou a passagem, mas o rótulo fictício do autor não era decifrável na releitura. Com a semente cifrada pela chave de teste, `scripts/prova-celular/encerramento-turno-conectado.ts` passou sob `ffcm-testes`: abertura, publicação, releitura do mesmo registro e encerramento retornaram 200, a linha do turno ficou encerrada no PostgreSQL e outro profissional sem vínculo recebeu 403. A prova também conferiu que a revisão não publica antes da confirmação e que o atalho some do Hoje após o encerramento. As [capturas](./capturas/) documentam o cartão, as três etapas e o resultado em 390 e 1440 px. O PR #306 aguarda aceite em draft.

Para reproduzir, compile a web e siga o guia [Pilhas locais](../../../docs/processo/pilhas-locais.md). Use `pilha rodar clinico`, aplique as migrations locais e sirva `api` no slot com cofre pooler e os interruptores de Auth, pacientes e Diário. No comando do slot, exporte `FFCM_ENCERRAMENTO_CAPTURAS` para uma pasta existente e execute `scripts/local/com-trava.sh testes scripts/local/guarda-local.sh node --experimental-transform-types scripts/prova-celular/encerramento-turno-conectado.ts`.
