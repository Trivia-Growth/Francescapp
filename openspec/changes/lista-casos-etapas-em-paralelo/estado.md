# Estado — lista-casos-etapas-em-paralelo

**Atualizado em:** 05/12/2026 · **Branch:** `claude/lista-casos-menos-rpcs` · **Por:** Claude (worker Orca)

## Onde está

A revalidação da sessão corre em paralelo com Etapas, e Etapas indisponível vira erro. Ajustes da revisão aplicados. Falta a reconferência e a CI.

## Última tarefa concluída

- `tasks.md` 1.3a: ajustes da revisão.
- Evidência:
  - `pnpm exec vitest run netlify/functions/_shared/lista-casos.test.ts netlify/functions/_shared/compor-pacientes-nativo.test.ts web/integracao-lista-casos-rica.test.ts`: 68 testes passaram.
  - `pnpm run verificar:rapido` passou.

## Próximo passo

- 1.3b: reconferência pelo revisor independente.

## Bloqueadores

- Reconferência pendente.
- Medição em produção (1.4) depende de merge e release autorizados.

## Decisões vigentes nesta mudança

- Opção E do diagnóstico de 05/12/2026, autorizada pela coordenação: menos RPCs em série, sem migration.

## Pendente de confirmação do solicitante

- Nenhuma.
