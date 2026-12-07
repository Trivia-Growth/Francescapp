# Estado — cadastro-guiado

**Atualizado em:** 07/12/2026 · **Branch:** `claude/cadastro-guiado` · **Por:** Codex

## Onde está

Base `16afa6a8` em `origin/main`, com #300. PR [#330](https://github.com/Trivia-Growth/Francescapp/pull/330) em rascunho. A navegação clínica do CM titular, os estados de progresso e o envio interno do termo estão ligados aos módulos existentes.

## Última tarefa concluída

Tarefa 1.2. Vitest: `web/integracao-visao-acesso.test.ts` (31), `web/anamnese.test.ts` (18) e `web/documentos-caso-edicao.test.ts` (13) passaram. A prova focal do progresso (3 casos) e a validação OpenSpec estrita também passaram. O pre-push aprovou lint, tipos, ambiente e migrations.

## Próximo passo

Provar o guia clínico na pilha descartável com acesso existente e capturas 390/1440. Depois da decisão sobre vínculo, implementar o repasse e testar o fluxo inteiro.

## Bloqueadores

Concessão inicial do acesso clínico. O cadastro indica o responsável sem conceder acesso. A atribuição do #300 requer vínculo vigente.

## Decisões vigentes nesta mudança

- Item 37 F2 de 07/12. Administradora identifica e indica CM, que conduz a parte clínica. O coordenador confirmou prazo no passo 1, prioridade média e categoria Termo com audiência interna e disponibilidade confirmada.
- Continuação em Codex autorizada pelo Lucas. A execução usa somente o checkout isolado.

## Pendente de confirmação do solicitante

- Conceder vínculo ao CM indicado na nova admissão ou exigir concessão em operação separada.
