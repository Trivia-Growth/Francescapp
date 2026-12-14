# Estado — refinamento-visual-delicadeza

**Atualizado em** 14/12/2026 · **Branch** `codex/refinamento-visual-componentes` · **Por** Codex

## Onde está

As fatias 0 e 1 entraram na main pelos PRs #350 (`8c469b75`) e #354 (`b472af09`). A fatia 2 está no draft #357, com base em `8511a4c2`. O delta de revisão segue os achados de `1fa7b87a` e as decisões da coordenação.

## Última tarefa concluída

- 1.1. Playwright aprovou a régua revisada em 49 cenas a 1440 px e 49 a 390 px. Os 328 PNGs da linha de base `5311347d` foram validados por largura, integridade e SHA-256.
- `verificar:pr` gravou o selo em `1c43c6ee` e `verificar:ativacao` terminou com 342 provas Playwright aprovadas e 14 pulos condicionais da suíte. O run `49144325243` ficou verde em `15d9fdd1`. A Administradora fictícia abre Equipe e o Case Manager fictício recebe recusa ao abrir a mesma rota na pilha local.
- Álbum comparativo e lista computada em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-1`. A régua aguarda as regiões visíveis e tolera dois blocos da Visão do caso que dependem da fonte agregada. Cerca de 54 cenas com dublês medem vazio ou erro. O atlas conectado registra o conteúdo.
- 1.2. O selo do #354 em `73951894` passou com 719 testes Vitest e 343 Playwright. O contrato visual teve 32 aprovações. Toque a 1024 px, foco em Casos e Linha do tempo a 320 px passaram nas focais e no run `49149209660`, que ficou verde antes do merge.
- 1.3. A rodada pós-revisão passou em 117 testes Vitest e 30 Playwright. As provas de conforto e ficha de plantão mantiveram suas asserções. A bancada confirmou mouse a 1440 e 390 px, toque a 390 e 1024 px e o fallback da área de texto com quatro linhas legíveis e expansão manual.
- A régua revisada validou 98 pares de PNGs a 1440 e 390 px e 12 identificações de linha em peso 500 na Auditoria. O álbum e o delta por achado estão em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-2/revisao`.
- O primeiro selo em `aa677351` teve seis falhas de Playwright. As focais seguintes passaram em 15 cenários após adequar as medidas do acesso e selo, alinhar o calendário do campo de data e corrigir o início do texto da passagem em EstadoErro. As provas da Linha do tempo e do Meu turno conservam as expectativas.

## Próximo passo

- Executar os gates do #357, seguir a ativação pelo selo, conferir a CI e enviar o HEAD para reconferência.

## Bloqueadores

- Nas fatias anteriores, conexão Supavisor, pooler e regras de atendimento ficaram fora da execução da VM e da seleção da CI. A evidência está nos PRs #350 e #354.
- `web/estilos/administracao.css:167–170` e `194–199` mantém os pesos e tamanhos de selo da Equipe. Remover a sobrescrita fica na fatia 3, conforme decisão da coordenação.
- A confirmação para Encerrar acesso em `web/preautorizacoes-familiares.tsx:126` e `web/acesso-familia.tsx:163` fica nas fatias de tela.

## Decisões vigentes nesta mudança

- Escala, pesos e foco conforme `design.md`, aprovados em 13/12/2026.
- Utilitárias de peso alto usam 600 enquanto os componentes adotam a escala. Na fatia 2, as abas base passam a 400 e 500 e conservam o filete de seleção.
- A caixa de marcar e a chave nascem como componentes base. A adoção em permissões e a gravação automática ficam na fatia 4.
- Controles padrão conservam 44 px em tela estreita ou com ponteiro grosseiro. Somente tela a partir de 64 rem com ponteiro fino usa as medidas compactas. A digitação mantém 16 px nos recortes protegidos.
- Borda de campo `#928674` mede 3,01:1 sobre `#ebeddf` e 3,45:1 sobre a superfície branca do campo. O contrato registra a exceção de 2,90:1 no exterior sobre `--panel`.

## Pendente de confirmação do solicitante

- Revisão independente da fatia 2 antes da ativação.
