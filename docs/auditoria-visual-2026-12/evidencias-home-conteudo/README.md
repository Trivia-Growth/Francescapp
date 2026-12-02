# Home · conteúdos e ações dos gabaritos

Revisão de conteúdo do #170. A base de produto é `efcf365600476eff22aeb3ddd08735be4864c93a`. O inventário foi lido em `4554961`. A prova usa Chromium e a fixture Francescato em loopback, com dados fictícios e 300 ms por resposta de API. Os editores são os da aplicação compilada. As respostas locais permitem observar navegação, montagem, foco, habilitação e negativas da interface. [Inventário](../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md) · [Prova anterior de Home e navegação](../evidencias-home-navegacao/README.md)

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

## Reprodução local para Lucas

Use um checkout isolado do SHA a conferir, Node 22 e as dependências do lockfile. Deixe o roteiro de evidência no checkout do produto. Use `--base` para `efcf365` e `--integrado` para a entrega. O quarto argumento opcional executa só a ação indicada, por exemplo `registrar-evolucao`, `negativa` ou `retorno-tabela`.

```sh
umask 077
prova=$(mktemp -d "$HOME/.cache/home-conteudo.XXXXXX")
export TMPDIR="$prova"
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/home-conteudo-francescato.mjs \
  "$prova/build" "$prova/visual" --integrado
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/matriz"
```

1. Abra `visual/prova.json` e as capturas. Para cada ação, confira o rótulo acionado, a escolha do caso quando aplicável, o título do destino e o controle de confirmação. O formulário fica aberto sem enviar.
2. Compare **Abrir agenda** com **Agendar compromisso**. Confira **Minha agenda** na consulta e **Novo compromisso** com campos Início e Fim na criação. Compare **Abrir Diário** com **Registrar evolução** e **Consultar documentos** com **Anexar documento**. Nos dois fluxos de escrita por caso a escolha precede a chegada ao campo do editor. O anexo exige arquivo, Categoria e Quem pode ver.
3. No contexto **negativa**, confirme que o administrador sem `administrar_cadastro` fica sem **Novo caso**. A família chega ao acompanhamento próprio, sem Home nem ações de escrita da equipe. A trilha registra somente as rotas familiares nesse contexto.
4. Compare as capturas de espera. A primeira ação da fila precisa estar livre a 390 px antes das respostas de Agenda e resumo. Em 320 px, confira que a Home cabe horizontalmente. O roteiro integrado também abre uma linha da tabela da Home e usa o Voltar nativo para conferir foco no link de origem.
