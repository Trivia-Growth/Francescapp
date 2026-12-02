# Home · conteúdos e ações dos gabaritos

Revisão de conteúdo do #170. A base de produto é `efcf365600476eff22aeb3ddd08735be4864c93a`. O inventário foi lido em `4554961`. A prova usa Chromium e a fixture Francescato em loopback, com dados fictícios e 300 ms por resposta de API. Os editores são os da aplicação compilada. As respostas locais permitem observar navegação, montagem, foco, habilitação e negativas da interface. [Inventário](../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md) · [Prova anterior de Home e navegação](../evidencias-home-navegacao/README.md)

## Build final

O SHA congelado é `855ed406270c1064488191a0a8b7d884b2a69e05`. Os painéis desta página mostram a base e esse build. A rodada intermediária `b3f531d329df7e9861f51a22cc14e57abf246a5e` documenta a chegada das correções de Agenda, retorno, catálogo, anexos e quebras de linha. [Painel intermediário de Ações rápidas](b3f531d3/R2-metodo-rede-acoes-1440.jpg) · [Painel final de Ações rápidas](R2-metodo-rede-acoes-1440.jpg) · [Abaixo da dobra a 390 px](home-abaixo-da-dobra-390.jpg)

- **Rodadas.** O roteiro automatizado passou em 45 contextos no SHA final. Em `b3f531d`, 37 contextos passaram na primeira execução e outros quatro passaram após restringir a verificação do compromisso ao painel da Agenda e reconhecer o bloqueio de gravação no formulário de cadastro recém-aberto. As capturas integrais da Home a 320, 390 e 1440 px coincidiram pixel a pixel entre os dois builds, incluindo abaixo da dobra. Nas capturas do viewport, 390 px coincidiu e as diferenças ficaram na borda de Avisos a 320 px (59 pixels) e no ornamento da lateral a 1440 px (137 pixels). [Ficha de ações em b3f531d](b3f531d3/acoes.md) · [Trilha final](855ed406/prova.json)
- **Agenda.** **Abrir agenda** mantém a consulta. **Verificar disponibilidade para agendar** abre **Novo compromisso** com foco em Início quando o GET de operações pendentes permite. A fixture que recusa esse GET com 403 mantém Minha agenda e a consulta de compromissos, sem editor nem botão Novo compromisso. O rótulo longo fica inteiro no cartão a 390 e 1440 px. [Editor](855ed406/capturas/agendar-compromisso-390.png) · [Negativa](855ed406/capturas/agenda-sem-escrita-390.png)
- **Diário com catálogo retido.** **Abrir Diário** manteve o editor comum disponível a 390 e 1440 px antes de concluir o GET das áreas. **Registrar evolução** mostrou a seção, aguardou a resposta e focou o primeiro campo do editor. Foi um GET de Carteira no seletor. O GET de vínculo 200 veio após escolher Gela e antes de ler o Diário. As aberturas não gravaram. [Editor comum enquanto espera](855ed406/capturas/diario-comum-catalogo-pendente-390.png) · [Evolução depois da resposta](855ed406/capturas/diario-evolucao-catalogo-pronto-390.png)
- **Documentos e Novo caso.** Anexar levou ao campo Arquivo com Laudo e as audiências disponíveis. Consultar mostrou a lista vazia sem focar o campo do editor. Novo caso da conta administrativa abriu Novo paciente. A barreira de confirmação do formulário ficou intacta. A conta sem `administrar_cadastro` ficou sem o atalho. [Documentos](855ed406/capturas/anexar-documento-390.png) · [Cadastro](855ed406/capturas/novo-caso-1440.png)
- **Retorno e largura.** O Voltar nativo da Ficha para a tabela da Home restaurou o link focado e a mesma coordenada vertical a 390 e 1440 px. A primeira linha da fila seguiu acionável a 390 px enquanto Agenda e resumo estavam retidos. A Home coube a 320 px. [Retorno a 390 px](855ed406/capturas/retorno-tabela-390.png) · [Prova completa por ação](855ed406/acoes.md)
- **HTTP real em loopback.** As 22 visitas do Chromium sobre `francescato-manual.mjs` passaram com bootstrap e cookie servidos pelo HTTP local. A família que tentou a rota de evolução voltou à Carteira familiar sem consultar a API de equipe. A checagem antes de cada bootstrap recebeu 401 sem o cookie fictício. [Endereços e capturas da prova HTTP](855ed406/http.md) · [Trilha HTTP](855ed406/http/prova.json)

## Referências e escala

| Original local | Recorte conferido | Comparação |
| --- | --- | --- |
| R8 · 21.png | Home executiva a 1440 px | [R8 e Home](R8-home-1440.jpg) |
| R2 e R3 · 15.png e 16.png | Central, indicadores, método, equipe e ações a 1440 px | [R2/R3 e Home](R2-home-1440.jpg) |
| R9 · 22.png | Telefone Home (Equipe) a 390 px | [R9 e Home](R9-home-390.jpg) |
| R13 · 26.png | Telefone Mobile – Gestão a 390 px | [R13 e Home](R13-home-390.jpg) |

Os PNGs do repositório coincidem por SHA-256 com os originais locais. R2 e R3 são cópias idênticas. O gerador verifica os hashes completos, recorta a moldura dos telefones e ajusta proporcionalmente a largura útil da referência. A execução fica na escala nativa do viewport. [Mapa dos originais](../../../openspec/changes/redesign-experiencia-francescato/referencias-visuais.md) · [Gerador](montar-evidencias.py)

## O que a base já fazia

A Home de `efcf365` mostrava saudação, atalhos, agenda elegível, fila e destaques. **Abrir agenda** abria Minha agenda, onde o profissional já podia acionar **Novo compromisso**. **Consultar documentos** selecionava caso e abria a seção que contém lista e formulário. Os destinos de Diário, Meu turno, Como funciona e Equipe já existiam em suas próprias rotas. Os indicadores e nomes da fixture representam a carteira autorizada de prova.

O roteiro inicial encontrou a consulta de Documentos pelo seu estado vazio, pois a seção de consulta não tem título próprio com texto “Documentos”. Para Meu turno, foi necessário usar as respostas fictícias do catálogo, consentimento e recuperação técnica já exercitadas nas provas de integração da Ficha. Abrir Meu turno pode chamar `POST /execucao-turno/reconciliar`, que atualiza a barreira de operação no servidor real. A fixture registra essa chamada separadamente. Os dois POSTs de consulta em lote da Agenda também são separados de mutações. O harness bloqueia chamadas de escrita dos editores de criação e bloqueia a rede externa.

## Revisão integrada de conteúdo

Em `6049926c`, a Home trouxe para o topo os quatro indicadores válidos da carteira profissional da fixture. A fila mantém a leitura operacional e a ligação à Pendência da pessoa. A coleção nova usa **Pessoa** e **Andamento operacional** com o sinal já projetado. Abaixo da dobra, a equipe chega a **Método de acompanhamento**, **Rede de cuidado** e **Ações rápidas** no próprio Seu dia. O método mostra planejamento, coordenação e monitoramento. A rede segue para o caso escolhido. **Equipe** permanece na administração para a conta com a capacidade da fixture. R2/R3 mostram uma equipe institucional com fotos e cinco etapas. R8/R9/R13 mostram números, nomes e situações ilustrativas. A composição da aplicação usa as fontes, intenções e audiências vigentes. [Método, rede e ações no desktop](R2-metodo-rede-acoes-1440.jpg) · [Abaixo da dobra no celular](home-abaixo-da-dobra-390.jpg)

- **Primeira ação e largura.** Na amostra estabilizada de 390 × 844, a primeira pessoa da fila começa em y=665,8 com o centro livre. Com Agenda e resumo retidos, começa em y=464,8 e foi possível clicar e abrir a Pendência antes de qualquer resposta auxiliar. As duas consultas pendentes foram canceladas ao sair. Em 320 px, a Home coube sem overflow, com a primeira pessoa abaixo da dobra. O nome na primeira linha teve contraste computado de 14,63:1 entre `#25271F` e `#FDFBF7`. [Home 320](6049926c/capturas/home-320.png) · [Fila acionável na espera](6049926c/capturas/fila-com-auxiliares-lentos-390.png)
- **Histórico nativo.** Abrir o primeiro caso pela tabela da Home e usar Voltar devolveu foco ao mesmo link, visível nas duas larguras, com contorno de 2 px. No desktop o eixo vertical ficou em y=668,6. A 390 px o link passou de y=407,7 para 232,7 após o retorno e as leituras. A posição exata da janela móvel variou mesmo com a restauração do foco. [Desktop](6049926c/capturas/retorno-tabela-1440.png) · [Celular](6049926c/capturas/retorno-tabela-390.png)
- **Intenções.** Novo caso chegou ao formulário **Novo paciente** na sessão administrativa. A negativa sem `administrar_cadastro` passou a 320, 390 e 1440 px. **Ver pendências** abriu Casos com filtro de pendências abertas, e clicar a pessoa na fila abriu a Pendência do caso. **Como funciona** abriu a orientação publicada. **Rede de cuidado** pediu a seleção da pessoa. [Ficha de cada ação](6049926c/acoes.md) · [Trilha integral da UI](6049926c/prova.json)
- **Diário.** O CTA abriu o seletor com um GET da Carteira e zero GETs por caso. Na seleção, houve um GET de vínculo 200, dois GETs globais de disponibilidade (Diário e transcrição) e um GET do Diário do caso, nessa ordem de início. O editor **Registrar evolução profissional** tomou o foco. **Abrir Diário** manteve foco no título da Ficha. A prova parou na chegada e confirmou zero POST, PUT, PATCH ou DELETE. A evidência de gravação e reenvio após resposta perdida tem execução própria no servidor. [Seleção](6049926c/capturas/seletor-registrar-evolucao-390.png) · [Editor](6049926c/capturas/registrar-evolucao-390.png)
- **Documentos.** O seletor também fez um GET de Carteira. A escolha fez um GET de vínculo, um de disponibilidade e um de Documentos. O fluxo de anexação focou Arquivo e exibiu Categoria e Quem pode ver. A consulta mostrou a lista vazia sem focar o formulário de anexo. [Seleção](6049926c/capturas/seletor-anexar-documento-390.png) · [Editor](6049926c/capturas/anexar-documento-390.png)

## Medição comparável

A série usa o mesmo roteiro `francescato.mjs`, Chromium 159.0.8154.6 e Node 22.23.5. São três amostras por largura e etapa no recorte de **300 ms por chamada**. **Home fria** mede até a ação da fila. **Casos frio** mede até a primeira linha da lista geral. **Retorno quente** mede da Ficha à ação na mesma lista a partir do clique. O ensaio de histórico nativo da tabela da Home é separado. [Matriz da base](efcf3656/matriz-300.md) · [Amostras e pedidos](efcf3656/matriz-300.jsonl) · [Ambiente](efcf3656/ambiente-matriz.json)

Tempos em ms no formato **base → integrado `6049926c`**, com mediana e intervalo.

| Etapa | 390 px | 1440 px | GETs nos dois SHAs |
| --- | ---: | ---: | ---: |
| Home fria | 950,1 (927,6–972,7) → 951,1 (932,0–952,2) | 955,8 (955,3–986,0) → 968,1 (954,1–978,8) | 8 |
| Casos frio | 937,4 (936,2–938,2) → 951,8 (938,0–1.082,6) | 960,5 (935,7–979,1) → 945,2 (945,0–953,4) | 7 |
| Home → Casos | 61,8 (60,9–62,0) → 60,9 (60,4–62,4) | 61,8 (60,3–62,2) → 62,0 (61,5–62,2) | 2 |
| Ficha → mesma lista | 62,0 (44,9–62,3) → 62,1 (61,9–62,7) | 45,4 (38,2–46,1) → 45,5 (40,2–46,0) | 4 |

A mediana fria da Home variou +1,0 ms no celular e +12,3 ms no desktop. Na amostra móvel de Casos que levou 1.082,6 ms, o GET de sessão iniciou em 376,3 ms, ante 259,8–268,2 ms nas outras duas. A primeira linha surgiu em 17,4 ms depois do fim do corpo da lista. O trecho de publicação ficou dentro do intervalo das outras amostras integradas desse viewport. A matriz distingue essa variação na entrada fria da Home, que usa a página de pendências abertas no caminho da fila. [Matriz integrada](6049926c/matriz-300.md) · [Amostras e pedidos](6049926c/matriz-300.jsonl)

A execução extensa da base terminou com código 0. Em `6049926c`, a execução extensa gravou 76 contextos e encerrou com 143 no trecho dos dois retornos após 61 s. As 24 fases normais de 300 ms já estavam gravadas. A repetição restrita aos cenários normais de 300 ms, pelo mesmo módulo de medição, encerrou com código 0 em 18 contextos. [Seletor da série de 300 ms](medir-300.mjs)

As rodadas de `b3f531d` e `855ed406` usaram o seletor da série normal e terminaram com código 0 em 18 contextos cada. Tempos abaixo em ms com mediana e intervalo. As contagens de GETs da tabela anterior se mantiveram em todos os cenários comparáveis.

| Etapa e largura | b3f531d | 855ed406 |
| --- | ---: | ---: |
| Home fria · 390 | 981,3 (955,0–1.045,1) | 1.008,4 (967,9–1.071,4) |
| Home fria · 1440 | 968,9 (963,3–982,3) | 1.005,1 (960,3–1.006,4) |
| Casos frio · 390 | 954,9 (950,7–977,1) | 989,5 (959,4–1.006,9) |
| Casos frio · 1440 | 946,4 (943,0–950,0) | 957,6 (950,8–968,7) |
| Home → Casos · 390 | 75,7 (75,4–77,4) | 76,7 (74,9–77,9) |
| Home → Casos · 1440 | 61,6 (60,4–61,8) | 76,5 (57,4–76,5) |
| Ficha → mesma lista · 390 | 62,1 (61,8–62,3) | 61,9 (60,8–62,0) |
| Ficha → mesma lista · 1440 | 46,2 (41,3–46,3) | 45,4 (45,3–52,5) |

No SHA final, a mediana de Home fria ficou 58,3 ms acima da base no celular e 49,3 ms acima no desktop. O tempo do fim do corpo da fila ao primeiro quadro foi de 11,8 a 22,8 ms. O início do GET de sessão variou entre 258,9 e 357,9 ms após a entrada. A carga inicial de um minuto era 2,5 em `b3f531d` e 5,7 em `855ed406`. Três amostras por configuração mostram a variação observada. [Matriz b3f531d](b3f531d3/matriz-300.md) · [Matriz 855ed406](855ed406/matriz-300.md) · [Amostras do SHA final](855ed406/matriz-300.jsonl)

## Clique pessoalmente nos editores

Use um checkout isolado do produto com os scripts de evidência presentes, Node 22 e as dependências do lockfile. O servidor imprime `http://127.0.0.1:<porta>/_francescato`. Abra esse endereço no Chromium da mesma máquina. A rota prepara a conta fictícia e encaminha a Seu dia ou Meu acompanhamento. A mesma fixture complementar serve Agenda, Diário, Documentos e Meu turno na demonstração HTTP e na prova automatizada.

```sh
umask 077
prova=$(mktemp -d "$HOME/.cache/home-conteudo.XXXXXX")
export TMPDIR="$prova"
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato-manual.mjs \
  "$prova/build" profissional normal
```

1. Na conta **Profissional**, abra **Abrir agenda** para consultar Minha agenda. Volte a Seu dia e clique **Verificar disponibilidade para agendar**, em Ações rápidas. A conferência fictícia permite mostrar o editor **Novo compromisso** com Início e Fim. Encerre a demonstração com Ctrl+C e execute o mesmo comando com `profissional agenda-sem-escrita` para ver a leitura de compromissos após o 403 da verificação e a ausência do editor.
2. Na conta **Profissional** com o cenário `normal`, clique **Abrir Diário**, escolha **Gela** (Ângela Souza Ficcional) e confira Diário e evolução. Volte a Seu dia, clique **Registrar evolução**, escolha a mesma pessoa e confira o foco no editor **Registrar evolução profissional**.
3. Na mesma conta, clique **Consultar documentos** e escolha **Gela**. A lista de anexos começa vazia. Volte a Seu dia, clique **Anexar documento**, escolha **Gela** e confira o foco em Arquivo, a categoria **Laudo** e o controle **Quem pode ver**. **Abrir meu turno** pede a mesma escolha e mostra Meu turno, com confirmação explícita antes de abrir um turno.
4. Encerre com Ctrl+C e reinicie com `administrador normal` para testar **Novo caso** e ver **Novo paciente**. Reinicie com `administrador administrador-sem-cadastro` para conferir a ausência do atalho nessa conta.
5. Encerre e reinicie com `familia normal`. Confira **Meu acompanhamento** e o vínculo fictício. Na mesma aba, substitua o fragmento do endereço por `#carteira/registrar-evolucao`. A aplicação volta à Carteira familiar sem mostrar o seletor da equipe ou consultar suas rotas. O endereço de caso sem vínculo impresso pelo servidor permite uma negativa adicional.

O servidor só escuta em loopback e exige o cookie fictício, o transporte esperado e a origem local. A demonstração cobre chegar aos editores e consultar a fixture. Salvar rascunho, publicar, anexar, criar compromisso e abrir um turno ficam fora da prova. O servidor local recusa as operações de gravação. A reconciliação técnica de Meu turno devolve uma resposta fixa de repouso. A prova do #175 é separada. [Roteiro anterior com busca de destinos](../evidencias-home-navegacao/README.md)

## Reprodução automatizada

No mesmo checkout e diretório temporário, execute as provas em sequência. Use `--base` para `efcf365`, `--integrado` para a entrega e `--http` para repetir os cliques com Chromium sobre o servidor manual real. O quarto argumento opcional executa só a ação indicada, por exemplo `registrar-evolucao`, `negativa` ou `retorno-tabela`.

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/home-conteudo-francescato.mjs \
  "$prova/build" "$prova/visual" --integrado
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/home-conteudo-francescato.mjs \
  "$prova/build" "$prova/http" --http
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types docs/auditoria-visual-2026-12/evidencias-home-conteudo/medir-300.mjs \
  "$prova/build" "$prova/matriz"
```

1. Abra `visual/prova.json` e as capturas. Para cada ação, confira o rótulo acionado, a escolha do caso quando aplicável, o título do destino e o controle de confirmação. O formulário fica aberto sem enviar.
2. Compare **Abrir agenda** com **Verificar disponibilidade para agendar**. Confira **Minha agenda** na consulta e **Novo compromisso** com campos Início e Fim na criação. Compare **Abrir Diário** com **Registrar evolução** e **Consultar documentos** com **Anexar documento**. Nos dois fluxos de escrita por caso a escolha precede a chegada ao campo do editor. O anexo exige arquivo, Categoria e Quem pode ver.
3. No contexto **negativa**, confirme que o administrador sem `administrar_cadastro` fica sem **Novo caso**. A família chega ao acompanhamento próprio, sem Home nem ações de escrita da equipe. A trilha registra somente as rotas familiares nesse contexto.
4. Compare as capturas de espera. A primeira ação da fila precisa estar livre a 390 px antes das respostas de Agenda e resumo. Em 320 px, confira que a Home cabe horizontalmente. O roteiro integrado também abre uma linha da tabela da Home e usa o Voltar nativo para conferir foco no link de origem.
