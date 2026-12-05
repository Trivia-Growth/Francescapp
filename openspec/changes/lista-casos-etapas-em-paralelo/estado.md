# Estado — lista-casos-etapas-em-paralelo

**Atualizado em:** 05/12/2026 · **Branch:** `claude/lista-casos-menos-rpcs` · **Por:** Claude (worker Orca)

## Onde está

Etapas corre em paralelo ao enriquecimento na lista de casos, com testes. Falta a revisão independente e a CI.

## Última tarefa concluída

- `tasks.md` 1.2: testes.
- Evidência:
  - `pnpm exec vitest run netlify/functions/_shared/lista-casos.test.ts`: 13 testes passaram.
  - `pnpm exec vitest run web/integracao-lista-casos-rica.test.ts netlify/functions/_shared/compor-pacientes-nativo.test.ts`: 52 testes passaram.
  - `pnpm run verificar:rapido`: lint e typecheck passaram.

## Próximo passo

- 1.3: abrir o PR draft e pedir a revisão independente.

## Bloqueadores

- Revisão independente pendente.
- Medição em produção (1.4) depende de merge e release autorizados.

## Decisões vigentes nesta mudança

- Opção E do diagnóstico de 05/12/2026, autorizada pela coordenação: menos RPCs em série, sem migration.

## Pendente de confirmação do solicitante

- Nenhuma.
