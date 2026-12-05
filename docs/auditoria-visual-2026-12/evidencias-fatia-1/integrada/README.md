# Prova no build integrado de Home, Casos e Ficha

Fatia 1 · SC-VIS-021-A/B, SC-VIS-026-A/B/C, SC-VIS-028-A/B/C e SC-VIS-035-A/B/C/D. Build local de `ac98941094b2641cb7fda3a286c61ab613686cb9`. A matriz usa a sessão presumida e o transporte fictício da [linha de base com #146](../base-407d641/README.md), incorporada de `ffca81b` antes da adaptação dos marcadores.

## Reprodução

Na raiz da worktree, com Node 22, dependências do lockfile e Chromium do Playwright:

```sh
mkdir -p tmp
prova=$(mktemp -d "$PWD/tmp/francescato.XXXXXX")
export TMPDIR="$prova"
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/matriz"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/interacoes" --interacoes
```

O build preservou a CSP e foi servido pelo Vite preview em loopback. O navegador interceptou toda a API same-origin, bloqueou Service Worker e rede externa e confirmou fluxo, cookie e cabeçalhos sintéticos onde a linha de base também os verificou. A matriz tem 74 contextos, 148 fases e 255 requisições com transporte conferido. Chromium 159.0.8154.6 e Node 22.23.5 são os mesmos da linha de base. A carga inicial de um minuto na VM foi 16,6 na integração e 14,4 na base. O `sha` em [ambiente.json](ambiente.json) é o HEAD da worktree após incorporar a base do harness. O código de `web/` é o de `ac98941`. O modo `--rapida` com o harness adaptado passou também nas duas larguras sobre um segundo build de `278ea19`, confirmando os seletores compatíveis. O modo `--interacoes` acrescenta expectativas para o build integrado. [Medições completas](medicoes.jsonl)

## Matriz comparável

Faixas em ms desde a navegação ou o acionamento. Cada combinação tem três amostras. As duplas da Ficha registram Voltar e primeiro objetivo.

| Largura | Atraso | Pintura fria | Fila fria | Lista fria | Ficha direta | Home → Casos | Ficha pela lista | Volta |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 | 0 | 100–144 | 380–441 | 329–453 | 378–420 / 445–453 | 57–60 | 57–62 / 95–141 | 40–44 |
| 390 | 300 | 88–124 | 649–663 | 635–728 | 652–702 / 985–1.019 | 58–77 | 61–74 / 395–411 | 45–45 |
| 390 | 1.200 | 76–140 | 1.517–1.603 | 1.531–1.603 | 1.530–1.592 / 2.746–2.809 | 60–61 | 55–76 / 1.289–1.310 | 41–45 |
| 1440 | 0 | 76–124 | 343–416 | 307–359 | 352–367 / 369–400 | 44–89 | 40–46 / 74–80 | 41–46 |
| 1440 | 300 | 80–112 | 635–646 | 626–653 | 637–656 / 955–987 | 44–45 | 41–46 / 375–379 | 27–46 |
| 1440 | 1.200 | 84–192 | 1.578–1.710 | 1.559–1.656 | 1.550–1.608 / 2.767–2.842 | 45–58 | 41–46 / 1.274–1.312 | 42–46 |

| Fonte lenta | 390 px · resposta primária → ação · auxiliar | 1440 px · resposta primária → ação · auxiliar |
| --- | ---: | ---: |
| Resumo geral na Home | 564 → 629 · 1.563 | 556 → 648 · 1.555 |
| Agenda na Home | 560 → 652 · 2.219 | 571 → 636 · 2.223 |
| Agenda em Casos | 553 → 639 · 2.210 | 552 → 631 · 2.207 |
| Sondagens administrativas em Casos | 580 → 694 · 1.949 | 556 → 622 · 1.915 |
| Confirmação de sessão na Home | 567 → 1.643 · 1.567 | 567 → 1.645 · 1.571 |
| Anamnese na Ficha (ação primária é o objetivo) | 1.040 → 1.042 · 2.040 | 941 → 948 · 1.941 |

- Em comparação com #146, ao atrasar só o resumo da Home, o quadro acionável da fila passa de **1.590 para 629 ms em 390 px** e de **1.612 para 648 ms em 1440 px**. A fila aparece com o centro livre enquanto o resumo permanece em voo. Com confirmação de sessão lenta, os recortes chegam antes, mas a fila só aparece depois da confirmação.
- A primeira linha fria de Casos ficou em **y=292–320 px** no celular, com centro livre em **9/9**. O caso de sondagens lentas ficou em y=304 px. Na matriz normal, da resposta HTTP da Carteira à linha visível passaram **65–107 ms** em 390 px e **55–105 ms** em 1440 px. Algumas amostras ultrapassaram a meta de 100 ms. O marco usa cabeçalhos da resposta como início, incluindo leitura e validação do corpo quando pertinentes.
- O 503 da Agenda em Casos mostra erro localizado e preserva a lista. O 503 do resumo da Home deixa a fila disponível. Tentar novamente fez **um GET geral** por largura e conservou a fila, frente a dois GETs na base.
- Nas 18 voltas quentes da matriz, a busca, a página, o foco e a posição foram restaurados. Sem busca, os testes de primeira dobra cobrem a lista com cinco pessoas. A matriz simples com busca tem rolagem inicial zero. A prova paginada usa rolagem não nula e tem série própria.
- Em 390 e 1440 px, não houve excesso horizontal no documento da matriz. A maior soma de deslocamentos sem entrada recente na série normal foi **0,534** em 390 px e **0,518** em 1440 px. A maior soma da base foi **0,859** e **0,511**, respectivamente. A espera específica foi observada em aproximadamente **80–167 ms** e **74–193 ms**, respectivamente.

### Consumo

| Entrada | API na base | API integrada | Bytes da API integrada | Assets da aplicação integrada, pedidos e bytes |
| --- | ---: | ---: | ---: | --- |
| Home fria | 9–10 | 7 | 3.835 | 12 · 593.771 |
| Casos frios | 8–9 | 6 | 3.214 | 390: 11 · 411.291. 1440: 12 · 437.715. |
| Ficha direta fria | 13–14 | 9 | 4.185 | 15 · 418.127 |
| Casos pela Home, quente | 0 | 1 | 1.241 | 390: 0. 1440: 1 · 26.424. |
| Ficha pela linha, quente | 4 | 4 | 1.238 | 4 · 6.836 |
| Retorno quente | 0 | 3 | 1.677 | 0 |

A Home inicia dois GETs de Carteira em paralelo. Agenda elegível faz um GET de conexão e um de compromissos na Home, reaproveitados ao passar diretamente para Casos. Na entrada direta na Ficha, Agenda tem zero chamadas. Nenhuma linha da tabela disparou leitura individual. Ao entrar em Casos após a consulta da Home já concluída, a lista aparece do cache e a entrada revalida por um GET. Na volta da Ficha, revalidam a página, a conexão de Agenda e os compromissos. Avisos passaram a ser consumidos também no celular. A poltrona aumenta a transferência fria da Home. O skyline acrescenta cerca de 26 kB em Casos no desktop.

Aos 61 s na Home, Casos voltou a depender da resposta da Carteira, com a primeira linha em **329 ms** em ambos os viewports. No celular houve dois pedidos de API nesse ensaio, e no desktop um. As trilhas individuais separam recursos, cancelamentos e respostas. O resultado é de laboratório com latência artificial e não determina os custos em produção.

## Comparação visual

| Tela | Captura desktop / celular | Conferência com a prévia aprovada |
| --- | --- | --- |
| Home | [1440](home-1440.jpg) · [390](home-390.jpg) | R8 e recorte R9. Poltrona e gradiente oliva aparecem, a seleção do menu tem dourado e a marca oficial aparece na lateral ampla. Agenda fica à esquerda e fila à direita no desktop. No celular a fila vem antes da agenda. O perfil medido oferece dois atalhos, pela elegibilidade da fixture. O topo móvel usa identificação textual compacta e duplica o título do hero. [Prévia Home](../../home.html) |
| Casos | [1440](casos-1440.jpg) · [390](casos-390.jpg) | R4, R9 e R13. Busca e filtros ocupam o eixo da tabela. O skyline aparece no cabeçalho amplo, a agenda ocupa o apoio e passa para baixo no telefone. Cada linha usa iniciais e motivos da Carteira. A busca da casca desktop duplica a busca da página. No topo móvel, o texto “Pessoas acompanhadas” quebra antes da letra final. [Prévia Casos](../../casos.html) |
| Ficha | [1440](ficha-1440.jpg) · [390](ficha-390.jpg) | R5 e R13 são a referência da fatia seguinte. Nesta fatia abre a Ficha existente, com Voltar disponível na primeira dobra. O objetivo da Visão começa em y=1.236–1.241 px no celular e y=1.036–1.044 px no desktop. A identidade repetida e as réguas das abas continuam visíveis. |
| Volta | [1440](retorno-1440.jpg) · [390](retorno-390.jpg) | A busca da página e o item retornam no mesmo recorte. A captura simples foca a linha com rolagem zero. As capturas paginadas exercitam o retorno com a lista efetivamente rolada. |

A fita superior móvel, com marca textual, Avisos e título de três linhas em Casos/Ficha, difere do recorte R9/R13 e produz uma quebra tipográfica visível. Os indicadores integrais e a distribuição de R4 continuam na tarefa 1.6. As referências foram conferidas na proporção dos originais e as capturas da matriz na escala de 1440 e 390 px.

## Interações e negativas no navegador

| Ensaio | 390 × 844 | 1440 × 900 |
| --- | --- | --- |
| Abrir ficha com agenda pendente | A linha recebeu toque com o GET de compromissos pendente. A ficha abriu e o transporte da agenda foi cancelado. | Mesmo resultado por mouse. |
| Home → Casos com GET geral em voo | Toque, com eventos de ponteiro do tipo `touch`, nenhum hover de mouse e o mesmo GET da Home concluído por Casos. | Um único GET geral, compartilhado após clique. |
| Intenção abandonada | A leitura iniciada por foco foi cancelada ao sair. No toque seguinte, saiu uma leitura adicional que também foi cancelada, seguida do GET que publicou a lista. **Falhou a expectativa de um único GET no segundo gesto.** | Cancelou a leitura abandonada. O clique seguinte fez um único GET que publicou a lista. |
| Sessão revogada em voo | O retorno à aba simulado pelo evento `visibilitychange` recebeu 401. O GET geral antigo foi cancelado e o acesso ficou visível, com Home e linhas retiradas. [Captura](revogacao-390.jpg) | Mesmo resultado. [Captura](revogacao-1440.jpg) |
| Acesso direto a outro caso | A fixture recusou a leitura específica com 403. Ficha permaneceu oculta e Casos foi apresentado com a mensagem de recusa. [Captura](acesso-negado-390.jpg) | Mesmo resultado. [Captura](acesso-negado-1440.jpg) |
| Retorno paginado | Com filtro de abertas, cursor da página 2 e busca por “Ângela”, o retorno conservou 21 resultados da busca, foco na linha e **3.174 px** de rolagem com diferença de **0 px**. [Captura](retorno-paginado-390.jpg) | Mesmos filtro, página, busca e foco. Rolagem de **1.028 px**, diferença de **0 px**. [Captura](retorno-paginado-1440.jpg) |

Na prova paginada houve um GET por recorte, um GET ao avançar por cursor e um GET do mesmo cursor na volta, além das leituras de agenda da volta. A busca local mudou 22 para 21 pessoas na página 2 sem GET. Nenhuma identificação adicional por ID saiu ao abrir a ficha pela linha.

### Regressão confirmada na sequência móvel

O ensaio `--interacoes preleitura-abandonada` diferencia abandono real do término normal de um toque. Primeiro a resposta geral da Home retorna 503 para deixar o recorte fora do cache. O foco no atalho dispara um GET e a mudança de foco o cancela. Ao voltar ao atalho com um toque real, a trilha de 390 px contém outro pedido cancelado e um pedido concluído. Foram quatro GETs gerais no total, nos estados **503, cancelado, cancelado, 200**, frente a três em 1440 px. O `pointerout` do tipo `touch` precede `focusin` e `click`. A guarda de saída em `aoIntencaoCarteira` trata esse `pointerout` como abandono. A evidência preserva a asserção e o modo `--interacoes` devolve código 1 no build observado. [Trilha de interação](interacoes.jsonl)

### Zoom e alcance

O equivalente geométrico de 200% de zoom desktop foi exercitado a **720 × 450 CSS px**, a partir dos 1440 × 900 de referência. A largura útil e a largura do documento foram ambas 720 px. Busca, filtros e ação principal da primeira linha aparecem no quadro reduzido, com a continuação do motivo abaixo da barra. É uma prova de reflow por viewport. [Captura](casos-zoom-equivalente-720.jpg)

A matriz principal terminou com código 0. `verificar:rapido` passou com lint, typecheck e controles estáticos de migrations e ambiente. A matriz e os roteiros adicionais usaram fixtures locais com dados fictícios. A resposta 200 antiga na revogação foi mantida na fixture até o 401, mas o navegador cancelou o transporte antes de entregá-la. A prova cobre o descarte pela interface e pelo transporte. Sessão real, vínculo e RLS no banco, confirmação do OAuth, aparelho físico, zoom nativo e aceite visual continuam fora desta medição. A data do compromisso da matriz é fixa, como na linha de base.
