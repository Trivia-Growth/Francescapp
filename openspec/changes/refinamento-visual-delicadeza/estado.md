# Estado — refinamento-visual-delicadeza

**Atualizado em** 13/12/2026 · **Branch** `codex/refinamento-visual-tokens` · **Por** Codex

## Onde está

Fatia 1 no PR #354, empilhado no #350. Revisão independente pediu proteger campos em toque a partir de 1024 px, manter o peso das abas selecionadas, usar entrelinha proporcional e preservar a largura original do título. Correções feitas, com teste Chromium de toque a 1024 px.

## Última tarefa concluída

Nenhuma com os gates completos. No HEAD de revisão anterior, o contrato visual passou com 31 testes, conforto/axe passou em 10 cenários, e Chromium verificou corpo e foco no título a 390 e 1440 px. A pilha local também confirmou o acesso da Administradora à Equipe e a recusa ao Case Manager. A nova revisão de CSS exige repetir as provas afetadas.

A régua em validação espera a carga em todas as cenas e restringe a tolerância aos blocos da Visão do caso sem fonte agregada. Em cerca de 54 cenas anteriores, a ausência do dublê da própria seção limitou a régua ao vazio ou erro. O álbum conectado é a evidência visual do conteúdo.

## Próximo passo

- Reexecutar o contrato visual, a prova de conforto afetada, o álbum e a régua da revisão atual. Executar os gates de ativação e solicitar reconferência independente.

## Bloqueadores

- A rodada parcial do álbum foi encerrada após os achados de revisão, e a bancada foi cedida ao #48. A medição `depois` e os gates aguardam a devolução da vaga.

## Decisões vigentes nesta mudança

- Escala, pesos e foco conforme `design.md`, aprovados em 13/12/2026.
- CSS e teste de escala sob o item 61. A alteração dos pesos das abas para 400 e 500 pertence à fatia 2.
- Borda de campo `#928674` mantém 3,01:1 sobre `#ebeddf`, onde `#978c7a` mede 2,79:1.
- Utilitárias legadas de peso alto usam 600. Nas abas, o filete mantém a indicação de seleção. As folhas específicas de casca e componentes seguem as próximas fatias.

## Pendente de confirmação do solicitante

Nenhuma nesta etapa.
