# Primeira validação integrada · d7ba4ee

Build `d7ba4eef0677215a3537298096b1968c98a19546`. Node 22.23.5 e Chromium 159.0.8154.6. A série principal usou 390 × 844 e 1440 × 900, três amostras por largura e por atraso de 0, 300 e 1.200 ms. Vite preview em loopback, interceptação da API com fixtures, cache HTTP desativado, Service Worker bloqueado e tráfego externo barrado. A prova manual usou HTTP em loopback com as mesmas respostas fictícias e controles de revogação no terminal. [Ambiente da matriz](ambiente-matriz.json) · [Ambiente das interações](ambiente-interacoes.json) · [Roteiro manual](../roteiro-manual.md)

A base tem frontend de `407d641` no build `278ea19`, mesmo Chromium, Node, viewports, atrasos e método. A carga inicial de um minuto variou de 14,4 na base para 3,3 nesta série. A massa nova acrescenta segunda página e agregados, preservando os cinco casos da primeira página profissional. Os resultados caracterizam o laboratório local. A diferença de carga e o novo conteúdo limitam a atribuição de pequenas variações ao frontend. [Linha de base e dados brutos](../../base-407d641/README.md)

O build terminou com código 0. A matriz gravou **78 contextos e 154 fases**, incluindo os dois retornos após 61 s. O comando externo encerrou com código 143 após a última gravação. As 33 interações e as seis jornadas manuais terminaram com código 0. O arquivo manual registra somente rotas sem identificadores, status e verificações. [Matriz](medicoes.jsonl) · [Interações](interacoes.jsonl) · [HTTP manual por perfil e largura](manual.json)

## Tempos frios e quentes

Valores em ms no formato **base → integrado**. A Ficha mede o comando Voltar e o primeiro objetivo, nessa ordem. A primeira pintura reúne as três entradas frias.

| Viewport | Atraso por API | Primeira pintura | Fila fria | Casos frio | Ficha direta | Home → Casos | Ficha pela lista | Retorno à lista |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 | 0 | 96–164 → 88–156 | 317–410 → 332–431 | 317–404 → 315–328 | 391–424 / 391–424 → 357–383 / 377–400 | 42–60 → 59–62 | 41–56 / 74–106 → 62 / 95 | 44–45 → 44–45 |
| 390 | 300 | 76–132 → 84–112 | 618–674 → 641–648 | 641–651 → 643–658 | 631–732 / 958–1066 → 636–656 / 970–985 | 43–60 → 61–62 | 45–61 / 362–395 → 59–63 / 379–392 | 45–46 → 46–59 |
| 390 | 1200 | 84–120 → 88–124 | 1531–1548 → 1541–1668 | 1556–1565 → 1539–1576 | 1568–1580 / 2801–2813 → 1536–1662 / 2753–2911 | 43–60 → 60–62 | 43–45 / 1262–1311 → 61–62 / 1278–1327 | 39–45 → 45–73 |
| 1440 | 0 | 100–132 → 84–108 | 324–367 → 315–361 | 316–358 → 327–354 | 392–448 / 430–498 → 348–361 / 368–398 | 40–44 → 45–88 | 43–44 / 60–94 → 43–54 / 93–104 | 25–28 → 30–45 |
| 1440 | 300 | 92–176 → 92–112 | 649–682 → 637–645 | 644–675 → 629–653 | 654–825 / 971–1158 → 629–656 / 955–972 | 43–56 → 44–61 | 29–44 / 373–379 → 43–46 / 360–362 | 26–28 → 38–46 |
| 1440 | 1200 | 92–140 → 88–132 | 1550–1649 → 1546–1626 | 1536–1612 → 1553–1556 | 1526–1568 / 2760–2785 → 1535–1672 / 2768–2888 | 44–45 → 44–61 | 29–45 / 1262 → 45–58 / 1278–1291 | 28–33 → 37–46 |

Em Casos frios, do fim do corpo da página ao primeiro quadro com uma linha acionável, o intervalo foi **53,1–79,5 ms a 390 px** e **66,1–84,3 ms a 1440 px**. A partir dos cabeçalhos, foi **54,0–80,3 ms** e **66,9–85,2 ms**. Foram **0/9 acima de 100 ms** por largura nas duas formas de medir. Na base, foram 0/9 a 390 px e 2/9 a 1440 px, ambas acima de 100 ms desde o fim do corpo.

| Série | Largura | Atraso / amostra | Cabeçalhos | Fim do corpo | Linha | Após cabeçalhos | Após fim |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Base | 1440 | 300 ms / 1 | 570,8 | 571,6 | 675,1 | 104,3 | 103,5 |
| Base | 1440 | 1.200 ms / 3 | 1.492,3 | 1.493,1 | 1.611,7 | 119,4 | 118,6 |

A primeira linha chegou a **y=269,3 px** no celular, com centro livre em **9/9** amostras, ante **y=429,5–784,7 px** e **3/9** na base. Na Home, o centro da primeira ação ficou livre nas 18 entradas frias e a fila começou em **y=530,5–589 px** no celular e **y=538,5–542,2 px** no desktop. A matriz registrou zero excesso horizontal e respostas 200 para os WOFF2 locais de Cormorant Garamond e DM Sans. [Trilha da matriz](medicoes.jsonl)

## Orçamento de requisições

Contagens por entrada até a rede estabilizar. As colunas de bytes medem a API fictícia e a soma de assets/documento com cabeçalhos, conforme o Chromium. A casca profissional faz um GET de sessão, um de Avisos e um de audiência financeira nas três entradas frias.

| Entrada | HTTP de API base → integrado | Consultas da rota no integrado | Bytes API | Bytes assets/documento |
| --- | ---: | --- | ---: | ---: |
| Home fria | 9–10 → 8 | Dois GETs da lista (abertas e geral), um do resumo, um de conexão da Agenda e um de compromissos | 4.283 | 594.212 |
| Casos frio | 8–9 → 7 | Um GET da página, um do resumo, um de conexão da Agenda e um de compromissos | 3.641 | 411.732–438.156 |
| Ficha direta fria | 13–14 → 9 | Um GET da lista geral, uma sondagem de edição e quatro leituras da Visão. Zero da Agenda e do resumo | 4.185 | 418.560 |
| Casos pela Home, leituras já concluídas | 0 → 2 | Um GET de revalidação da página e um do resumo. A Agenda em memória é reaproveitada | 1.668 | 0–26.424 |
| Ficha pela lista | 4 → 4 | Quatro leituras da Visão. Zero GET adicional de identificação | 1.238 | 6.828 |
| Retorno à lista | 0 → 4 | Um GET da página, um do resumo, um de conexão da Agenda e um de compromissos | 2.104 | 0 |
| Família, entrada (zero / um vínculo) | — → 2 / 3 | Sessão e página familiar. Com vínculo único, mais um GET de dados familiares do caso. Zero pedidos de equipe | 504–886 | 411.732–412.994 |

Casos de Administrador fez **9 GETs** nas duas larguras. Foram os três comuns, página, resumo, duas sondagens de escrita, barreira de cadastro e catálogo de responsáveis. A distribuição e os indicadores compartilharam o agregado. Abrir a Ficha pelo link direto com um caso na página inicial conservou uma sondagem de edição no perfil profissional. Na navegação em voo, **um GET geral e um GET de resumo no total** serviram Home e Casos, com toque de fato em 390 px. Quando a intenção foi abandonada, a sequência geral foi 503, cancelamento e um 200 no acionamento seguinte. [Interações e estados das requisições](interacoes.jsonl)

## Falhas seletivas e mudança de acesso

| Cenário sob 300 ms, com +1.000 ms na fonte seletiva | 390 px (ação / resposta auxiliar) | 1440 px (ação / resposta auxiliar) |
| --- | ---: | ---: |
| Home com resumo lento | 639 / 1.918 ms | 629 / 1.921 ms |
| Casos com resumo lento | 660 / 1.932 ms | 664 / 1.934 ms |
| Home com Agenda lenta | 660 / 2.236 ms | 703 / 2.272 ms |
| Casos com Agenda lenta | 652 / 2.234 ms | 664 / 2.228 ms |
| Casos com sondagens lentas | 669 / 1.939 ms | 641 / 1.913 ms |

- O 503 do resumo manteve a fila ou lista operável. Recuperar fez um GET do resumo nas quatro combinações de rota e largura. O 503 da Agenda deixou o erro no painel. Com o GET de compromissos retido, a primeira linha abriu a Ficha e a saída de Casos cancelou a leitura.
- O retorno paginado preservou busca, filtro, página 2 e foco, com desvio de rolagem de **0 px** em ambas as larguras. O total exibido foi **25** após o filtro, avanço e retorno. Filtro e página fizeram um GET da lista cada, sem GET do resumo.
- Após 61 s na Home, Casos liberou a primeira linha em **329 ms** nas duas larguras. Nesse percurso, a página geral e o resumo foram consultados mais uma vez.
- No retorno à aba, antes de liberar a ficha de um caso da segunda página, houve apenas o GET de sessão e o GET mínimo de vínculo. No 200, a ficha reapareceu. No 403, a interface removeu a ficha e o caso da lista. A resposta anterior da Visão chegou a completar em ambas as larguras e o conteúdo não reapareceu. No 401 do vínculo, a tela voltou ao acesso. Em outra interação, o 401 da sessão cancelou simultaneamente a página geral e o resumo em voo.
- Com zero ou um vínculo familiar, o navegador só usou sessão, lista e, quando elegível, dados do próprio caso pelas rotas familiares. O 403 direto de Administrador manteve a ficha oculta.

O HTTP manual e a matriz exercitam o comportamento da interface com respostas sintéticas. A autorização real é tratada na prova conectada do servidor e do banco.

Na prova manual, o terminal alterou a massa em memória. A revalidação de vínculo recusou o caso retirado e o resumo profissional passou para **24** casos, **21** com pendência aberta. A expiração subsequente levou à tela de entrada. Os três perfis foram exercitados em ambas as larguras sem substituição de respostas por Playwright. A fixture de Agenda também passou a usar o dia solicitado para a próxima rodada. A matriz e as interações registradas neste diretório ainda usam a data fixa anterior. [Sequência manual](manual.json)

## Inspeção visual preliminar

- **Home, R8 e R9.** O conjunto conserva a hierarquia editorial, ações e fila. O desktop aproxima o arranjo de boas-vindas, atalhos e cartões de trabalho. A foto aprovada da poltrona substitui a cena jurídica do gabarito. No celular, a faixa compacta e a ordem centrada nos casos deixam a primeira ação inteira na dobra. O aviso operacional e a fila ocupam o espaço onde R9 mostra a Agenda.
- **Casos, R4 e R13.** Marfim quente, filete dourado, faixa de São Paulo, indicadores e coluna de distribuição aparecem no desktop administrativo. A lateral de 236 px e o cabeçalho de 68 px se alinham ao guia do solicitante. A coluna “Pessoa acompanhada” quebra o nome fictício longo em várias linhas. No celular, busca e filtros antecedem os registros e o resumo integral vem depois dos casos.
- **Família, R6 e R7.** A assinatura central, o oliva e a barra inferior retomam a linguagem do gabarito. O fluxo medido abre Dados da pessoa vinculada, com iniciais e navegação por seções. A composição de acolhimento com fotografia, compromissos e último registro pertence à fatia posterior. A captura deste SHA mostrou o atalho “Novo objetivo” em Família. Ele leva ao Plano somente leitura e já existia na base. O achado foi encaminhado à coordenação durante a validação.
- **Retorno, R9, R13 e R4.** As capturas de Página 2 preservam a posição real de retorno. O comparativo põe esse recorte ao lado da lista de referência para verificar continuidade de cabeçalho, cartões, estados e navegação.

Os recortes R8, R4, R9 e R13 reaproveitam os eixos e enquadramentos já usados na prova de resumo. A comparação de marca, navegação e fontes usa como contraponto as capturas anteriores de casca a 390 e 1440 px. A montagem preliminar foi conferida em disco. Os painéis de aprovação ficam para o SHA corrigido. [Gerador e referências](../montar-paineis.py)

## Reprodução

Na raiz do checkout do SHA escolhido, com Node 22 e Chromium do Playwright:

```sh
mkdir -p tmp
prova=$(mktemp -d "$PWD/tmp/francescato.XXXXXX")
export TMPDIR="$prova"
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs "$prova/build" "$prova/matriz"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs "$prova/build" "$prova/interacoes" --interacoes
```

Para montar os painéis da rodada final, use Python com Pillow e a fonte DejaVu Sans. Passe ao gerador o diretório `$prova`, a pasta dos PNGs originais e a pasta de saída. O gerador verifica que matriz e interações vieram do mesmo SHA. No celular, usa os recortes de um aparelho do gabarito. No desktop, normaliza a referência para 1.440 px, mantém a captura na escala nativa e inclui dois recortes de detalhe a 800 px cada. As capturas da aplicação usam apenas a massa fictícia. Os PNGs 17, 19, 20, 21, 22 e 26 correspondem, por SHA-256 do gabarito, a R4, R6, R7, R8, R9 e R13. [Gabarito](../../../gabarito-visual.html) · [Gerador](../montar-paineis.py)
