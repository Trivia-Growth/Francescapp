# Portal da família

Evidência local do [draft #182](https://github.com/Trivia-Growth/Francescapp/pull/182), tarefas 2.3 e C4.2 do redesign. Build da árvore de produto `20f492df5a2da7b6464c02ce48ce651514be2056` sobre main `5c13ec41`, Node 22.23.5 e Chromium 159.0.8154.6, com API interceptada no próprio navegador. Pessoas, conteúdo, sessão, datas e arquivo são fictícios.

## Pranchas

| Largura | Prancha | Captura nativa do Portal |
| --- | --- | --- |
| 390 × 844 | [R6 e build](comparativo-390.webp) | [Regiões em escala 1:1](recorte-nativo-390.webp) |
| 1440 × 900 | [R7 e build](comparativo-1440.webp) | [Regiões em escala 1:1](recorte-nativo-1440.webp) |

O [original R6](../referencias/R6.png) tem 897 × 1752 px. O recorte da tela dentro da moldura do aparelho usa a caixa nativa `(50, 55, 851, 1685)`. O [original R7](../referencias/R7.png) tem 1672 × 941 px e conserva a composição inteira. Cada referência é redimensionada proporcionalmente para a mesma largura em pixels do build ao lado. O build usa viewport em escala 1:1, sem ajuste de zoom ou recorte da dobra. O recorte nativo mantém o Portal como renderizado e inclui regiões abaixo da dobra. A evidência adicional registra [320 px](portal-320.webp), [768 px](portal-768.webp) e [foco antes do Enter a 390 px](teclado-390.webp).

A comparação acompanha cor, contraste, perfil de leitura e distribuição das ações a partir de R6/R7 e do feedback do dono sobre a fatia 1. A identidade vem da carteira familiar ou da confirmação do caso. O nome de preferência vem da projeção de Dados. A primeira publicação vem dos metadados do feed #178 e o Plano da página de objetivos com `visibilidade=publica`. A marca no feed é individual. A lista da equipe segue o estado vazio do contrato. Retratos, agenda, mensagens, contato direto e o resumo do último turno das referências seguem sem fonte familiar para essa composição. Relatórios do cuidado abre o destino existente por período.

## Medidas da amostra

| Viewport | Primeira ação desde a navegação | Primeira publicação desde a navegação | Fim da primeira publicação / limite livre |
| --- | ---: | ---: | ---: |
| 320 × 800 | 466 ms | 480 ms | 710 / 729 px |
| 390 × 844 | 403 ms | 419 ms | 654 / 773 px |
| 768 × 900 | 401 ms | 426 ms | 732 / 837 px |
| 1440 × 900 | 407 ms | 419 ms | 681 / 900 px |

Os valores vêm de uma navegação por tamanho em loopback sem latência artificial e com cache de contexto vazio. O roteiro verifica a identidade, o atalho e a primeira publicação acima da barra móvel, ausência de rolagem horizontal no documento, alvo de pelo menos 44 px, carregamento de DM Sans e Cormorant Garamond, foco visível e Enter que abre o Diário no caso e foca o título da Ficha. A primeira dobra abriu quatro GETs por cenário de caso único: sessão, lista de vínculos, feed e página de Plano. O GET do Diário só sai ao acionar seu destino. [Medidas brutas](medidas.json)

D8 no build local com as mesmas dependências da base. O JavaScript de entrada foi de 176,94 kB para 177,73 kB gzip (+0,79 kB) e o chunk do Portal mediu 2,99 kB JS e 1,39 kB CSS gzip. O percurso capturado transferiu no total 245.322 bytes de JavaScript gzip até a primeira ação, incluindo os módulos comuns da casca e da Ficha. O build conserva o aviso de chunk inicial acima de 500 kB antes de gzip.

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

Os seis cenários Chromium cobrem zero, um e vários vínculos, entrada dedicada e gerenciada, feed e Plano independentes, cursor opaco, descarte em troca e revogação, 503 por projeção, 404 com a experiência anterior, sessão expirada, marca com corte e identidade originais após perder resposta, abertura por Enter e nova guia, guard de rascunho, publicação textual, objetivos apenas de leitura e documento autorizado com download sob demanda e 403 local. Se apenas o Plano responder 401, a rota canônica de sessão e o vínculo são reconfirmados antes de continuar; se o vínculo segue válido, o feed continua disponível. Quando o feed retorna 404, o Portal cancela a leitura do Plano que ainda estiver em voo, descarta sua prévia e monta a projeção anterior de Dados do paciente. A confirmação de leitura e a auditoria de servidor e banco são do contrato #178. A prova positiva do Plano no backend corrigido segue na coordenação do #184.
