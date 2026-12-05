# Casos · rodada final ON/OFF

Aplicação `0ea7ea63430a765f141026ed923e3a83350cf665`, com separação da tela e dos contratos ricos. Builds de produção no disco local, alternando apenas `VITE_FFCM_LISTA_CASOS_RICA`. Os ensaios usaram Chromium 159.0.8154.6 e Node 22.23.5. Os resultados de interface em Vite usam respostas fictícias. A prova conectada repete o build ON contra o servidor descartável `c5b32178` e o banco local.

## Repetição conectada

A jornada com o código carregado sob demanda passou de ponta a ponta. O handler retornou 401 para sessão ausente e 403 para a audiência incorreta. Em Chromium, o administrador viu a distribuição de 28 casos, que permaneceu integral ao filtrar a lista para zero. O profissional encontrou um caso autorizado fora da primeira página, via POST explícito, e conservou o resumo de 27. Revogar o vínculo durante a Ficha manteve a sessão 200, bloqueou o vínculo em 403, retirou a Ficha e reconciliou o resumo para 26. Retirar o cookie provocou 401 e retornou ao acesso. Família dedicada e gerenciada fizeram zero tentativas das duas rotas durante login e recarga. [Novo registro conectado](0ea7ea63/conectada-c5b32178.txt) · [Origem, ambiente e limites do laboratório](pilha-conectada.md)

A pilha usa Auth, Netlify, Deno e PostgreSQL locais. O mesmo servidor já passou nas duas suítes SQL registradas na prova anterior. Agenda e Google ficaram simulados. A rodada não abrange OAuth externo, CDN publicada ou produção.

## Latência e chamadas

Mediana em ms (mín–máx), três amostras por linha. “Fim da página” mede do início da navegação ao fim da resposta do pedido que libera as linhas. As contagens separam GET e POST. Cada célula de chamadas vale para as três amostras.

| Modo e perfil | Largura | Primeira linha a frio | Fim da página a frio | Volta quente | Volta após expirar | GET + POST frios | GET + POST por volta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ON · profissional | 390 | 955,8 (949,5–1.034,0) | 941,0 (931,9–1.032,0) | 60,6 (60,4–61,7) | 361,4 (361,4–361,9) | 6 + 1 | 3 + 1 |
| ON · profissional | 1440 | 977,4 (964,9–994,2) | 956,7 (951,1–983,4) | 43,8 (39,0–61,5) | 345,1 (343,2–345,2) | 6 + 1 | 3 + 1 |
| ON · administrador | 390 | 1.062,4 (965,4–1.068,2) | 1.048,9 (945,4–1.058,5) | 60,8 (60,6–60,8) | 362,0 (359,8–362,1) | 9 + 1 | 2 + 1 |
| ON · administrador | 1440 | 1.003,7 (993,5–1.007,4) | 984,2 (979,6–986,2) | 43,4 (40,7–45,5) | 344,6 (337,4–345,6) | 9 + 1 | 2 + 1 |
| OFF · profissional | 390 | 965,8 (961,1–1.037,0) | 948,9 (940,9–1.032,4) | 61,5 (61,3–61,7) | 362,1 (345,1–362,6) | 7 + 0 | 4 + 0 |
| OFF · profissional | 1440 | 980,9 (963,1–991,0) | 963,7 (948,4–978,9) | 45,3 (43,7–51,3) | 344,0 (343,6–345,9) | 7 + 0 | 4 + 0 |
| OFF · administrador | 390 | 966,1 (958,9–1.032,1) | 957,0 (941,7–1.022,8) | 61,4 (61,1–61,8) | 344,9 (344,6–362,7) | 9 + 0 | 2 + 0 |
| OFF · administrador | 1440 | 971,9 (966,9–986,7) | 957,9 (957,1–986,9) | 45,9 (44,7–47,7) | 344,7 (338,3–344,9) | 9 + 0 | 2 + 0 |

Nas 24 entradas, a primeira ação ficou na primeira dobra com o centro livre. O intervalo entre receber a página e publicar a linha foi de **-0,2 a 24,1 ms**. A volta quente restaurou o foco e reapresentou a lista antes de chegar a nova página em todas as amostras. Após expirar a página local, a volta aguardou a resposta nova. Os roteiros mantiveram a lista elegível com um POST quando ON e com um GET quando OFF. As demais chamadas são de sessão, avisos, sondagens, resumo, Agenda quando elegível e distribuição administrativa em ON.

Com 300 ms por fonte, a base profissional #170 mediu 938,8 ms em 390 px e 965,2 ms em 1440 px. O modo compatível intermediário em `f403f0de` mediu 985,9 e 970,6 ms. A carga inicial de um minuto variou nas rodadas. As faixas resumem a amostra local e não representam latência de rede ou CPU de aparelho. [ON profissional](0ea7ea63/matriz-on-profissional.jsonl) · [ON administrador](0ea7ea63/matriz-on-administrador.jsonl) · [OFF profissional](0ea7ea63/matriz-off-profissional.jsonl) · [OFF administrador](0ea7ea63/matriz-off-administrador.jsonl) · [Medições anteriores](README.md)

## Como repetir a matriz

Os comandos de build, demonstração e CSP estão no [roteiro do modo rico](modo-rico.md#executar-após-integração). A primeira linha é o primeiro quadro no qual a ação de abrir a pessoa está habilitada. O fim da página vem do tempo de resposta do Chromium. O atraso artificial de 300 ms foi aplicado a **todas** as APIs da fixture, incluindo a sessão, sem atraso artificial em arquivos estáticos. Cada combinação usa três contextos novos por largura. O retorno quente ocorre na mesma sessão com a página autorizada ainda em memória. Para o retorno frio da Ficha, o roteiro avança só `Date.now()` em 61 s no documento para expirar a página. O relógio de performance e os módulos de JS permanecem carregados. A asserção confirma que a ação reaparece após a nova resposta.

```sh
# Da raiz do checkout de prova, com os dois builds locais produzidos no SHA indicado
for modo in on off; do
  for perfil in profissional administrador; do
    opcoes=(--300)
    if [ "$modo" = on ]; then opcoes+=(--rico); fi
    if [ "$perfil" = administrador ]; then opcoes+=(--administrador); fi
    scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
      node --experimental-strip-types scripts/prova-celular/casos-francescato-matriz.mjs \
      "$TMPDIR/build-$modo" "$TMPDIR/matriz-$modo-$perfil" "${opcoes[@]}"
  done
done
```

## Estados e navegação

- **ON com fixtures.** Os 11 cenários passaram com a CSP ativa. A lista 404 voltou à Carteira compatível. O 404 da distribuição e a negativa 403 do painel ocultaram somente essa região e mantiveram a lista rica. Os 503 da lista e da distribuição ofereceram novas tentativas locais. Lista 403 retirou as linhas guardadas, e lista 401 devolveu a sessão ao acesso. Home/hover, seletores, Ficha e Família mantiveram zero chamadas dos dois recursos. [Pedidos e sonda de Trusted Types](0ea7ea63/smoke-on.json) · [Painel em espera](0ea7ea63/on/distribuicao-espera-1440.jpg) · [Erro local](0ea7ea63/on/distribuicao-erro-1440.jpg) · [Acompanhamento familiar](0ea7ea63/on/familia-sem-painel-390.jpg)
- **Módulo de JS 404.** Ao bloquear o chunk da tela em 390 px, Casos exibiu a mensagem local e a tentativa recarregou o documento. Com o módulo disponível, a pesquisa rica e as 20 linhas reapareceram. [Trilha focal](0ea7ea63/modulo-404.json) · [Captura](0ea7ea63/on/modulo-404-390.jpg)
- **OFF com fixtures.** Os 11 cenários passaram com zero chamadas aos recursos ricos. O roteiro focal de Voltar preservou filtro, busca, página e foco com desvio zero em 390 e 1440 px. A prova ampla do build de produção bloqueou a sonda de Trusted Types, passou pelas 19 seções da Ficha e 13 áreas administrativas sem violação e recusou e recuperou a resposta inválida da carteira. [Smoke OFF](0ea7ea63/smoke-off.json) · [Volta paginada](0ea7ea63/retorno-paginado-off.jsonl) · [Prova de CSP](0ea7ea63/csp-off.txt)

## D8

Valores em KiB de JS gzip -9. A coluna inicial inclui os preloads do HTML. A coluna adicional mede scripts observados na entrada em Casos. A tela de Casos e os contratos da lista passaram a ser carregados nessa rota. O módulo de distribuição aparece no tráfego adicional da conta administrativa.

| Build | JS inicial | Saldo sobre 179,1 | Adicional em Casos profissional | Adicional em Casos administrativo |
| --- | ---: | ---: | ---: | ---: |
| #170 | 218,06 | 38,96 | 9,28 | — |
| ON antes da divisão | 221,68 | 42,58 | 9,30 | 9,30 |
| ON final | 220,28 | 41,18 | 13,36 | 14,08 |
| OFF final | 220,27 | 41,17 | 12,87 | 12,87 |

No ON final, o JS inicial caiu **1,39 KiB** em relação a `bfae2c5` e ficou **2,23 KiB** acima do #170. Ainda passa de +40 KiB sobre a referência histórica, faixa em que o D8 exige divisão por rota. O custo adicional com a Carteira aberta subiu **4,06 KiB** para o profissional por carregar os módulos no destino. A administração carregou mais **0,72 KiB** do contrato de etapas. [D8 ON](0ea7ea63/d8-on.json) · [D8 OFF profissional](0ea7ea63/d8-off.json) · [D8 OFF administração](0ea7ea63/d8-off-administrador.json) · [Antes da divisão](bfae2c50/d8-antes-divisao.json) · [Critério D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

## Comparativos visuais

Os painéis alinham o original, o #170 e o modo final à mesma largura útil. R4 usa a conta administrativa. R9 e R13 usam o recorte da lista nos telefones, com a conta profissional a 390 px.

| Referência | ON | OFF |
| --- | --- | --- |
| R4 · Gestão de Casos | [Administrador, 1440](0ea7ea63/comparativos-on/R4-casos-1440.jpg) | [Administrador, 1440](0ea7ea63/comparativos-off/R4-casos-1440.jpg) |
| R9 · Lista móvel | [Profissional, 390](0ea7ea63/comparativos-on/R9-casos-390.jpg) | [Profissional, 390](0ea7ea63/comparativos-off/R9-casos-390.jpg) |
| R13 · Mobile – Casos | [Profissional, 390](0ea7ea63/comparativos-on/R13-casos-390.jpg) | [Profissional, 390](0ea7ea63/comparativos-off/R13-casos-390.jpg) |

O ON acrescenta código, busca integral explícita, motivo como filtro e as colunas disponíveis por audiência. A tabela rica usa toda a largura em 1440 px e a distribuição fica abaixo da lista. No OFF, os indicadores e o apoio continuam na coluna lateral. [Distribuição pronta](0ea7ea63/on/distribuicao-pronta-1440.jpg) O profissional conserva o motivo e as fontes de etapa, ação, registro e revisão que a projeção apresenta, sem a coluna de responsável na fixture. O OFF conserva a busca restrita à página e o recorte de situação administrativo. O inventário mantém os exemplos jurídicos, percentuais ilustrativos e campos sem fonte fora dessas projeções. [Inventário de Casos](../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md#carteira-de-casos)
