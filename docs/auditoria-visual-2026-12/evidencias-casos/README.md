# Casos · prova e comparação

[Fechamento em 720dd072 · matrizes, catálogo, CSP, D8 e comparativos](fechamento-casos.md) · [Servidor revisado](revisao-servidor.md) · [Roteiro do modo rico](modo-rico.md) · [Matriz histórica em 0ea7ea63](matriz-final.md)

## Comparação no integrado A/B

O build `f403f0de260a76abe83b91dbf282bfd29f44c303` repete o protocolo do #170 com a Carteira compatível. O modo de projeção rica é uma entrega posterior. A primeira linha ficou na dobra e com o centro livre em 18 de 18 entradas. A série voltou a registrar **7 GETs frios** e **4 GETs na volta**. [Ambiente](f403f0de/ambiente.json) · [18 amostras e requisições](f403f0de/medicoes.jsonl)

Mediana em ms (mín–máx), três amostras por célula.

| Largura | Atraso por API | Casos frio | Volta da Ficha |
| ---: | ---: | ---: | ---: |
| 390 | 0 | 452,0 (391,4–493,0) | 61,1 (61,0–61,8) |
| 390 | 300 | 985,9 (952,6–986,3) | 61,2 (60,8–77,9) |
| 390 | 1.200 | 2.762,7 (2.748,0–2.774,5) | 61,7 (61,0–62,1) |
| 1440 | 0 | 413,1 (397,5–427,3) | 61,6 (48,0–62,1) |
| 1440 | 300 | 970,6 (948,2–986,5) | 46,0 (44,9–60,3) |
| 1440 | 1.200 | 2.796,7 (2.759,3–2.801,5) | 46,3 (44,2–60,6) |

A 300 ms por chamada, a mediana fria variou **+47,1 ms** em 390 px e **+5,4 ms** em 1440 px. As medianas continuaram acima da referência histórica de 720–725 ms. Entre o fim da resposta da lista e a publicação da primeira linha, o intervalo foi **2,8–21,0 ms** no integrado e **1,6–22,0 ms** no #170. A carga inicial de um minuto no host variou de 2,4 para 5,5 entre as rodadas. Os resultados mostram latência observada no laboratório, sem isolar CPU, rede de aparelho ou impacto em produção.

### Interações e autorização

| Cenário | Resultado no integrado |
| --- | --- |
| Resumo indisponível | Em 390 e 1440 px, a lista ficou visível com o 503. **Tentar novamente** pediu somente o resumo e restaurou o total integral da carteira. |
| Fontes auxiliares retidas | O profissional abriu uma Ficha enquanto agenda e resumo aguardavam. A conta administrativa exibiu a primeira linha antes do catálogo. Um GET do catálogo resolveu os nomes em todas as linhas aplicáveis. |
| Busca, filtro e cursor | Busca por nome na página, inclusive preferência, gerou zero pedidos. Revisão fez um GET com o parâmetro correto. Os atalhos refletiram o filtro detalhado. O filtro Pendências e o cursor fizeram um GET de lista cada, sem novo resumo. A abertura da segunda página levou cerca de 344/329 ms em 390/1440 no primeiro ensaio. |
| Ficha e volta paginada | Página 2, busca, filtro e foco reapareceram em ambas as larguras. Em 390 px, o desvio se repetiu e a medição da própria linha mostrou mudança de 407,0 para 429,0 px na janela. O `scrollY` variou de 2.535 para 2.513 px. O teste de tolerância de 1 px falhou. Em 1440 px, o desvio foi zero. |
| Releitura com 503 | Cinco linhas e foco na origem durante a volta da Ficha, cinco linhas também após o erro, recuperação com uma tentativa. No recorte administrativo confirmado vazio, voltar de **Como funciona** restaurou o vazio durante a leitura e após o 503. A nova tentativa confirmou o mesmo recorte vazio. |
| Limpeza após 401 e 403 | Ambos retiraram a página guardada. O 401 voltou ao acesso e ocultou a Carteira. O 403 limpou a busca e exibiu recusa, sem vazio fictício. Em nova tentativa após o 403, a lista ficou vazia de conteúdo durante a espera e voltou somente com resposta 200. |
| Troca de recorte em voo | Ao mudar da página 2 para pendências abertas e logo para sem pendências abertas, foram observados dois cancelamentos e dois filtros iniciados sem cursor. Antes da resposta vigente, zero linhas e sem estado vazio. Só o recorte vigente publicou, com três linhas. |
| Negativa por caso | Antes de escolher uma pessoa, busca, filtros e lista fizeram zero GETs por caso. A simulação de revogação deu 403 e retirou a Ficha. Na visita familiar a caso alheio, a projeção familiar deu 403 e nenhuma rota de equipe foi consultada. |

O marcador genérico da matriz reconhece a primeira ação visível. No cenário com troca de filtro já aquecido pela Home, ele pode registrar a linha anterior. A evidência do filtro usa o pedido, o cursor e a coleção final verificada no roteiro. A geometria do retorno mede a própria linha alvo depois que a rede assentou. [Smoke dos 11 cenários](f403f0de/smoke.json) · [Resumo e repetição](f403f0de/resumo-falha.jsonl) · [Página 2 e falha a 390 px](f403f0de/retorno-paginado.jsonl) · [Revogação simulada](f403f0de/vinculo-revogado.jsonl)

A repetição conectada, independente do transporte simulado, passou com login interno real da pilha local. O resumo permaneceu 27 ao filtrar a lista para zero e passou a 26 após revogar o vínculo, preservando cookie e sessão. A Ficha saiu e o GET direto de vínculo devolveu 403 sem dados. Família dedicada e gerenciada usaram suas projeções. A conta familiar recebeu 403 ao chamar diretamente lista, resumo e vínculo da equipe. As três suítes SQL da base cobrem a mesma árvore de servidor e banco desse integrado. [HTTP real](f403f0de/http-real.txt) · [Chromium conectado](f403f0de/chromium-conectado.txt) · [SQL no #170](687fe7ae/sql.txt)

### Repetição focal após a correção de rolagem

O build integrado `4674bfbdf4a39d12badc106408162c8b2674e105` repetiu o mesmo roteiro em Chromium 159.0.8154.6 com 300 ms por resposta. Busca, filtro, página 2 e foco voltaram corretamente nas duas larguras. A prova preservou a tolerância de 1 px e passou com código 0.

| Largura | Topo da pessoa na janela em `f403f0de` | Topo em `4674bfbd` | Volta até a primeira ação no build corrigido |
| ---: | ---: | ---: | ---: |
| 390 × 844 | 407,0 → 429,0 px | 407,0 → 407,0 px | 77,9 ms e 4 GETs |
| 1440 × 900 | 647,9 → 647,9 px | 647,9 → 647,9 px | 74,8 ms e 4 GETs |

O histórico da falha e as medidas da matriz A/B acima permanecem atribuídos a `f403f0de`. A repetição corrigida se limita a duas jornadas paginadas com fixture. [Dados e pedidos](4674bfbd/retorno-paginado.jsonl) · [Captura a 390](4674bfbd/retorno-paginado-390.jpg) · [Captura a 1440](4674bfbd/retorno-paginado-1440.jpg) · [Ambiente](4674bfbd/ambiente.json)

## Linha de base #170

O build de produção local parte de `687fe7aee0683322d90387bff432466bba2e65ca`. Chromium 159.0.8154.6 e Node 22.23.5, navegador limpo por amostra, Service Worker desligado e fixture HTTP de mesma origem. A rota `#carteira` partiu de sessão profissional restaurada. O atraso é aplicado por chamada à API. Os tempos vão da navegação ou clique ao primeiro quadro com controle de abrir uma pessoa habilitado, inclusive quando abaixo da dobra. A trilha também registra geometria, resposta da lista, FCP, deslocamento e bytes. [Ambiente](687fe7ae/ambiente.json) · [18 amostras e requisições](687fe7ae/medicoes.jsonl) · [Contrato de consumo](../../../openspec/changes/redesign-experiencia-francescato/consumo-e-desempenho.md)

Mediana em ms (mín–máx), três amostras por célula.

| Largura | Atraso por API | Casos frio | Volta da Ficha |
| ---: | ---: | ---: | ---: |
| 390 | 0 | 367,0 (362,3–453,7) | 62,3 (62,2–62,5) |
| 390 | 300 | 938,8 (931,3–944,1) | 45,7 (45,5–46,1) |
| 390 | 1.200 | 2.778,7 (2.734,5–3.031,6) | 61,9 (61,6–62,0) |
| 1440 | 0 | 389,6 (371,2–393,3) | 45,5 (43,6–62,0) |
| 1440 | 300 | 965,2 (959,9–994,1) | 45,1 (37,5–45,3) |
| 1440 | 1.200 | 2.761,9 (2.756,6–2.762,2) | 44,6 (36,3–45,5) |

- A entrada iniciou sete GETs em todas as amostras. A lista e o resumo são um cada. Os demais confirmam sessão, audiência financeira, avisos, conexão de agenda e compromissos. A trilha contabiliza os pedidos de API e assets separadamente. A volta iniciou quatro GETs e pode publicar a lista do mesmo recorte antes de concluir a revalidação.
- Com 300 ms por chamada, a primeira linha saiu entre 1,6 e 22,0 ms após o fim da resposta da lista. A primeira ação estava na dobra e sem cobertura nas 18 entradas.
- A 300 ms, o filtro de pendências fez um GET e publicou em 327,3/313,9 ms em 390/1440. Avançar fez um GET com cursor e publicou em 345,4/327,5 ms. A busca local encontrou a pessoa escolhida na página 2. Voltar manteve página, filtro, busca, foco e posição com desvio de 0 px em ambas as larguras. [Trilha de filtro e cursor](687fe7ae/retorno-paginado.jsonl)
- O resumo profissional mostrou 25 casos com 5 linhas exibidas, 22 casos com pendência aberta e 2 retornos distintos. O resumo administrativo mostrou 21 ativos e distribuição de 26. A falha 503 do resumo preservou a lista. Tentar novamente fez somente o GET de resumo. [Falha e recuperação](687fe7ae/resumo-falha.jsonl)
- Agenda e resumo retidos permitiram abrir a Ficha. O catálogo de responsáveis retido permitiu abrir filtros e usar a primeira linha. O nome da responsável veio do catálogo com um GET, sem pedidos por pessoa. A conta profissional ficou sem colunas e filtros administrativos. A busca por `Gela` reduziu cinco linhas a uma com zero pedidos, e o filtro de revisão enviou o parâmetro vigente. Em caso de 503 da releitura na volta, a base renderizou a página guardada enquanto aguardava e perdeu suas cinco linhas ao receber o erro. Uma tentativa recuperou as cinco. [Smoke e pedidos](687fe7ae/smoke.json)
- Depois de perda do vínculo, a ficha ficou oculta e o GET de vínculo deu 403 na mesma sessão. A visita à ficha alheia pela Família recebeu 403 no endpoint familiar e iniciou zero pedidos de equipe. Esses cenários são de navegador com transporte fictício. Em PostgreSQL local, as três suítes oficiais de resumo/vínculo, filtros da carteira e jornada familiar passaram, incluindo negativas e revogação. A repetição conectada em Deno, Auth, handlers Netlify e PostgreSQL locais também passou. O mesmo cookie manteve a sessão válida após revogar o caso, com resumo de 27 para 26 e 403 sem dados na nova leitura direta. Família dedicada e gerenciada chegaram somente a suas projeções. [Revogação em Chromium](687fe7ae/vinculo-revogado.jsonl) · [Banco local](687fe7ae/sql.txt) · [HTTP real](687fe7ae/http-real.txt) · [Chromium conectado](687fe7ae/chromium-conectado.txt) · [Procedimento conectado reutilizado](../evidencias-fatia-1/autorizacao-integrada/README.md)

## D8

| JavaScript em gzip -9 | #170 | Integrado A/B | Diferença |
| --- | ---: | ---: | ---: |
| Inicial, incluindo preloads do HTML | 218,06 KiB | 218,77 KiB | +732 bytes (+0,71 KiB) |
| Carregado a mais na entrada fria de Casos | 9,28 KiB | 9,30 KiB | +25 bytes |
| Total na entrada fria de Casos | 227,34 KiB | 228,08 KiB | +757 bytes (+0,74 KiB) |
| Inicial frente à referência de 179,1 KiB | +38,96 KiB | +39,67 KiB | +0,71 KiB |

O inicial termina a 0,33 KiB da margem de +40 KiB da referência D8. O custo adicional medido é o chunk compartilhado `consultas` em ambas as larguras. Casos também usa código empacotado na entrada compartilhada. Os resultados de rota são a união dos JS observados na entrada fria, excluídos os preloads já medidos. [D8 e arquivos do #170](687fe7ae/base-d8.json) · [D8 e arquivos do integrado](f403f0de/d8.json) · [Regra D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

## Comparação visual

| Original | Perfil e largura | Comparativo |
| --- | --- | --- |
| R4 · Gestão de Casos | Administrador, 1440 × 900 | [R4 e aplicativo](R4-casos-1440.jpg) |
| R9 · Gestão de Casos | Profissional, 390 × 844 | [R9 e aplicativo](R9-casos-390.jpg) |
| R13 · Mobile – Casos | Profissional, 390 × 844 | [R13 e aplicativo](R13-casos-390.jpg) |

R4 usa a faixa de filtros rápidos sobre a lista e a coluna auxiliar à direita. O integrado aproxima essa ordem com quatro atalhos na visão administrativa, tabela com os motivos separados do selo operacional e apoio restrito à alçada. A 390 px, o profissional tem três atalhos antes da busca e a primeira linha se mantém na dobra. A 300 ms, a ação começa a 313,8 px no integrado e a 261,8 px no #170. R9/R13 oferecem um atalho geral de criação e barras de progresso. A versão profissional preserva a navegação da casca e mostra o sinal e os motivos disponíveis. Os três painéis têm igual largura útil em cada coluna. [Sobreposição R4](R4-sobreposicao.jpg) · [Sobreposição R9](R9-sobreposicao.jpg) · [Sobreposição R13](R13-sobreposicao.jpg)

- **Espera e retorno.** Estrutura inicial do integrado a [390 px](f403f0de/espera-lista-390.jpg) e [1440 px](f403f0de/espera-lista-1440.jpg). Foco de teclado na volta a [390 px](f403f0de/foco-apos-ficha-390.jpg) e [1440 px](f403f0de/foco-apos-ficha-1440.jpg). A captura paginada tem desvio registrado em [390 px](f403f0de/retorno-paginado-390.jpg) e preserva a mesma posição em [1440 px](f403f0de/retorno-paginado-1440.jpg).
- **Retenção e recuperação.** [Releitura pendente após voltar](f403f0de/retorno-atualizando-390.jpg) · [Cinco linhas junto do 503](f403f0de/retorno-com-503-390.jpg) · [Vazio confirmado junto do 503](f403f0de/vazio-confirmado-com-503-390.jpg).
- **320 px.** As duas rodadas couberam sem rolagem horizontal e restauraram foco com Enter. Em `f403f0de`, o placeholder cortava o último “e”. Em `92a0a25e`, a fonte passou de 14 para 13 px e o texto inteiro ficou visível na captura. Essa segunda rodada isolou o CSS a 320 px. [Antes](f403f0de/profissional-320.jpg) · [Depois](92a0a25e/profissional-320.jpg) · [Smoke do ajuste](92a0a25e/320.json).

Os originais ilustram códigos públicos, categorias jurídicas, prazos, próxima ação, último contato, prioridade, etapas, porcentagens e fotografias. A Carteira usa nome/preferência, motivo operacional e, na projeção administrativa, situação e responsável já autorizado. O nome da responsável é o rótulo do catálogo de Equipe. A Agenda própria depende de conexão elegível. Na sessão técnica do administrador, a agenda Google e a métrica de retornos de encaminhamento ficam ausentes no laboratório. Família tem percurso próprio. [Inventário por perfil, coluna e fonte](../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md#carteira-de-casos)

## Roteiro para Lucas no modo compatível

Com Node 22 e o lockfile já instalado, execute da raiz do checkout isolado. O servidor imprime um endereço em `127.0.0.1` e inicia a conta fictícia diretamente na interface. Use a mesma aba e pare com Ctrl+C antes de trocar de conta. Os editores abrem com dados fictícios e a demonstração recusa escritas. Foram verificadas as três contas da demonstração HTTP e a retenção pelo comando do terminal no Chromium. [Resultado](f403f0de/demonstracao-http.txt)

```sh
umask 077
export TMPDIR=$(mktemp -d "$HOME/.cache/prova-casos.XXXXXXXX")
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$TMPDIR/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-manual.mjs \
  "$TMPDIR/build" profissional normal
```

1. Em **Pessoas acompanhadas**, busque **Gela**. A primeira página reduz a lista para Ângela Souza Ficcional e informa que o alcance é a página. Limpe a busca. Use **Filtros**, escolha **Com pendência em aberto** e avance com **Próxima**. Busque **Ângela** e abra a primeira ocorrência na página 2. Na Ficha, use **Voltar**. Confira a página, a busca, o filtro e o foco na mesma pessoa. Repita com Tab e Enter e confira a lista a 390 e 320 px. Use também os atalhos **Todos**, **Pendências abertas** e **Revisão vencida**. Confira que o botão de filtros e a seleção detalhada refletem o recorte. **Revisão vencida** mostra a única pessoa da fixture com essa condição. A suíte SQL verifica o predicado real.
2. Com uma Ficha aberta, digite `falhar-carteira` no terminal e use **Voltar**. Confira as mesmas pessoas ao lado do erro transitório e clique **Tentar novamente**. Para testar uma página vazia confirmada, use a conta administrativa e combine **Ativo** com **Sem responsável indicado**. Abra **Como funciona**, digite `falhar-carteira` e volte a Casos. O vazio do recorte permanece junto do erro até a nova tentativa.
3. Digite `revogar-vinculo` no terminal com a primeira pessoa da página 2 aberta na Ficha. Ao voltar à aba, confira que a ficha sai e a mesma pessoa deixa de aparecer. O terminal também fornece o endereço de uma ficha alheia para o teste negativo.
4. Reinicie com `profissional resumo-falha` para ver a lista junto do erro do resumo. Clique **Tentar novamente** no resumo e confira o agregado. Em `profissional agenda-lenta`, confira que a lista permite abrir uma pessoa enquanto a agenda ainda aguarda.
5. Reinicie com `administrador normal`. Abra Casos, confira um nome de responsável, uma linha sem responsável, situação, gráfico e **Novo caso**. Combine **Ativo** com **Sem responsável indicado** para ver o vazio confirmado. A demonstração permite abrir o cadastro, encerrando antes de enviar.
6. Reinicie com `familia normal`. Confira **Meu acompanhamento**. Visite a ficha alheia pelo endereço impresso no terminal. A ficha não abre e os controles de Casos da equipe continuam ausentes.

## Reprodução da coleta

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-matriz.mjs \
  "$TMPDIR/build" "$TMPDIR/matriz"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/casos-francescato-smoke.mjs \
  "$TMPDIR/build" "$TMPDIR/smoke"
for cenario in resumo-falha retorno-paginado vinculo-revogado; do
  scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
    node --experimental-strip-types scripts/prova-celular/casos-francescato-matriz.mjs \
    "$TMPDIR/build" "$TMPDIR/$cenario" --interacoes "$cenario"
done
node scripts/prova-celular/casos-francescato-d8.mjs \
  "$TMPDIR/build" "$TMPDIR/matriz/medicoes.jsonl"
```

A rodada conectada repetiu os dois modos do roteiro da fatia 1 em ambos os SHAs, na pilha descartável em loopback. Cada pilha aplicou as dez migrations de 02/12 presentes no checkout e foi encerrada. A fixture de conexão usa login interno e contas familiares.

A matriz especializa o roteiro de navegador existente para coletar apenas Casos e a Ficha aberta a partir da lista. Capturas e medidas são de Chromium local, com dados sintéticos. O banco usou a imagem PostgreSQL 17.12.0.002 já em disco, contêiner exclusivo sem rede e temporários em disco ext4. As suítes foram `testar-leituras-carteira-redesign-local.sh`, `testar-carteira-filtros-local.sh` e `testar-jornada-familiar-local.sh` via `verificar:banco`, com `FFCM_BANCO_SEM_PULO=1`.

Os ensaios de 503 na lista, alternância de filtros e descarte em 401/403 usam injeção de respostas no Chromium. O cenário de troca prova cancelamento do navegador e publicação final. A integração unitária do produto cobre o caso adicional de transporte que ignora o cancelamento. A conexão local cobre autorização de leitura e revogação; o OAuth externo, a projeção rica e a ativação de PR ficam fora desta rodada.
