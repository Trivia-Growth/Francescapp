# Ações na primeira dobra · Ficha e Meu turno

Correção dos dois pontos levantados na [prova integrada 4.3](../README.md), sobre `c1b36d29`. Recorte de 390 × 844 px no Chromium 159, com dados fictícios do mesmo roteiro e fontes locais carregadas. As capturas mostram a posição inicial, sem rolar ou acionar a tela.

| Ação | Antes | Depois | Espaço até a barra após o ajuste | Comparativo |
|---|---:|---:|---:|---|
| Ficha · Alterar etapa | y=762–806 | y=722–766 | 7 px | [Antes e depois](ficha-390.webp) |
| Meu turno · Passagem e encerramento | y=757–801 | y=717–761 | 12 px | [Antes e depois](turno-390.webp) |

A barra móvel começa em y=773 px nos dois builds. Os alvos mantêm 44 px de altura. O contexto da Ficha da equipe perdeu 40 px de espaçamento vertical no contêiner compacto entre cabeçalho, índice e início do painel. Estado do turno, localização opcional e confirmação de audiência seguem nos fluxos existentes. A mudança é de CSS.

## Reprodução

Na raiz do checkout, com Node 22 e Chromium do Playwright já instalados, rode sob a trava local. Use um diretório de saída novo.

```sh
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh sh -c '
  mkdir -p tmp &&
  VITE_FFCM_LISTA_CASOS_RICA=true pnpm run build:web &&
  node --experimental-transform-types scripts/prova-celular/redesign-integrado.mjs web/dist tmp/dobra dobra
'
```

O roteiro grava as duas capturas e `dobra.json` antes de verificar os limites. Em `c1b36d29`, as medidas reproduzem a oclusão e a asserção da Ficha falha. No build ajustado, as duas ações cabem inteiras antes da barra, com rolagem zero.

As demais divergências de composição continuam nos pontos de aceite da prova integrada.
