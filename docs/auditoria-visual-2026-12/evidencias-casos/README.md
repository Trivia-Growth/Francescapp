# Casos · prova e comparação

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

O #170 fechou com **218,1 KiB** de JS inicial em gzip -9, incluindo os preloads do HTML. São **39,0 KiB** acima da referência de **179,1 KiB**. A entrada fria da Carteira pediu mais **9,3 KiB** em `consultas`, um chunk compartilhado. O custo adicional é a união de arquivos JS realmente observados na entrada fria por largura, excluídos os já computados no HTML. O pacote de Casos também usa código já empacotado na entrada compartilhada. [Arquivos e totais exatos](687fe7ae/base-d8.json)

## Comparação visual

| Original | Perfil e largura | Comparativo |
| --- | --- | --- |
| R4 · Gestão de Casos | Administrador, 1440 × 900 | [R4 e aplicativo](R4-casos-1440.jpg) |
| R9 · Gestão de Casos | Profissional, 390 × 844 | [R9 e aplicativo](R9-casos-390.jpg) |
| R13 · Mobile – Casos | Profissional, 390 × 844 | [R13 e aplicativo](R13-casos-390.jpg) |

A base desktop já alinha busca e filtros à tabela e coloca a distribuição por situação e a atenção à direita. A fotografia do cabeçalho e o verde da casca acompanham o gabarito. No telefone, os cartões dão precedência a nome e motivo. O smoke confirma foco visível ao voltar da Ficha com Enter e ausência de rolagem horizontal a [320 px](687fe7ae/profissional-320.jpg). [Espera a 390](687fe7ae/espera-lista-390.jpg) · [Espera a 1440](687fe7ae/espera-lista-1440.jpg) · [Volta paginada a 390](687fe7ae/retorno-paginado-390.jpg) · [Volta paginada a 1440](687fe7ae/retorno-paginado-1440.jpg)

Os originais ilustram códigos públicos, categorias jurídicas, prazos, próxima ação, último contato, prioridade, etapas, porcentagens e fotografias. A Carteira usa nome/preferência, motivo operacional e, na projeção administrativa, situação e responsável já autorizado. O nome da responsável é o rótulo do catálogo de Equipe. A Agenda própria depende de conexão elegível. Na sessão técnica do administrador, a agenda Google e a métrica de retornos de encaminhamento ficam ausentes no laboratório. Família tem percurso próprio. [Inventário por perfil, coluna e fonte](../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md#carteira-de-casos)

## Roteiro para Lucas no Chromium local

Com Node 22 e o lockfile já instalado, execute da raiz do checkout isolado. O servidor imprime um endereço em `127.0.0.1` e inicia a conta fictícia diretamente na interface. Use a mesma aba e pare com Ctrl+C antes de trocar de conta. Os editores abrem com dados fictícios e a demonstração recusa escritas. Foram verificadas as três contas da demonstração HTTP em Chromium. [Resultado](687fe7ae/demonstracao-http.txt)

```sh
umask 077
export TMPDIR=$(mktemp -d "$HOME/.cache/prova-casos.XXXXXXXX")
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh   pnpm run build:web --outDir "$TMPDIR/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh   node --experimental-strip-types scripts/prova-celular/casos-francescato-manual.mjs   "$TMPDIR/build" profissional normal
```

1. Em **Pessoas acompanhadas**, busque **Gela**. A primeira página reduz a lista para Ângela Souza Ficcional e informa que o alcance é a página. Limpe a busca. Use **Filtros**, escolha **Com pendência em aberto** e avance com **Próxima**. Busque **Ângela** e abra a primeira ocorrência na página 2. Na Ficha, use **Voltar**. Confira a página, a busca, o filtro e o foco na mesma pessoa. Repita com Tab e Enter e confira a lista a 390 e 320 px. Em **Revisão**, selecione **Revisão vencida** para ver a única pessoa da fixture com essa condição. A suíte SQL verifica o predicado real.
2. Digite `revogar-vinculo` no terminal com a primeira pessoa da página 2 aberta na Ficha. Ao voltar à aba, confira que a ficha sai e a mesma pessoa deixa de aparecer. O terminal também fornece o endereço de uma ficha alheia para o teste negativo.
3. Reinicie com `profissional resumo-falha` para ver a lista junto do erro do resumo. Clique **Tentar novamente** no resumo e confira o agregado. Em `profissional agenda-lenta`, confira que a lista permite abrir uma pessoa enquanto a agenda ainda aguarda.
4. Reinicie com `administrador normal`. Abra Casos, confira um nome de responsável, uma linha sem responsável, situação, gráfico e **Novo caso**. Combine **Ativo** com **Sem responsável indicado** para ver o vazio confirmado. A demonstração permite abrir o cadastro, encerrando antes de enviar.
5. Reinicie com `familia normal`. Confira **Meu acompanhamento**. Visite a ficha alheia pelo endereço impresso no terminal. A ficha não abre e os controles de Casos da equipe continuam ausentes.

## Reprodução da coleta

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh   node --experimental-strip-types scripts/prova-celular/casos-francescato-matriz.mjs   "$TMPDIR/build" "$TMPDIR/matriz"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh   node --experimental-strip-types scripts/prova-celular/casos-francescato-smoke.mjs   "$TMPDIR/build" "$TMPDIR/smoke"
for cenario in resumo-falha retorno-paginado vinculo-revogado; do
  scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh     node --experimental-strip-types scripts/prova-celular/francescato.mjs     "$TMPDIR/build" "$TMPDIR/$cenario" --interacoes "$cenario"
done
node scripts/prova-celular/casos-francescato-d8.mjs   "$TMPDIR/build" "$TMPDIR/matriz/medicoes.jsonl"
```

A rodada conectada repetiu os dois modos do roteiro da fatia 1 sobre os mesmos arquivos do build, na pilha descartável em loopback. A pilha aplicou as dez migrations de 02/12 presentes em `687fe7ae` e foi encerrada. A fixture de conexão usa login interno e contas familiares.

A matriz especializa o roteiro de navegador existente para coletar apenas Casos e a Ficha aberta a partir da lista. Capturas e medidas são de Chromium local, com dados sintéticos. O banco usou a imagem PostgreSQL 17.12.0.002 já em disco, contêiner exclusivo sem rede e temporários em disco ext4. As suítes foram `testar-leituras-carteira-redesign-local.sh`, `testar-carteira-filtros-local.sh` e `testar-jornada-familiar-local.sh` via `verificar:banco`, com `FFCM_BANCO_SEM_PULO=1`.
