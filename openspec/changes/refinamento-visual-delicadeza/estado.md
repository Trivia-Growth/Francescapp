# Estado — refinamento-visual-delicadeza

**Atualizado em** 13/12/2026 · **Branch** `codex/refinamento-visual-componentes` · **Por** Codex

## Onde está

As fatias 0 e 1 entraram na main pelos PRs #350 (`8c469b75`) e #354 (`b472af09`). A fatia 2 parte de `8511a4c2` e aplica o plano aos componentes base.

## Última tarefa concluída

- 1.1. Playwright aprovou a régua revisada em 49 cenas a 1440 px e 49 a 390 px. Os 328 PNGs da linha de base `5311347d` foram validados por largura, integridade e SHA-256.
- `verificar:pr` gravou o selo em `1c43c6ee` e `verificar:ativacao` terminou com 342 provas Playwright aprovadas e 14 pulos condicionais da suíte. O run `49144325243` ficou verde em `15d9fdd1`. A Administradora fictícia abre Equipe e o Case Manager fictício recebe recusa ao abrir a mesma rota na pilha local.
- Álbum comparativo e lista computada em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-1`. A régua aguarda as regiões visíveis e tolera dois blocos da Visão do caso que dependem da fonte agregada. Cerca de 54 cenas com dublês medem vazio ou erro. O atlas conectado registra o conteúdo.
- 1.2. O selo do #354 em `73951894` passou com 719 testes Vitest e 343 Playwright. O contrato visual teve 32 aprovações. Toque a 1024 px, foco em Casos e Linha do tempo a 320 px passaram nas focais e no run `49149209660`, que ficou verde antes do merge.

## Próximo passo

- Capturar a base a 1440 e 390 px, conferir a implementação dos componentes e comparar as duas fases da régua.

## Bloqueadores

- Nas fatias anteriores, conexão Supavisor, pooler e regras de atendimento ficaram fora da execução da VM e da seleção da CI. A evidência está nos PRs #350 e #354.

## Decisões vigentes nesta mudança

- Escala, pesos e foco conforme `design.md`, aprovados em 13/12/2026.
- Utilitárias de peso alto usam 600 enquanto os componentes adotam a escala. Na fatia 2, as abas base passam a 400 e 500 e conservam o filete de seleção.
- A caixa de marcar e a chave nascem como componentes base. A adoção em permissões e a gravação automática ficam na fatia 4.
- Borda de campo `#928674` mede 3,01:1 sobre `#ebeddf` e 3,45:1 sobre a superfície branca do campo. O contrato registra a exceção de 2,90:1 no exterior sobre `--panel`.

## Pendente de confirmação do solicitante

- Revisão independente da fatia 2 antes da ativação.
