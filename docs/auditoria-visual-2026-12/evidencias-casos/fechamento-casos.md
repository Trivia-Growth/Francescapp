# Casos · prova no build congelado de 720dd072

O frontend `720dd0724eee4a48c02d5037599194f508468c7f` foi compilado em ON e OFF. A jornada conectada usou o servidor revisado `fac55b6f6845544b0a68d8e8145911e6d1a755ac` com Auth, Deno, handlers HTTP e PostgreSQL descartáveis em loopback. Os demais ensaios usaram API fictícia de mesma origem em Vite. Chromium 159.0.8154.6 e Node 22.23.5 nas duas formas de execução. [Resultados e comandos de SQL/HTTP](revisao-servidor.md) · [Roteiro para clicar no modo rico](modo-rico.md#clicar-no-servidor-fictício) · [Roteiro para clicar no modo compatível](README.md#roteiro-para-lucas-no-modo-compatível)

## Primeira linha, resposta e volta

Mediana em ms (mín–máx). Foram três contextos Chromium novos por combinação, 24 no total. O atraso de 300 ms incidiu em cada resposta da fixture, inclusive a API de sessão. Os arquivos estáticos receberam seu tempo local normal. O fim da página é o término da resposta HTTP da lista e a primeira linha é o primeiro quadro com a ação de abrir a pessoa habilitada. Na volta quente, a página autorizada ainda está em memória. Na volta expirada, o roteiro adianta apenas `Date.now()` em 61 s. Os módulos e o relógio de performance do navegador permanecem carregados.

| Modo e perfil | Largura | Primeira linha a frio | Fim da página a frio | Volta quente | Volta expirada | GET + POST frios | GET + POST por volta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ON · profissional | 390 | 980,2 (955,3–1.107,9) | 971,4 (953,3–1.106,2) | 61,4 (61,2–61,6) | 360,2 (360,0–360,8) | 6 + 1 | 3 + 1 |
| ON · profissional | 1440 | 1.010,1 (998,7–1.034,7) | 995,1 (982,4–1.034,9) | 45,4 (39,8–61,3) | 357,6 (340,1–359,6) | 6 + 1 | 3 + 1 |
| ON · administrador | 390 | 995,2 (992,3–1.067,6) | 982,8 (969,2–1.052,9) | 61,3 (60,8–62,2) | 360,9 (358,5–361,6) | 9 + 1 | 2 + 1 |
| ON · administrador | 1440 | 984,1 (981,6–1.015,9) | 973,9 (959,6–1.003,3) | 48,5 (44,8–61,6) | 345,1 (338,9–357,9) | 9 + 1 | 2 + 1 |
| OFF · profissional | 390 | 1.016,1 (967,6–1.111,1) | 1.002,6 (955,6–1.094,6) | 61,8 (60,9–62,1) | 360,1 (354,5–361,2) | 7 + 0 | 4 + 0 |
| OFF · profissional | 1440 | 998,4 (973,8–999,3) | 981,6 (963,1–983,1) | 45,2 (45,1–55,6) | 342,8 (338,5–344,9) | 7 + 0 | 4 + 0 |
| OFF · administrador | 390 | 951,4 (943,9–1.348,5) | 941,9 (940,1–1.345,1) | 61,7 (61,7–79,2) | 345,5 (344,6–345,6) | 9 + 0 | 2 + 0 |
| OFF · administrador | 1440 | 978,0 (960,6–987,6) | 968,7 (945,3–980,3) | 45,3 (44,8–50,5) | 344,8 (344,0–345,1) | 9 + 0 | 2 + 0 |

A primeira ação ficou na dobra, com o centro livre e sem excesso horizontal, nas 24 entradas. O intervalo entre o fim da resposta da página e o quadro acionável ficou entre −0,2 e 27,7 ms, com marcas arredondadas em décimos. Nas 24 voltas quentes, o foco e a página reapareceram antes da releitura. Nas 24 voltas expiradas, as linhas reapareceram após a nova resposta.

Na base #170, a primeira linha profissional mediu 938,8 ms a 390 e 965,2 ms a 1440. As medianas ON desta rodada ficaram 41,4 e 44,9 ms acima, respectivamente. A rodada anterior ON registrou 955,8 e 977,4 ms. As contagens são iguais às daquela matriz usando a mesma fixture, que inclui um nome de responsável omitido para exercitar o fallback. A maior amostra a frio, 1.348,5 ms em OFF administrativo a 390, já tinha a resposta da lista em 1.345,1 ms. A carga de um minuto no início das quatro séries variou de 7,2 a 8,7. Três observações por célula registram a variação local, com alcance limitado para atribuir diferenças ao build, à rede ou ao aparelho. [ON profissional](720dd072/matriz-on-profissional.jsonl) · [ON administração](720dd072/matriz-on-administrador.jsonl) · [OFF profissional](720dd072/matriz-off-profissional.jsonl) · [OFF administração](720dd072/matriz-off-administrador.jsonl) · [Base #170](README.md#linha-de-base-170) · [Rodada anterior e comandos da matriz](matriz-final.md#como-repetir-a-matriz)

### Catálogo administrativo

| Fixture e build | GET + POST na entrada | Destes, GET de catálogo | GET de catálogo ao abrir Filtros |
| --- | ---: | ---: | ---: |
| ON completo · `0ea7ea63` | 9 + 1 | 1 | 0 |
| ON completo · `720dd072` | 8 + 1 | 0 | 1 |
| ON com nome omitido · `720dd072` | 9 + 1 | 1 | 0 |
| OFF · `720dd072` | 9 + 0 | 1 | 0 |

Na projeção completa, cada nome pertinente já veio preenchido ou com `null` explícito. A tabela pôde abrir sem catálogo. Com um nome omitido, a linha administrativa ainda usa o catálogo para tentar resolver o responsável. O filtro é consumidor quando aberto. [Histórico](fac55b6f/catalogo-historico-0ea7ea63.json) · [ON](720dd072/catalogo-on.json) · [OFF](720dd072/catalogo-off.json)

## Interface, teclado e falhas

- **ON.** Digitar fez zero pedidos em 500 ms. Enviar com clique ou Enter consultou toda a projeção autorizada. Busca, cursor e filtros foram conferidos em 320, 390 e 1440 px, sem GET por caso antes de escolher uma pessoa. Ao voltar da Ficha, a busca foi preservada e o foco retornou à linha. Um novo envio mostrou o vazio confirmado sob os filtros vigentes. A lista e o painel tiveram tentativas locais em 503. Em 404, a lista voltou à Carteira compatível e o painel desapareceu sem impedir a tabela. O 404 de JS ofereceu nova tentativa e recuperou as 20 linhas. O 401 da lista retornou ao acesso. O 403 da lista descartou linhas guardadas e o 403 do painel ocultou a região. Home/hover, seletor, Ficha e família mantiveram zero chamadas dos dois recursos. [Trilha ON com repetição focal](720dd072/smoke-on.json) · [Painel em espera](720dd072/on/distribuicao-espera-1440.jpg) · [Painel em erro](720dd072/on/distribuicao-erro-1440.jpg) · [Módulo 404](720dd072/on/modulo-404-390.jpg) · [Tela familiar](720dd072/on/familia-sem-painel-390.jpg)
- **OFF.** As 11 jornadas passaram. Em 320 px, a estrutura de espera e o retorno por Enter couberam na largura. Na releitura 503, tanto as cinco linhas guardadas quanto a página vazia confirmada ficaram disponíveis com a tentativa local. 401/403 descartaram os dados guardados e alternar filtros manteve as respostas separadas. A volta da página 2 preservou busca, filtro, a posição e o foco em 390 e 1440 px. A coordenada da mesma linha repetiu 407,0 px a 390 e 647,9 px a 1440, com delta zero nas duas larguras. O deslocamento histórico de 22 px permanece no relatório da primeira rodada. [Trilha OFF](720dd072/smoke-off.json) · [Esqueleto em 320](720dd072/off/espera-lista-320.jpg) · [Volta em 320](720dd072/off/foco-apos-ficha-320.jpg) · [Página guardada com 503](720dd072/off/retorno-com-503-390.jpg) · [Vazio guardado com 503](720dd072/off/vazio-confirmado-com-503-390.jpg) · [Retorno paginado](720dd072/retorno-paginado-off.jsonl) · [Histórico do desvio](README.md#repetição-focal-após-a-correção-de-rolagem)
- **Recuperação de foco em ON e OFF.** Em 390 px, Enter abriu Pendências da pessoa. Ao voltar, o foco reapareceu no atalho durante a releitura retida. Depois que só o atalho daquela pessoa desapareceu, a ação de abrir a sua Ficha recebeu foco e a rolagem não mudou. A primeira verificação ON usou uma seleção genérica e passou a observar o atalho de outra pessoa. A repetição identificou a pessoa fixa em ambos os modos. [ON](720dd072/foco-on.json) · [OFF](720dd072/foco-off.json)
- **CSP.** A varredura oficial foi executada uma vez no build OFF congelado. Trusted Types bloqueou a atribuição direta. Passaram 19 seções da Ficha, 13 áreas administrativas e a recusa seguida de recuperação de uma carteira inválida, com zero violações inesperadas. As jornadas focais ON também conferiram a proteção no build servido. [Varredura](720dd072/csp-off.txt)

## D8

Tamanho em KiB de JS comprimido com gzip -9. Inicial inclui scripts e preloads do HTML. Adicional é a união dos chunks baixados da entrada até a Carteira estar acionável, incluindo o painel quando administrativo. O perfil profissional ON carregou os chunks de consulta, tela e contrato da lista. A conta administrativa ON carregou mais 0,72 KiB do contrato de etapas.

| Build | Inicial | Sobre 179,1 | Casos profissional, adicional | Casos administrador, adicional |
| --- | ---: | ---: | ---: | ---: |
| #170 | 218,06 | +38,96 | 9,28 | — |
| `bfae2c5` ON antes da divisão | 221,68 | +42,58 | 9,30 | 9,30 |
| `0ea7ea63` ON | 220,28 | +41,18 | 13,36 | 14,08 |
| `720dd072` ON | 220,61 | +41,51 | 13,36 | 14,08 |
| `720dd072` OFF | 220,59 | +41,49 | 12,87 | 12,87 |

O inicial ON subiu 0,33 KiB desde `0ea7ea63` e ficou 2,55 KiB acima do #170 e 1,07 KiB abaixo de `bfae2c5`. A entrada rica mais os chunks somaram 233,97 KiB no perfil profissional e 234,69 KiB na administração. O incremento sobre 179,1 KiB segue na faixa em que D8 exige divisão por rota. Os builds medidos mantêm a lista e os contratos em chunks sob demanda. [D8 ON profissional](720dd072/d8-on-profissional.json) · [D8 ON administração](720dd072/d8-on-administrador.json) · [D8 OFF profissional](720dd072/d8-off-profissional.json) · [D8 OFF administração](720dd072/d8-off-administrador.json) · [Critério D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

## Pranchas

Cada prancha usa o PNG original verificado por SHA-256. Em 1440 e 390 px, as colunas são o original, `0ea7ea63` e `720dd072`. Em 1586 px, a coluna intermediária usa a captura do executor em `af67f73`, predecessora do ajuste de layout. A original R4 tem 1586 × 992. R9 e R13 são recortes fixos das pranchas de referência, dimensionados a 390 px. [Gerador](comparar.py)

| Referência | ON | OFF |
| --- | --- | --- |
| R4 · administração, 1586 × 992 | [Prancha](720dd072/comparativos-on/R4-casos-1586.jpg) | — |
| R4 · administração, 1440 × 900 | [Prancha](720dd072/comparativos-on/R4-casos-1440.jpg) | [Prancha](720dd072/comparativos-off/R4-casos-1440.jpg) |
| R9 · profissional, 390 × 844 | [Prancha](720dd072/comparativos-on/R9-casos-390.jpg) | [Prancha](720dd072/comparativos-off/R9-casos-390.jpg) |
| R13 · profissional, 390 × 844 | [Prancha](720dd072/comparativos-on/R13-casos-390.jpg) | [Prancha](720dd072/comparativos-off/R13-casos-390.jpg) |

No ON administrativo, a lista e o apoio mediram 897/366 px a 1586 e 795/325 px a 1440. A distribuição coube inteira na primeira dobra, com topo a 288 e 286 px respectivamente. Situação aparece junto de Responsável e Próxima revisão acompanha Próxima ação quando projetadas. Em 390 px, a primeira ação profissional começou em 313,8 px em ambos os modos. As pranchas de celular conservam a busca e expõem os dados que a alçada e as fontes permitem. R9 e R13 incluem exemplos jurídicos e percentuais ilustrativos que o inventário não projeta na Carteira. [Geometria R4](720dd072/geometria-r4.json) · [ON a 320 px](720dd072/on/profissional-320.jpg) · [Inventário](../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md#carteira-de-casos)

## Repetir os ensaios focais

Use os [comandos de build ON/OFF](modo-rico.md#executar-após-integração) no checkout privado do frontend congelado. Os comandos abaixo usam as versões dos roteiros presentes neste commit de evidência. A repetição de latência usa o mesmo [protocolo de 24 contextos](matriz-final.md#como-repetir-a-matriz).

```sh
for recorte in r4 catalogo foco-on; do
  scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
    node --experimental-strip-types scripts/prova-celular/casos-francescato-rico.mjs \
    "$TMPDIR/on" "$TMPDIR/ensaios-$recorte" "--$recorte"
done
for recorte in catalogo-off foco-off; do
  scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
    node --experimental-strip-types scripts/prova-celular/casos-francescato-rico.mjs \
    "$TMPDIR/off" "$TMPDIR/ensaios-$recorte" "--$recorte"
done
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-matriz.mjs \
  "$TMPDIR/off" "$TMPDIR/volta-paginada" --interacoes retorno-paginado
```
