# Linha de base da fatia 1 com a main em 407d641

Tarefa 1.1 · VIS-019, VIS-020 e SC-VIS-028-A/B/C. Build de `278ea19af2f31e21322a2d861588ab3f3edad583`. O frontend desse merge é idêntico ao de `407d64181753a08b9a4be00efe07520beda66fca`, que inclui #136 e #146. A primeira medição foi feita no build de `e58d260`, sem esses PRs. [Linha de base inicial](../base/README.md)

## Reprodução

Com Node 22, as dependências do lockfile e o Chromium do Playwright disponíveis, na raiz do checkout:

```bash
prova=$(mktemp -d)
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
TMPDIR="$prova" scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/resultado"
```

A matriz principal repete a jornada **Seu dia → Pessoas acompanhadas → Visão do caso → Voltar para a lista** e as três entradas diretas. São três amostras por largura e atraso de 0, 300 ou 1.200 ms por chamada, em Chromium headless de 390 × 844 e 1440 × 900. A série mantém cache HTTP desativado, Service Worker bloqueado, dados fictícios, Vite preview em loopback e bloqueio de tráfego externo. Os ensaios seletivos mantêm 300 ms de base e acrescentam 1.000 ms só à fonte escolhida. O registro por fase inclui primeiro quadro visível, início, resposta e fim de pedidos, contagens, bytes, deslocamento de layout e contexto de retorno. [Ambiente](ambiente.json) · [Medições](medicoes.jsonl)

O build, a execução preliminar e a matriz terminaram com código 0. O registro da matriz contém **74 contextos, 148 fases e 210 requisições com o transporte da fixture conferido**. Foram verificadas as oito capturas, a ordem dos pedidos, a ausência de chamadas fora da fixture ou do localhost e os valores de retorno. `pnpm run verificar:rapido` passou com lint, typecheck e controles de migrations e ambiente.

## Transporte de #136

A fixture anterior preenchia `sessao-tecnica`, mas deixava `sessao-google` em branco para o Profissional. Essa falta representa a primeira abertura Google, na qual #136 aguarda a confirmação para começar as leituras. A nova prova preenche o ID presumido da sessão também para Google. Usa um cookie HttpOnly fictício no localhost com nome vinculado ao fluxo, valida `x-fluxo` e o cookie nas rotas cobertas por #136 e confere `x-sessao` na Carteira e na sondagem de edição. A confirmação de sessão feita pelo navegador envia fluxo e cookie. A trilha registra apenas se esses elementos corresponderam à fixture.

Em um ensaio adicional, os dois recortes da Home respondem enquanto a confirmação está pendente. O harness exige dois GETs de Carteira no total e comprova que o quadro da fila espera a resposta da sessão. A cobertura é do transporte e da publicação no cliente. Cookies reais, emissão e validação pelo SDK, autenticação do servidor, RLS, CDN e assinatura do rewrite exigem sua própria prova. No SHA medido a tabela de encaminhamento ainda aponta `GET /api/sessao` para a Netlify. [Confirmação e adoção da leitura no cliente](../../../../web/api.ts) · [Leituras de entrada](../../../../web/main.ts) · [Tabela de encaminhamento](../../../../netlify/functions/_shared/encaminhamento-api.ts)

## Retorno e filtro

A matriz principal preserva a busca por nome da primeira medição. A busca reduz a página a uma linha, e a volta registra o valor da busca, número da página, foco e rolagem. A segunda amostra de desktop usa Enter na linha e no botão de retorno. As amostras móveis usam toque nos comandos da jornada.

O ensaio adicional aplica **Com pendência em aberto** na Carteira antes de buscar localmente. Exige um único GET de `filtro_pendencia=abertas`, observa duas linhas após o recorte e registra o valor do filtro no retorno. Os resultados desse ensaio ficam fora das faixas da matriz principal. A fixture cobre a primeira página, e a troca por cursor pertence a outro ensaio.

## Resultados

Tempos em ms desde a navegação ou o acionamento. A pintura fria reúne as entradas diretas nas três rotas. Na Ficha, os tempos indicam a ação de voltar e o primeiro objetivo, nessa ordem.

| Viewport | Atraso | Pintura fria | Fila fria | Lista fria | Ficha direta (voltar / objetivo) | Home → Casos | Ficha pela lista (voltar / objetivo) | Retorno |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 | 0 | 96–164 | 317–410 | 317–404 | 391–424 / 391–424 | 42–60 | 41–56 / 74–106 | 44–45 |
| 390 | 300 | 76–132 | 618–674 | 641–651 | 631–732 / 958–1066 | 43–60 | 45–61 / 362–395 | 45–46 |
| 390 | 1200 | 84–120 | 1531–1548 | 1556–1565 | 1568–1580 / 2801–2813 | 43–60 | 43–45 / 1262–1311 | 39–45 |
| 1440 | 0 | 100–132 | 324–367 | 316–358 | 392–448 / 430–498 | 40–44 | 43–44 / 60–94 | 25–28 |
| 1440 | 300 | 92–176 | 649–682 | 644–675 | 654–825 / 971–1158 | 43–56 | 29–44 / 373–379 | 26–28 |
| 1440 | 1200 | 92–140 | 1550–1649 | 1536–1612 | 1526–1568 / 2760–2785 | 44–45 | 29–45 / 1262 | 28–33 |

| Fonte seletivamente lenta | 390 px · resposta primária → ação (ms) | 1440 px · resposta primária → ação (ms) |
| --- | ---: | ---: |
| Resumo geral na Home | 586 → 1590 · auxiliar 1582 | 601 → 1612 · auxiliar 1597 |
| Sondagens em Casos, Administrador | 608 → 658 · auxiliar 1949 | 569 → 627 · auxiliar 1916 |
| Agenda na Home | 595 → 671 · auxiliar 2280 | 622 → 710 · auxiliar 2333 |
| Agenda em Casos | 558 → 628 · auxiliar 2234 | 574 → 691 · auxiliar 2297 |
| Anamnese na Ficha | 982 → 986 · auxiliar 1983 | 954 → 969 · auxiliar 1955 |
| Confirmação de sessão na Home | 580 → 1662 · auxiliar 1584 | 568 → 1642 · auxiliar 1570 |

| Entrada | HTTP de API | API (bytes) | Assets/documento (chamadas e bytes) |
| --- | ---: | ---: | ---: |
| Home fria | 9–10 | 3228–4272 | 14 / 370643 |
| Casos frios | 8–9 | 2607–3651 | 14 / 370643 |
| Ficha direta fria | 13–14 | 4014–5058 | 17 / 376703 |
| Casos pela Home | 0 | 0 | 0 / 0 |
| Ficha pela lista | 4 | 1238 | 3 / 6060 |
| Retorno à lista | 0 | 0 | 0 / 0 |

- **Partidas frias.** Nos 54 contextos da matriz principal, os GETs da Carteira começaram antes da resposta da sessão. Com 300 ms por API, a primeira linha de Casos passou de **912–916 para 641–651 ms** em 390 px e de **985–1.041 para 644–675 ms** em 1440 px. Com 1.200 ms por chamada, passou a **1.556–1.565 ms** no celular e **1.536–1.612 ms** no desktop. A medição registra o efeito na jornada. A carga inicial da VM foi de 14,4 nesta rodada e 10,1 na anterior, o que limita comparações de diferenças pequenas.
- **Sondagens e agenda.** Em Casos de Administrador, a lista apareceu **50 ms e 58 ms** após sua leitura, durante as sondagens lentas. No build anterior, aguardava cerca de 1,01 s. A agenda lenta preservou a publicação da fila e da lista do Profissional, e o 503 da agenda manteve a lista com erro restrito ao painel. A agenda ainda gerou cinco pedidos por abertura profissional fria nos cenários de sucesso, inclusive na Home e na Ficha direta, com o painel oculto nessas duas rotas.
- **Dependência residual na Home.** A fila ainda esperou cerca de **1,0 s** após receber abertas quando só a consulta geral atrasou. Quando o resumo falhou, a fila apareceu e o botão de tentar novamente fez **dois GETs**, um por recorte.
- **Ficha.** O acesso pelo link direto iniciou a primeira página e a sondagem de disponibilidade de edição durante a confirmação. A sondagem adicionou **um GET** ao total da Ficha direta do Profissional. Abrir pela linha manteve os **quatro GETs** da Visão, sem releitura de identificação. O cenário com Anamnese lenta preservou a publicação do objetivo. A rodada cobre a Visão da jornada e deixa Diário, Pendências e Configuração, também alterados por #146, para suas próprias provas.
- **Primeira dobra.** Em 390 px, a linha fria apareceu entre **430–785 px** de altura no documento, com a caixa inteira na dobra em **3 de 9** amostras. As capturas estabilizadas mostram a agenda antes da lista e o objetivo da Ficha abaixo da primeira dobra. Na Carteira profissional, o intervalo entre resposta da lista e primeiro quadro da linha foi **41–97 ms** no celular e **58–119 ms** no desktop. O limite de 100 ms foi ultrapassado no desktop. As somas máximas de deslocamentos sem entrada recente nas fases frias foram **0,8594** e **0,5114**, respectivamente, com zero excesso horizontal.
- **Retorno.** Na matriz principal, os **18 retornos** mantiveram busca, número da página, foco e rolagem, com **zero requisições**. Nos dois ensaios com filtro de servidor, **Com pendência em aberto**, filtro, busca e foco foram preservados com zero requisições no retorno. A rolagem diferiu **8 px no toque** e **0 px no teclado**. Após permanecer 61 s na Home, voltar a Casos também fez zero requisições nos dois viewports.

## Capturas comparáveis

As capturas repetem os viewports, as etapas e a amostra de 0 ms da primeira medição. A posição no retorno é a alcançada pelo foco da linha. A correspondência com os originais R8/R4/R5/R9/R13 segue a matriz da primeira medição. [Referências e blocos por tela](../base/README.md#comparação-visual-por-tela)

| Tela | Desktop | Celular |
|---|---|---|
| Home | [1440](home-1440.jpg) | [390](home-390.jpg) |
| Casos | [1440](casos-1440.jpg) | [390](casos-390.jpg) |
| Ficha | [1440](ficha-1440.jpg) | [390](ficha-390.jpg) |
| Retorno | [1440](retorno-1440.jpg) | [390](retorno-390.jpg) |

## Preparação da comparação em d23dd59

Preservar os dois scripts `francescato*.mjs` deste commit, `ambiente.json`, os atrasos e a massa. Os ajustes abaixo vêm da leitura do código de `d23dd5925c68d93cded34e1f85fa7cd9a433f111`. A execução do build integrado pertence à próxima rodada.

| Marco | Ajuste para o build integrado |
|---|---|
| Fila e atalho da Home | Selecionar `section[aria-labelledby="home-fila"] a[data-paciente-id]` para a fila. O link geral agora aparece em mais de um bloco. Para a ida principal, usar o link “Abrir casos” dentro de `nav[aria-label="Atalhos do seu dia"]`. `#home-saudacao` permanece. |
| Lista e estrutura | Marcar `.francescato-casos [data-titulo-carteira]` como estrutura e `.francescato-casos button[data-paciente-id]` como ação. A Carteira editorial oculta o `#workspace` anterior, incluindo `#patients-body` e `#list-status`. |
| Busca, filtro e página | Usar `#busca-carteira` e `.francescato-casos .francescato-filtros summary`. O select mantém `#filtro-carteira-pendencia` na área editorial. Ler apenas a paginação visível em `nav[aria-label="Páginas dos casos"]` e tratar o recorte de página única cujo controle é omitido. |
| Ficha e volta longa | `#ficha-voltar` e o objetivo de `[data-bloco="objetivos"]` permanecem. Em 390 px, tocar `#nav-home` diretamente na barra inferior. O botão `#toggle-sidebar` abre “Mais”. |
| Agenda e recuperação | Verificar evento ou erro no painel `.francescato-agenda` de `.francescato-casos`. A mensagem de falha passou a “A agenda está indisponível.”. Na Home, restringir “Tentar novamente” ao bloco `.francescato-destaques` para medir a falha da leitura geral. Retornar o compromisso da fixture dentro do intervalo pedido pela agenda editorial, que usa o dia civil de São Paulo. |
