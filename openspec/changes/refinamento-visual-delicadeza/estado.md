# Estado — refinamento-visual-delicadeza

**Atualizado em** 14/12/2026 · **Branch** `codex/refinamento-visual-permissoes` · **Por** Claude Code (retomada do Codex)

## Onde está

As fatias 0 e 1 entraram na main pelos PRs #350 (`8c469b75`) e #354 (`b472af09`). A fatia 2 entrou pelo #357 em `2ff272de`. A fatia 3 entrou pelo #358 em `5f2aba49`, com as duas verificações de Qualidade em verde. A fatia 4A parte desse commit e cobre permissões e a confirmação de encerramento.

## Última tarefa concluída

- 1.1. Playwright aprovou a régua revisada em 49 cenas a 1440 px e 49 a 390 px. Os 328 PNGs da linha de base `5311347d` foram validados por largura, integridade e SHA-256.
- `verificar:pr` gravou o selo em `1c43c6ee` e `verificar:ativacao` terminou com 342 provas Playwright aprovadas e 14 pulos condicionais da suíte. O run `49144325243` ficou verde em `15d9fdd1`. A Administradora fictícia abre Equipe e o Case Manager fictício recebe recusa ao abrir a mesma rota na pilha local.
- Álbum comparativo e lista computada em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-1`. A régua aguarda as regiões visíveis e tolera dois blocos da Visão do caso que dependem da fonte agregada. Cerca de 54 cenas com dublês medem vazio ou erro. O atlas conectado registra o conteúdo.
- 1.2. O selo do #354 em `73951894` passou com 719 testes Vitest e 343 Playwright. O contrato visual teve 32 aprovações. Toque a 1024 px, foco em Casos e Linha do tempo a 320 px passaram nas focais e no run `49149209660`, que ficou verde antes do merge.
- 1.3. A rodada pós-revisão passou em 117 testes Vitest e 30 Playwright. As provas de conforto e ficha de plantão mantiveram suas asserções. A bancada confirmou mouse a 1440 e 390 px e toque a 390 e 1024 px.
- A régua revisada validou 98 pares de PNGs a 1440 e 390 px e 12 identificações de linha em peso 500 na Auditoria. O álbum e o delta por achado estão em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-2/revisao`.
- O primeiro selo em `aa677351` teve seis falhas de Playwright. As focais seguintes passaram em 15 cenários após adequar as medidas do acesso e selo, alinhar o calendário do campo de data e corrigir o início do texto da passagem em EstadoErro. As provas da Linha do tempo e do Meu turno conservam as expectativas.
- Em `5c512f96`, selo e ativação local passaram. A reconferência mediu o ícone de Calendário encolhido e a altura fixa em navegadores sem `field-sizing`. A rodada de reprodução confirmou 4 px de largura a 1440, 10 px a 390 e 120 px fixos nas áreas de texto, inclusive Turnos do dia.
- As sete focais da reconferência passaram após G1/G2. A bancada mede o SVG em 16 × 16 px a 1440 e 390 com mouse e a 390 e 1024 com toque. Área de texto e Turnos do dia crescem a partir de 84 px também com suporte nativo desativado na prova; foco e leitura das sete linhas foram conferidos.
- No HEAD `22e6a9f5` do #357, selo e ativação passaram com 360 provas Playwright, e os dois jobs da CI `49229440802` ficaram verdes. Equipe abriu para a Administradora e recusou acesso direto ao Case Manager nas duas larguras após preparar a fixture cifrada. O álbum final está no subdiretório `reconferencia` das evidências da fatia 2.

- 1.4. A régua final passou em 98 cenas, com 49 por largura e oito pares adicionais de menu. Confirmados em Chromium o trilho recolhido, a gaveta móvel, o índice compacto, o foco do título sem contorno e os controles com foco. Desktop com mouse mediu 40 px no menu e 34 px no índice. Toque a 390 e 1024 px e mouse a 390 px mantiveram o mínimo de 44 px.
- Selos de Equipe em 12 px/500 nos quatro tons, com Conta ativa no desenho base. A V2 preservou o e-mail inteiro a 1440 px após ajustar o recuo entre avatar e texto para acomodar o índice de 232 px. Duas recusas de acesso direto passaram com dublês. `verificar:rapido` validou lint e typecheck. Evidência em `/home/lucas/.orca/bots/devinho/reports/francescapp-revisao-visual-2026-12/execucao/etapa-3`.

- A revisão independente pediu cobertura automática da navegação e ajustes H2–H7. O delta usa a mesma variante de ponteiro para as alturas compactas, mantém 12 px na barra móvel com peso 500 para o destino atual e usa a presença da coleção de Equipe para ocultar a migalha. A reconferência mantém cabeçalhos de tabela em 12/16 px e peso 500 (§3.8 do plano), com contorno neutro para acesso revogado tanto em Equipe como em Acessos. O traço da seta do seletor compacto usa uma unidade válida para a borda e a prova verifica os estados aberto e fechado.

## Próximo passo

- A revisão Opus da 4A em `e7578124` aprovou regras e idempotência e pediu cinco ajustes de interface. A resposta da revisão mantém a região viva, concilia resultado incerto com a leitura existente, corrige a ajuda para marcas sem efeito, deixa uma confirmação do pedido atual e recupera o foco ao encerrar acesso familiar.
- Em `91c42c25`, as seis focais Playwright e as 98 cenas da régua passaram. A conferência aprovou o código e encontrou a prova indireta de Crise ainda ligada ao formulário antigo. O delta adapta o teste, distingue a releitura em curso da espera e alinha a coluna de chaves a 1440 px.
- Em `c56cc3d5` (merge da main `fc4e448a`, sem conflito), `verificar:pr` passou com 59 arquivos e 358 testes Vitest, 369 Playwright e 15 pulos condicionais. Nenhuma suíte de banco foi afetada.
- A prova conectada de Dar acesso falhou na primeira tentativa no HEAD `c56cc3d5`. O localizador `[aria-current="step"]` encontrou também o passo estático do diálogo Novo caso, em `web/index.html`, vindo do #340 na main. O delta restringe o localizador à lista "Passos" do assistente e mantém a asserção do passo atual. Com a pilha descartável, a segunda tentativa terminou com `DAR_ACESSO_E2E_OK`: A–E positivos e F com recusas 403 exatas para profissional comum, Financeiro, Família e CM em caso alheio.
- Próximo: novo selo no HEAD com esse delta, `verificar:ativacao`, `scripts/pr-pronto.sh` e os jobs `verificar-ativacao` e `verificar-banco` da CI.

## Bloqueadores

- Nas fatias anteriores, conexão Supavisor, pooler e regras de atendimento ficaram fora da execução da VM e da seleção da CI. A evidência está nos PRs #350 e #354.
- A estrutura de menus e os links das migalhas ficam com a frente de navegação. A limpeza de foco em `ecomapa-rede.css` fica na fatia da tela.
- Equipe fica fora da fatia 4A por conflito de arquivo com o #349. Configuração, Acessos e Histórico seguem na fatia 4B.
- As áreas de texto nativas de `web/demonstracao.ts` mantêm as classes visuais. Ligar o fallback na demonstração e adotar a marca de opcional nos formulários ficam para as próximas fatias.

## Decisões vigentes nesta mudança

- Escala, pesos e foco conforme `design.md`, aprovados em 13/12/2026.
- Utilitárias de peso alto usam 600 enquanto os componentes adotam a escala. Na fatia 2, as abas base passam a 400 e 500 e conservam o filete de seleção.
- A caixa de marcar e a chave nascem como componentes base. A adoção em permissões e a gravação automática ficam na fatia 4.
- Controles padrão conservam 44 px em tela estreita ou com ponteiro grosseiro. Somente tela a partir de 64 rem com ponteiro fino usa as medidas compactas. A digitação mantém 16 px nos recortes protegidos.
- Borda de campo `#928674` mede 3,01:1 sobre `#ebeddf` e 3,45:1 sobre a superfície branca do campo. O contrato registra a exceção de 2,90:1 no exterior sobre `--panel`.

## Pendente de confirmação do solicitante

- Conferência do delta final da fatia 4A, limitada à prova de Crise, à mensagem de espera e ao alinhamento das chaves.
