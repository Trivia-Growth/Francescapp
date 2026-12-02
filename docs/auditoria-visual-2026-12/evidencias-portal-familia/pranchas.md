# Portal da família · revisão Spec

Evidência local do [draft #182](https://github.com/Trivia-Growth/Francescapp/pull/182). A comparação de interface usa a base `0bfba5048435b76aec182eba42e7effd6e212111` e o produto corrigido `6c1d393f555b4a0b26cf67afa17147b4049944fc`, com Node 22.23.5, Chromium 159.0.8154.6 e API interceptada no navegador. Pessoas, conteúdo, sessão, datas e arquivo são fictícios. [Linha de base legada `a8cf62db`](README.md) · [Prova conectada de `20f492df` com o servidor #184](final.md)

## Pranchas

| Largura | Referência e build | Revisão antes/depois | Captura nativa do Portal |
| --- | --- | --- | --- |
| 390 × 844 | [R6 e build](comparativo-390.webp) | [Antes e depois](antes-depois-390.webp) | [Regiões em escala 1:1](recorte-nativo-390.webp) |
| 1440 × 900 | [R7 e build](comparativo-1440.webp) | [Antes e depois](antes-depois-1440.webp) | [Regiões em escala 1:1](recorte-nativo-1440.webp) |

O [original R6](../referencias/R6.png) tem 897 × 1752 px. O recorte da tela dentro da moldura do aparelho usa a caixa nativa `(50, 55, 851, 1685)`. O [original R7](../referencias/R7.png) tem 1672 × 941 px e conserva a composição inteira. Cada referência é redimensionada proporcionalmente para a mesma largura em pixels do build ao lado. O build usa viewport em escala 1:1, sem ajuste de zoom ou recorte da dobra. O recorte nativo mantém o Portal como renderizado e inclui regiões abaixo da dobra. A evidência adicional registra [320 px](portal-320.webp), [768 px](portal-768.webp) e [foco antes do Enter a 390 px](teclado-390.webp).

A comparação acompanha cor, contraste, perfil de leitura e distribuição das ações a partir de R6/R7 e do feedback do dono sobre a fatia 1. A identidade vem da carteira familiar ou da confirmação do caso. O nome de preferência vem da projeção de Dados. A primeira publicação vem dos metadados do feed #178 e o Plano da página de objetivos com `visibilidade=publica`. A marca no feed é individual. A lista da equipe segue o estado vazio do contrato. Retratos, agenda, mensagens, contato direto e o resumo do último turno das referências seguem sem fonte familiar para essa composição. Relatórios do cuidado abre o destino existente por período.

## Resultados da revisão

| Achado | Antes | Depois |
| --- | --- | --- |
| Audiência de Documentos | Após o 403, a aba sumiu. O atalho e o link continuaram ativos. Enter repetiu a leitura recusada, totalizando dois GETs de Documentos. | Aba, atalho e link deixam de existir nesse caso. O feed conserva somente o tipo, a data e a marca do metadado autorizado pelo #178. Voltar a Dados conserva o total de um GET de Documentos. Outra seção e outro vínculo autorizado permanecem operáveis. |
| Acolhimento e identidade | Nome antes do acolhimento no DOM nas quatro larguras. A ação e a identidade estavam em fileiras diferentes no desktop. | Acolhimento precede a identidade no DOM nas quatro larguras. A 1440 px, identidade e ações dividem a mesma fileira, preservando os destinos nativos. O retorno e o índice dividem a faixa seguinte. |
| Teclado durante o 503 | Enter em Tentar deixava foco no `BODY` enquanto a resposta ficava pendente. | Enter move o foco para o título estável Atualizações do caso. O título conserva o foco na espera e no erro. A resposta respeita o foco movido pelo usuário. Com revogação confirmada, a Ficha fecha e o foco retorna ao título da lista. A recuperação do Plano e da paginação mantém seus próprios contextos. |
| Resposta tardia da marca | Em `11c9618d`, um POST do corte A pendente e um cursor 422 permitiam Atualizar lista. O documento de B apareceu como Novo e a confirmação tardia de A retirou esse selo indevidamente. | A confirmação usa `visto_ate` do servidor na lista que estiver vigente e conserva a página. O documento publicado 1 µs após A continua Novo em B, inclusive depois de paginar. O teste fez um único POST e quatro GETs do feed, correspondentes à abertura, cursor recusado, atualização explícita e nova página. A troca de caso e a expiração com POST pendente conservaram só o POST original. |

Os focais cobrem também 403 de Plano e Diário. Ao voltar a Dados, o Plano recusado perde a prévia e a ação. O Diário recusado conserva o metadado publicado sem destino acionável. O teste de Documentos exercita Orientações por teclado, nenhum GET lateral de Diário, relatório ou arquivo, e abre Documentos com outro vínculo. [Observação anterior](spec-antes.json) · [Observação corrigida em `46fbf178`](spec-depois.json)

## Medidas da composição

| Viewport | Acolhimento antes/depois, topo em px | Primeira publicação antes/depois, topo em px | Fim da publicação / limite livre, depois | Primeira ação, depois |
| --- | ---: | ---: | ---: | ---: |
| 320 × 800 | 336 / 77 | 647 / 549 | 611 / 729 px | 453 ms |
| 390 × 844 | 309 / 77 | 591 / 493 | 556 / 773 px | 389 ms |
| 768 × 900 | 357 / 78 | 669 / 511 | 574 / 837 px | 448 ms |
| 1440 × 900 | 256 / 69 | 618 / 491 | 554 / 900 px | 399 ms |

Uma navegação por tamanho em loopback sem latência artificial, com contexto vazio. O roteiro verifica ordem no DOM, posição da identidade e do atalho lado a lado no desktop, publicação acima da barra inferior, largura útil sem rolagem horizontal, alvo de 44 px, DM Sans e Cormorant Garamond carregadas, foco visível e Enter no destino canônico Diário. Em caso único foram quatro GETs na primeira dobra em ambos os builds: sessão, lista de vínculos, feed e Plano. Diário só consulta quando acionado. [Medidas anteriores](medidas-antes-spec.json) · [Medidas corrigidas e orçamento](medidas.json)

O asset botânico reutiliza [a arte institucional da prancha de Casos](../casos-media/botanica.webp) como fundo CSS decorativo. É a imagem original de 228 × 249 px, com 10.110 bytes, sem texto, pessoas ou dados do caso. O bundle emite um WebP com hash, carregado pela folha do Portal, com sobreposição oliva atrás do texto. O JavaScript de entrada passou de 177,73 kB para 178,02 kB gzip entre os builds da revisão. O chunk do Portal terminou em 3,45 kB JS e 1,63 kB CSS gzip. O percurso carregou 246.070 bytes de JS gzip até a primeira ação. O build mantém o aviso existente de chunk inicial superior a 500 kB antes de gzip.

## Reprodução local

Execute na raiz com Node 22, as dependências do lockfile e o Chromium do Playwright disponíveis. O roteiro de comparação usa Python 3 e Pillow.

```sh
mkdir -p "$HOME/.cache"
export TMPDIR="$(mktemp -d "$HOME/.cache/ffcm-portal-local.XXXXXX")"
export FFCM_PROVA_CELULAR_PORTA=5191
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  pnpm exec playwright test --config playwright.config.ts --reporter=line \
  --output "$TMPDIR/playwright" scripts/prova-celular/portal-familia.pw.ts
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$TMPDIR/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node scripts/prova-celular/portal-familia-capturas.mjs \
  "$TMPDIR/build" "$TMPDIR/capturas" "$(git rev-parse HEAD)"
python3 scripts/prova-celular/portal-familia-pranchas.py "$TMPDIR/capturas" \
  docs/auditoria-visual-2026-12/referencias "$TMPDIR/pranchas"
```

Os 12 cenários Chromium passaram com a correção da corrida em `46fbf178`. Depois do ajuste de tipagem `6c1d393f`, passaram de novo os três focais afetados de corte, troca de pessoa e sessão expirada, além da nova captura do build. Para reproduzir a corrida do selo, filtre por `200 tardio`. Compare com `11c9618d` usando o mesmo teste, que fica vermelho na confirmação antiga. Para reproduzir as pranchas antes/depois, execute o capturador sobre o build de `0bfba504` com `antes` como último argumento e passe a pasta das capturas anteriores como quarto argumento do gerador.

A pilha conectada anterior confirmou o Plano dedicado 401→200, o 403 de outro vínculo e um efeito/auditoria da marca repetida no mesmo corte, usando `20f492df` com o servidor #184 `76d8829c`. A revisão reproduziu o consumidor com fixtures locais. [Relatório conectado](final.md)
