# Estado da mudança

Fatia do item 34, problema 12, iniciada de `origin/main` em `b07768ac`. A área obrigatória já vem da consulta existente. A data civil identifica o dia da passagem, e resumo preenche o campo obrigatório de atividade. As regras de validação e autorização existentes atendem ao fluxo. Próximo passo: implementar e provar na pilha local.

A tarefa 1.1 está concluída. `scripts/local/com-vez-js.sh pnpm exec vitest run web/passagem-turno.test.ts web/hoje-profissional.test.tsx`: 16 testes passaram; confirmação exige resumo, preserva pendências e bloqueia encerramento se a publicação falha. `pnpm run verificar:rapido` passou. Prova conectada e revisão independente pendentes.
