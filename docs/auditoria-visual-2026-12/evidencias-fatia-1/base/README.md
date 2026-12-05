# Linha de base da fatia 1

Tarefa 1.1 · VIS-019, VIS-020 e SC-VIS-028-A/B/C · build de `e58d26087d5fcebc7d285aace5f9047efa8fdec2`.

A jornada medida abre **Seu dia → Pessoas acompanhadas → Visão do caso → Voltar para a lista** pelos controles da aplicação. O recorte geral contém cinco registros fictícios na primeira página, com cursor, e o recorte de pendências abertas contém dois. A busca local reduz a página a uma pessoa antes de abrir a Ficha. A sessão Profissional tem agenda Google elegível na fixture. Para isolar as sondagens de escrita, o cenário Administrador usa sessão técnica.

## Reprodução

Com as dependências fixadas pelo lockfile e o Chromium do Playwright disponível, na raiz do checkout:

```bash
prova=$(mktemp -d)
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
TMPDIR="$prova" scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/resultado"
```

O ensaio usa Vite preview em endereço de loopback e o Chromium headless. Cada partida fria começa em um contexto novo, com sessão fictícia restaurada, cache HTTP desativado pela interceptação e Service Worker bloqueado. As voltas usam a mesma página e sessão. Atrasos artificiais entram apenas na API. O navegador faz as requisições `/api/*` same-origin do build, com respostas injetadas no ponto de transporte. Assets vêm do Vite. O rewrite assinado da CDN, seu trecho de rede e o servidor de produção ficam fora desta medição.

A matriz usa três amostras para cada largura e latência de 0, 300 e 1.200 ms. Cada amostra inclui entrada direta fria em Home, Casos e Ficha, clique ou toque quente de Home para Casos, abertura da Ficha pela linha filtrada e retorno pelo botão da aplicação. No desktop, a segunda amostra usa Enter na linha e no retorno. No celular, a entrada usa viewport de 390 × 844, com emulação de toque. No desktop, 1440 × 900. Há ensaios seletivos de 300 ms de base e 1.000 ms adicionais na fonte escolhida, erro 503 no resumo ou na agenda e retorno a Casos após 61 s na Home. A opção `--rapida` roda só a jornada de captura com 0 ms em ambas as larguras. A opção `--agenda-falha` reproduz só o 503 da agenda.

O mecanismo registra início, cabeçalhos, conclusão, método, status e bytes de resposta observados por recurso. O recorte geral e o de abertas são rotulados sem registrar parâmetros livres. Os UUIDs são substituídos por `:id`. O fim da fase exige 250 ms sem atividade observada, com tratamento de erro HTTP cujo corpo o consumidor abandona. A marca visual é o primeiro `requestAnimationFrame` com elemento visível. Na Ficha, a ação inicial é **Voltar para a lista** e o objetivo disponível tem marca própria. O marcador `naDobra` indica que a caixa inteira aparece na janela. `centroLivre` verifica se o centro da caixa recebe o ponteiro. A soma de deslocamentos sem entrada recente aproxima a instabilidade por etapa. A série contém também a soma com entrada recente e a posição de rolagem.

Para repetir no build integrado, conserve fixture, perfis, latências, máquina, versão do navegador, viewports e política de cache. Se os pontos de observação do DOM ou o contrato de uma fonte mudarem, altere os seletores ou dados da fixture e rode novamente o build da base com os pontos equivalentes. Rotas sem fixture falham explicitamente. O registro [ambiente.json](ambiente.json) identifica a execução e [medicoes.jsonl](medicoes.jsonl) traz cada amostra, com API e assets separados.

O build local e a prova Playwright terminaram com código 0. O registro contém 70 execuções de contexto e oito capturas de primeira dobra ou retorno. `pnpm run verificar:rapido` passou com lint, typecheck e os controles de migrations e ambiente configurados no repositório.

## Tempos e consumo medidos

Faixas em ms desde a navegação ou o acionamento. Cada ação da matriz tem três amostras por combinação. A pintura inicial reúne as partidas frias das três rotas. As duplas da Ficha indicam botão de voltar e objetivo publicado, respectivamente.

| Largura | Atraso | Pintura fria | Fila fria | Lista fria | Ficha fria (voltar / objetivo) | Home → Casos | Ficha pela lista (voltar / objetivo) | Retorno |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 390 | 0 | 84–156 | 328–416 | 315–326 | 370–408 / 383–408 | 42–44 | 44–45 / 78 | 44–46 |
| 390 | 300 | 88–112 | 901–934 | 912–916 | 934–969 / 1270–1302 | 44–62 | 44–46 / 362–379 | 45–46 |
| 390 | 1200 | 84–128 | 2712–2731 | 2712–2739 | 2747–2755 / 3980–4005 | 44–45 | 44–46 / 1277–1279 | 44–45 |
| 1440 | 0 | 108–160 | 351–411 | 344–374 | 398–437 / 431–520 | 42–44 | 42–43 / 76–93 | 25–40 |
| 1440 | 300 | 104–220 | 928–1002 | 985–1041 | 986–1085 / 1353–1485 | 44–76 | 42–56 / 389–408 | 28–38 |
| 1440 | 1200 | 92–164 | 2783–2793 | 2754–2783 | 2759–2796 / 3976–4041 | 44–45 | 42–45 / 1259–1278 | 27–42 |

| Fonte seletivamente lenta | 390 px · resposta primária → ação (ms) | 1440 px · resposta primária → ação (ms) |
|---|---:|---:|
| Resumo geral na Home | 909 → 1919 · auxiliar 1909 | 913 → 1920 · auxiliar 1907 |
| Sondagens em Casos de Administrador | 906 → 1914 · auxiliar 1907 | 909 → 1925 · auxiliar 1911 |
| Agenda na Home | 898 → 905 · auxiliar 2229 | 911 → 917 · auxiliar 2235 |
| Agenda em Casos | 888 → 903 · auxiliar 2216 | 918 → 924 · auxiliar 2269 |
| Anamnese na Ficha | 1278 → 1293 · auxiliar 2280 | 1304 → 1319 · auxiliar 2304 |

| Entrada | Leituras HTTP | API (bytes) | Assets/documento (chamadas e bytes) |
|---|---:|---:|---:|
| Home fria | 9–10 | 3228–4272 | 14 / 369516 |
| Casos frios | 8–9 | 2607–3651 | 14 / 369516 |
| Ficha direta fria | 12–13 | 3845–4889 | 17 / 375577 |
| Casos pela Home, quente | 0 | 0 | 0 / 0 |
| Ficha pela lista, quente | 4 | 1238 | 3 / 6061 |
| Retorno da ficha, quente | 0 | 0 | 0 / 0 |

A espera “Verificando seu acesso…” apareceu entre **81–167 ms no celular** e **92–218 ms no desktop**. A lista profissional apareceu em **5–25 ms no celular** e **até 18 ms no desktop** após a resposta da Carteira. O quadro da fila esperou cerca de **1,01 s** após a resposta de abertas quando apenas a leitura geral atrasou. A lista administrativa esperou cerca de **1,01 s** após sua resposta quando só as sondagens atrasaram. A agenda lenta preservou a publicação da fila e da lista profissional. Na Ficha, um objetivo foi publicado enquanto a Anamnese permanecia pendente.

No ensaio de falha 503 da agenda, Casos exibiu a mensagem no painel e manteve a lista nos dois viewports. O Chromium registrou status e início da resposta, mas o consumidor não leu o corpo. Por isso, a chamada é contada e não há fim de download nem bytes observados para ela. Essas duas amostras foram repetidas isoladamente para conferir a captura do status e da mensagem. Na falha 503 do resumo da Home, a fila permaneceu disponível após o erro e “Tentar novamente” repetiu **os dois GETs**. Esse é um desvio do orçamento de recuperação, que pede só a leitura que falhou.

Nos 18 retornos quentes, busca, número da página, foco e rolagem voltaram ao mesmo ponto. Das 18 aberturas por Home, todas aproveitaram a lista já carregada. Nos dois retornos a Casos após 61 s na Home, a lista também reapareceu sem HTTP. A reentrada anterior na Home fez dois GETs. A Carteira em memória continuou disponível no mesmo acesso durante o ensaio, inclusive depois da espera longa. A prova de validade após mudança de acesso pertence ao cenário de revogação.

Em 390 px, a primeira linha fria apareceu em **y = 428–781 px**, com a caixa inteira na primeira dobra em 2 de 9 amostras. A linha pronta com agenda carregada estava em torno de **y = 1.216 px** na ida quente. O objetivo da Visão apareceu em **y = 1.227–1.239 px** na entrada fria. A janela de 844 px comporta o botão de retorno, mas exige rolagem para o objetivo e para a lista quando a agenda está completa. A maior soma de deslocamentos sem entrada recente por etapa foi **0,3382** em 390 px e **0,5211** em 1440 px. Não houve excesso horizontal do documento nessas etapas.

### Ordem e finalidade das leituras

- **Casca fria.** Um GET de confirmação da sessão antecede o conteúdo protegido. A sondagem de audiência financeira sai após confirmar sessão. Em 1440 px sai também um GET de Avisos, com consumidor visível. A espera da Carteira independe dessas duas leituras.
- **Home.** Um GET de Carteira geral e um GET do recorte de abertas começam antes de qualquer um terminar. A resposta de cada recorte aparece uma vez na trilha. A publicação da fila aguarda a geral mesmo quando abertas já respondeu.
- **Casos.** Um GET da página. A busca por nome é local. A entrada com as duas sondagens administrativas fez sete leituras no celular, incluindo sessão, audiência financeira, barreira de cadastro, catálogo de equipe, página e sondagens. O desktop também consultou Avisos, somando oito. Filtros de servidor e troca de página exigem ensaio próprio.
- **Agenda.** O Profissional elegível fez dois GETs iniciais de pendência e conexão, um GET de compromissos após a conexão e duas consultas em lote por POST, de realização e de vínculos, nessa ordem. Esses POSTs são leituras. Os cinco pedidos saíram também nas entradas frias da Home e no link direto da Ficha, onde o painel da agenda ficou oculto. Em Casos há consumidor visível.
- **Ficha.** A abertura a partir da linha reaproveitou a identificação. A Visão iniciou GETs de pendências, plano, tarefas e Anamnese em paralelo. O link direto do Profissional fez também um GET da Carteira para resolver a identidade. No ensaio, a lista de cinco pessoas não gerou leituras individuais por linha.

## Comparação visual por tela

As capturas da aplicação usam as mesmas duas dimensões entre etapas e mostram o resultado da primeira amostra de 0 ms. No retorno, a captura usa a posição alcançada pelo foco da linha. Os originais preservam suas escalas nativas e os recortes móveis de R9/R13 são partes de mosaicos. O gabarito abre os originais na resolução fornecida. [Gabarito](../../gabarito-visual.html)

Os dois protótipos foram conferidos localmente, em ambas as larguras. Na base, “Seu dia” leva a “Pessoas acompanhadas” pelo atalho “Ver a lista completa”. No protótipo, “Início” leva a “Gestão de Casos” pelo menu “Casos” ou pelo atalho “Gestão de casos”. Para a integração, os campos e números de exemplo do protótipo devem seguir as fontes do inventário, inclusive Motivo de atenção e Casos com pendência aberta. [Home aprovada](../../home.html) · [Casos aprovados](../../casos.html)

| Tela e audiência | Capturas da base | Original e escala | Blocos e fontes a comparar na integração |
|---|---|---|---|
| Home de equipe | [1440](home-1440.jpg) · [390](home-390.jpg) | R8, 1672 × 941, com R2/R3, 1586 × 992, para a referência de acolhimento. Recorte Home de R9, mosaico 1536 × 1024. | A base abre com título de atenção e filas, com duas leituras da Carteira e sem painel de agenda nessa rota. O alvo usa menu oliva com seleção dourada, fundo marfim, assinatura, poltrona, quatro atalhos, fila com motivo e agenda autorizada. Confirmar o vínculo entre cada atalho e sua ação. |
| Casos de equipe | [1440](casos-1440.jpg) · [390](casos-390.jpg) | R4, 1586 × 992. Recorte lista de R9, mosaico 1536 × 1024. | A base mostra “Pessoas acompanhadas”, controles e agenda antes das linhas onde a sessão é elegível. O alvo coloca busca, filtros e lista no eixo principal, com pessoa e motivo do sinal da Carteira. Agenda na coluna de apoio, indicadores pela futura leitura agregada e distribuição reservada à Administração. |
| Visão da Ficha de equipe | [1440](ficha-1440.jpg) · [390](ficha-390.jpg) | R5, 1586 × 992. Recorte de detalhe de R13, mosaico 1536 × 1024. | A abertura usa a identidade que veio da lista e lê objetivos, pendências, tarefas e Anamnese na seção ativa. Na base, o nome reaparece no topo e na Identificação e o objetivo fica mais abaixo. A ficha existente é o destino desta fatia. A composição de R5 pertence à fatia 2. |
| Retorno à lista de equipe | [1440](retorno-1440.jpg) · [390](retorno-390.jpg) | Continuidade de R4, R9 e R13, nas escalas acima. | Busca em memória, página e foco na linha. Comparar o destino do foco e a posição alcançada no retorno, inclusive quando a lista se move pela agenda. |

A matriz de gabarito inclui ainda R7/R6 para Família, R11/R13 para Meu turno e a composição modular R4/R11 para Cadastro de Equipe e Configuração. A execução desta tarefa recorta a jornada da equipe. O material de referência, as fontes autorizadas e as demais jornadas seguem nos [cenários da mudança](../../../../openspec/changes/redesign-experiencia-francescato/specs/interface-e-navegacao/spec.md) e no [inventário](../../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md).

## Alcance da evidência

As respostas controladas permitem observar concorrência, publicação, falha, recuperação e reuso no frontend. Profissional e Administrador são perfis encenados. A fixture só representa a primeira página e o conjunto de duas pendências. Vínculo efetivo, revogação, retorno com filtro paginado, autorização de área, entrada familiar, acesso de Case Manager, API conectada e provas SQL/RLS precisam de validações próprias. A medição usa uma VM compartilhada, sem limitação artificial de CPU e sem aparelho físico ou latência de produção. A matriz ampla de larguras, zoom e aceite visual da implementação pertence à revisão da fatia. As medidas históricas em `bea442a` estão na [auditoria](../../INSPECAO-UX-FRONTEND.md), com uma composição de fixture diferente.
