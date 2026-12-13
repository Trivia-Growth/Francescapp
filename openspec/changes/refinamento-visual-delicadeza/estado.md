# Estado — refinamento-visual-delicadeza

**Atualizado em** 13/12/2026 · **Branch** `codex/refinamento-visual-regua` · **Por** Codex

## Onde está

Fatia 0 em revisão no PR #350, na base `5311347d`. A régua aguarda as regiões visíveis em todas as cenas, com tolerância restrita aos blocos da Visão do caso quando falta o dublê da fonte agregada.

## Última tarefa concluída

Nenhuma. Os 328 PNGs da linha de base foram validados por largura, integridade e SHA-256 em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-1/antes/`. Na revisão anterior da régua, o Playwright gravou 98 cenas. Cerca de 54 mostraram erro ou vazio onde faltava dublê da própria seção. A régua não atesta tabelas ou listas dessas cenas. Para o conteúdo, a referência visual é o atlas na pilha com dados fictícios.

## Próximo passo

- Reexecutar a régua antes e depois com a espera restrita. Validar os gates e o roteiro local do PR.

## Bloqueadores

- A tentativa de `verificar:pr` foi interrompida na fila Chromium para liberar a bancada do #48. Falta o selo e a ativação. A tarefa 1.1 continua aberta.

## Decisões vigentes nesta mudança

- Escala, pesos e foco conforme `design.md`, aprovados em 13/12/2026.
- CSS e teste de escala sob o item 61. A alteração dos pesos das abas para 400 e 500 pertence à fatia 2.

## Pendente de confirmação do solicitante

Nenhuma nesta etapa.
