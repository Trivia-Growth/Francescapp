# Iteração da casca, da Home e de Casos

Capturas de Chromium em loopback com perfis fictícios, em 390 × 844 e 1440 × 900. Os painéis abaixo registram decisões da revisão visual de 02/12, antes de ligar os totais do [#162](https://github.com/Trivia-Growth/Francescapp/pull/162).

| Comparação | Decisão conferida no navegador |
|---|---|
| [R4, Casos na base b98cdaa e ajuste c00e951](casos-desktop.jpg) | A tabela passou a ocupar 833 px dos 835 px internos do painel. O cabeçalho, as linhas e os separadores usam a largura disponível. |
| [Chegada a Casos por Enter e por clique](foco-casos-1440.jpg) | Por teclado, o contorno acompanha os 77 px do título. Por clique, o título recebe foco programático. Busca, filtros e paginação preservaram alvos de 44 px. |
| [R6, seletor familiar e cabeçalho ajustado em 9e1a09d](comparacao-familia-entrada-390.jpg) | Em 390 px a marca oficial mede 148 px e seu centro fica em x=195. R6 mostra uma pessoa já selecionada. A captura da aplicação mostra a escolha entre os vínculos autorizados antes de abrir o acompanhamento. |

Com a gaveta aberta no build local de produção, a segunda composição eliminou as duas ocorrências de violação de estilo observadas na base. Escape, clique no fundo, contenção de foco e retorno ao gatilho passaram. A sonda intencional de Trusted Types foi bloqueada. O roteiro percorreu 19 seções e 13 áreas nas fixtures.

Na montagem de equipe, Cormorant Garamond e DM Sans foram carregadas do próprio build. O refinamento da tabela, da assinatura móvel e da ação de agenda manteve a primeira linha de Casos em y=269 px e a primeira ação da fila em y=568 px. Essas medidas correspondem à iteração anterior à exibição dos agregados.
