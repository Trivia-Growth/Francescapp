# Estado — lista-casos-etapas-em-paralelo

**Atualizado em:** 05/12/2026 · **Branch:** `claude/lista-casos-menos-rpcs` · **Por:** Claude (worker Orca)

## Onde está

Aprovado na reconferência independente. `origin/main` integrada, ativação local verde. O PR sai de draft.

## Última tarefa concluída

- `tasks.md` 1.3c: `verificar:ativacao` (`PATH` com `~/.deno/bin`) em `14da4ba5`, exit 0.
- Evidência, por etapa:
  - lint, typecheck e typecheck do Deno passaram;
  - contratos: 210 testes passaram;
  - cadastro: 137 passaram e 9 foram pulados;
  - funções: 386 passaram e 6 foram pulados;
  - proxy e web: 893 passaram e 16 foram pulados;
  - mais 1.297 testes passaram em outra etapa;
  - build, PWA, configuração, `test:local`, migrations e ambiente passaram;
  - prova de celular: 266 cenários passaram e 14 foram pulados.
- **Limitação:** o PR não altera SQL nem migration, então as provas SQL de RLS não foram selecionadas. A autorização da lista (recusas 401 e 403, vínculo revogado, revalidação recusada) está coberta pelos testes de composição.

## Próximo passo

- 1.3d: CI fora de draft. Merge e publicação da Edge `api` ficam com a coordenação, porque `/api/pacientes/casos` é servido pela `api`.
- 1.4: depois da publicação, medir em produção por perfil, uma sessão por vez.

## Bloqueadores

- Merge e release dependem da autorização do solicitante (lote noturno).

## Decisões vigentes nesta mudança

- Opção E do diagnóstico de 05/12/2026, autorizada pela coordenação: menos RPCs em série, sem migration.

## Pendente de confirmação do solicitante

- Nenhuma.
