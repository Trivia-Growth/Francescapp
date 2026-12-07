# Estado da mudança

Fatia do item 34, problema 8, iniciada de `origin/main` em `3c763186`. Esboço aprovado pela coordenação em 07/12/2026 com Tarefas como aba fixa depois de Pendências, "Relatório à família" como nome único e família sem mudança.

Tarefa 1.1 concluída. `scripts/local/com-vez-js.sh pnpm exec vitest run web/ficha-paciente.test.ts web/ficha-integrada.test.ts web/navegacao-casca.test.tsx web/integracao-anamnese.test.ts web/ficha-familia-diario.test.ts`: todos passaram (inclui o teste novo de caminho único, Esc, toque fora e "Mais · seção", e a busca do topo achando seção do caso). Playwright de `ficha-primitivas`, `preenchimento-controles`, `meu-turno`, `ficha-casca` e `roteamento-casca` sob `ffcm-testes`: 89 passaram depois de retirar a variante que navegava pela gaveta do app. `pnpm run verificar:rapido`: typecheck verde; lint verde depois do Biome.

Próximo passo: tarefa 1.2 — capturas antes/depois (administradora e profissional, 390/1440) e prova conectada na pilha local, depois revisão independente. Pendência para decisão: a família mantém "Relatório mensal" na lateral e "Relatório do mês" na ficha.
