# Estado — refinamento-visual-delicadeza

**Atualizado em** 13/12/2026 · **Branch** `codex/refinamento-visual-tokens` · **Por** Codex

## Onde está

A fatia 0 entrou na main pelo #350 (`8c469b75`). O #354 contém a fatia 1. A revisão independente conferiu as correções de toque a 1024 px, hierarquia das abas, entrelinha proporcional e largura do título. A reconferência aprovou o código em `86ce2992`, com as provas do HEAD final ainda pendentes.

## Última tarefa concluída

- 1.1. Playwright aprovou a régua revisada em 49 cenas a 1440 px e 49 a 390 px. Os 328 PNGs da linha de base `5311347d` foram validados por largura, integridade e SHA-256.
- `verificar:pr` gravou o selo em `1c43c6ee` e `verificar:ativacao` terminou com 342 provas Playwright aprovadas e 14 pulos condicionais da suíte. O run `49144325243` ficou verde em `15d9fdd1`. A Administradora fictícia abre Equipe e o Case Manager fictício recebe recusa ao abrir a mesma rota na pilha local.
- Álbum comparativo e lista computada em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-1`. A régua aguarda as regiões visíveis e tolera dois blocos da Visão do caso que dependem da fonte agregada. Cerca de 54 cenas com dublês medem vazio ou erro. O atlas conectado registra o conteúdo.

## Próximo passo

- No HEAD final do #354, confirmar contrato visual, toque a 1024 px, foco em Casos, Linha do tempo a 320 px e selo de `verificar:pr`. Ativar o PR, conferir a CI e informar a coordenação.

## Bloqueadores

- A rodada de `verificar:pr` em `86ce2992` falhou na Linha do tempo a 320 px. O mesmo cenário passou na ativação local desse HEAD, que terminou com 343 provas aprovadas e 14 pulos condicionais.
- Três provas de infraestrutura foram puladas na VM e registradas nos PRs. A coordenação autorizou seguir. No #350, a CI passou nas 12 suítes de banco que selecionou e deixou as três provas fora da seleção.

## Decisões vigentes nesta mudança

- Escala, pesos e foco conforme `design.md`, aprovados em 13/12/2026.
- Utilitárias de peso alto usam 600. Nas abas, o filete indica seleção. A mudança dos pesos das abas para 400 e 500 fica na fatia 2.
- Borda de campo `#928674` mede 3,01:1 sobre `#ebeddf` e 3,45:1 sobre a superfície branca do campo. O contrato registra a exceção de 2,90:1 no exterior sobre `--panel`.

## Pendente de confirmação do solicitante

- Aprovação do #354 no HEAD final após a CI.
