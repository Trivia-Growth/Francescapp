# Revisão visual e prova no navegador

Matriz e fotos do build de produção local `2631bd19eab1cc3e1643ce200224d33f1b025732`. O checkout `5a8a6169893722701f401be7970b40563603df3d` recebeu um build próprio e um smoke da mesma jornada nas duas larguras. A diferença na aplicação entre os dois SHAs está na distinção entre estimativa local e virada da semana confirmada pelo relógio do servidor quando se revalida o resumo. A semana permaneceu vigente durante as jornadas medidas. As fotos e a matriz preservam o SHA em que foram coletadas. [Prova preliminar de d7ba4ee](d7ba4ee/README.md)

## Comparação com os originais

Cada par usa colunas da mesma largura. Os recortes de telefone usam 390 px e os originais desktop foram ajustados para 1.440 px. As capturas da aplicação mantêm o viewport nativo, com fontes carregadas, animações finitas concluídas e dois quadros de espera. Os painéis principais registram navegação por toque ou mouse e a prova por teclado fica nas capturas da gaveta. Os nomes e conteúdos das capturas vêm das fixtures fictícias. [Gabarito original](../../gabarito-visual.html) · [Gerador dos painéis](montar-paineis.py)

| Percurso | 390 × 844 | 1440 × 900 |
| --- | --- | --- |
| Seu dia, Profissional | [R9 × Home](2631bd1/paineis/home-390.jpg) | [R8 × Home](2631bd1/paineis/home-1440.jpg) |
| Casos, Profissional no celular e Administrador no desktop | [R13 × Casos](2631bd1/paineis/casos-390.jpg) | [R4 × Casos e distribuição](2631bd1/paineis/casos-1440.jpg) |
| Meu acompanhamento, Família | [R6 × Ficha com barra corrigida](barra-familiar/r6-familia-390.jpg) | [R7 × Ficha](2631bd1/paineis/familia-1440.jpg) |
| Retorno à página 2, Profissional | [R9 × Retorno](2631bd1/paineis/retorno-390.jpg) | [R4 × Retorno](2631bd1/paineis/retorno-1440.jpg) |

- **Home.** Em R8 e na aplicação, o banner dá peso à saudação e os atalhos ficam antes dos compromissos e casos. A foto aprovada da poltrona acompanha a saudação. A casca mantém a assinatura oficial branca e a paleta oliva e marfim. A variante profissional móvel mostra a fila antes da Agenda, enquanto R9 prioriza os compromissos. [Detalhe de escala nativa](2631bd1/paineis/detalhe-home.jpg)
- **Casos.** O desktop administrativo aproxima o título com filete, a faixa de São Paulo, os indicadores e a coluna de apoio de R4. Na amostra técnica, a distribuição aparece e a Agenda individual fica ausente conforme o acesso. As iniciais substituem retratos e um nome fictício longo ocupa várias linhas. A 390 px, a barra exibe Mais e o recorte ativo cabe abaixo do rótulo Filtros. [Detalhe de escala nativa](2631bd1/paineis/detalhe-casos.jpg) · [Recorte ativo](2631bd1/capturas/recorte-ativo-390.jpg)
- **Família.** A entrada confirma o vínculo antes de exibir nome e dados. A ficha tem ação **Ver plano**, sem comando de criação de objetivo, marca central no celular e navegação inferior com Mais. Na foto de 390 px, o rótulo “Meu acompanhamento” ocupa três linhas e parte a palavra “acompanhamento”. O ajuste desse rótulo tem uma frente própria. A foto de acolhimento, compromissos e último registro dos gabaritos R6 e R7 pertencem ao portal de uma fatia posterior. [Ficha familiar](2631bd1/paineis/familia-390.jpg) · [Gaveta com teclado](2631bd1/capturas/gaveta-familia-390.jpg)
- **Retorno.** O painel mantém a posição real de volta à página 2. A lista e o painel de atenção conservam a identidade do caso e o recorte, com o foco devolvido ao acionador de origem. [Atalho de atenção antes de abrir](2631bd1/capturas/atencao-antes-390.jpg) · [Atalho após a volta](2631bd1/capturas/atencao-depois-390.jpg)

### Revisão da barra inferior familiar

Na [captura inicial da matriz](2631bd1/paineis/familia-390.jpg), “acompanhamento” quebrou no meio da palavra com quatro destinos. O refino CSS em `456b1a8` sobre `5a8a616` distribuiu o espaço conforme o rótulo. No Chromium, “Meu acompanhamento” usou duas linhas naturais a 320 e 390 px. Os quatro ícones ficaram alinhados e os alvos mediram ao menos 44 px. Com texto a 200%, a barra passou a duas fileiras e a página manteve a largura de 320 px. O menor contraste de texto medido foi 5,32:1 e o contorno de teclado mediu 3 px. [Comparação com R6](barra-familiar/r6-familia-390.jpg) · [320 px](barra-familiar/familia-com-vinculo-320.jpg) · [Texto a 200%](barra-familiar/familia-texto-200-320.jpg) · [Foco](barra-familiar/familia-foco-390.jpg).

## Tempos frios e quentes

Série de Node 22.23.5 e Chromium 159.0.8154.6, com três amostras por largura e atraso. A base usa o frontend de `407d641` no build `278ea19`. Ambas as séries usam Vite preview em loopback, atraso por chamada na API fictícia, cache HTTP desativado, bloqueio de Service Worker e os mesmos viewports. A carga inicial de um minuto foi 14,4 na base e 9,2 na nova matriz. A segunda página, o resumo e os componentes visuais aumentam o escopo da massa atual. [Base](../base-407d641/README.md) · [Ambiente](2631bd1/ambiente-matriz.json) · [Todas as amostras](2631bd1/medicoes.jsonl)

Tempos em ms no formato **base → 2631bd1**. Na Ficha, os pares indicam o botão Voltar e o primeiro objetivo.

| Viewport | Atraso por API | Primeira pintura | Fila fria | Casos frio | Ficha direta | Home → Casos | Ficha pela lista | Volta à lista |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 | 0 | 96–164 → 88–164 | 317–410 → 336–433 | 317–404 → 339–363 | 391–424 / 391–424 → 354–361 / 378–387 | 42–60 → 59–62 | 41–56 / 74–106 → 61–62 / 95–96 | 44–45 → 44–45 |
| 390 | 300 | 76–132 → 88–132 | 618–674 → 933–987 | 641–651 → 927–990 | 631–732 / 958–1066 → 954–961 / 1276–1295 | 43–60 → 59–61 | 45–61 / 362–395 → 54–78 / 394–404 | 45–46 → 45–63 |
| 390 | 1200 | 84–120 → 88–124 | 1531–1548 → 2731–2760 | 1556–1565 → 2727–2864 | 1568–1580 / 2801–2813 → 2749–2771 / 3965–3991 | 43–60 → 61–62 | 43–45 / 1262–1311 → 62–63 / 1279–1296 | 39–45 → 45–74 |
| 1440 | 0 | 100–132 → 92–116 | 324–367 → 353–371 | 316–358 → 336–375 | 392–448 / 430–498 → 342–373 / 370–390 | 40–44 → 45–61 | 43–44 / 60–94 → 41–58 / 91–108 | 25–28 → 42 |
| 1440 | 300 | 92–176 → 84–128 | 649–682 → 942–956 | 644–675 → 924–974 | 654–825 / 971–1158 → 943–998 / 1277–1314 | 43–56 → 45–62 | 29–44 / 373–379 → 42–46 / 375–379 | 26–28 → 45–46 |
| 1440 | 1200 | 92–140 → 88–184 | 1550–1649 → 2738–2742 | 1536–1612 → 2740–2899 | 1526–1568 / 2760–2785 → 2757–2824 / 3985–4074 | 44–45 → 60–76 | 29–45 / 1262 → 43–45 / 1276–1278 | 28–33 → 46–47 |

A base iniciava a Carteira em paralelo com a sessão presumida. Agora a aplicação confirma o perfil antes de iniciar suas rotas. Com 300 ms por pedido, as medianas das ações frias de Home, Casos e Ficha aumentaram entre **294 e 317 ms**. Com 1.200 ms por pedido, o aumento ficou entre **1.159 e 1.215 ms**. O custo esperado é uma espera de rede no caminho crítico para confirmar o perfil. A primeira linha de Casos ficou em **927–990 ms** no celular e **924–974 ms** no desktop sob 300 ms por chamada, acima dos **720–725 ms** usados como referência do laboratório. A prova com sessão lenta exigiu que todas as leituras protegidas começassem após o fim da resposta de sessão, com dois GETs da Carteira na Home.

### Tarefa 1.7 · Da resposta da página à primeira linha

Casos frio na série normal. Todos os marcos são observações do Chromium. A validação interna do corpo integra esse intervalo.

| Série e largura | Cabeçalhos → linha | Fim do corpo → linha | Acima de 100 ms |
| --- | ---: | ---: | ---: |
| Base 390 px | 42,3–97,7 ms | 41,3–96,9 ms | 0/9 |
| Base 1440 px | 58,4–119,4 ms | 57,7–118,6 ms | 2/9 |
| 2631bd1 a 390 px | 4,9–18,2 ms, mediana 16,0 | 3,8–16,7 ms, mediana 15,2 | 0/9 |
| 2631bd1 a 1440 px | 1,5–17,9 ms, mediana 12,4 | 0,6–17,2 ms, mediana 11,4 | 0/9 |

As duas amostras da base acima de 100 ms foram a desktop com 300 ms (amostra 1, **103,5 ms** após o corpo e **104,3 ms** após cabeçalhos) e 1.200 ms (amostra 3, **118,6 ms** após o corpo e **119,4 ms** após cabeçalhos). Na série 2631bd1, a primeira linha ficou entre **y=261,8 e 267,3 px** no celular, com centro livre em 9/9 amostras por largura. Na base, a primeira linha móvel ficou entre y=429,5 e 784,7 px, com centro livre em 3/9. A primeira ação da Home também ficou na dobra nas 18 amostras, com centro livre. O navegador registrou **Cormorant Garamond** e **DM Sans** carregadas no `FontFaceSet`, com WOFF2 locais. [Amostras e fontes](2631bd1/medicoes.jsonl)

## Pedidos por entrada

Contagens incluem chamadas iniciadas até estabilizar a rota, separadas de assets e documento. Nas três entradas frias de equipe, a casca fez um GET de sessão, um de Avisos e um de audiência financeira.

| Entrada | API base → 2631bd1 | Pedidos da rota, além dos comuns quando aplicáveis | Bytes API | Bytes assets + documento |
| --- | ---: | --- | ---: | ---: |
| Home fria | 9–10 → 8 | 2 páginas da Carteira, 1 resumo, conexão da Agenda e compromissos | 4.291 | 595.192 |
| Casos frio | 8–9 → 7 | 1 página, 1 resumo, conexão da Agenda e compromissos | 3.649 | 412.712–439.136 |
| Ficha direta fria | 13–14 → 8 | 1 página de identificação e 4 fontes da Visão. Zero da Agenda, de resumo e de sondagem de edição | 4.016 | 419.568 |
| Casos pela Home com leituras anteriores concluídas | 0 → 2 | Página e resumo. A Agenda em memória é reaproveitada | 1.668 | 0–26.424 |
| Ficha pela linha | 4 → 4 | 4 fontes da Visão, sem leitura de identificação adicional | 1.238 | 6.856 |
| Volta quente à lista | 0 → 4 | Página, resumo, conexão da Agenda e compromissos | 2.112 | 0 |
| Casos frios de Administrador técnico | — → 9 | Página, resumo, duas sondagens de escrita, barreira de cadastro e catálogo de responsáveis. Zero da Agenda | 5.795 | 412.712–439.136 |
| Família fria, zero / um vínculo | — → 2 / 3 | Sessão e página familiar, mais dados do caso quando há vínculo único | 504–886 | 412.712–413.974 |

Em voo, a transição Home → Casos compartilhou **um GET geral e um GET de resumo** no total, com toque em 390 px. Após abandonar a intenção, a sequência da página geral conservou 503, cancelamento e um único 200 ao navegar. Em Casos, filtro e cursor fizeram um GET da página cada e zero do resumo. O total de 25 permaneceu durante o filtro, a paginação e a volta. O teste administrativo confirmou 21 ativos, uma distribuição de 26, e ocultação do total de encaminhamentos na sessão técnica. [Trilha das interações](2631bd1/interacoes.jsonl)

## Agenda, foco e mudança de acesso

Cada prova seletiva usa 300 ms por pedido e acrescenta 1.000 ms à fonte indicada. Os pares são o primeiro quadro com ação e a chegada dos cabeçalhos da fonte auxiliar, medidos desde a abertura.

| Fonte lenta | 390 px | 1440 px |
| --- | ---: | ---: |
| Resumo na Home | 914 / 1.907 ms | 958 / 1.943 ms |
| Resumo em Casos | 972 / 1.957 ms | 995 / 2.000 ms |
| Agenda na Home | 953 / 2.248 ms | 970 / 2.256 ms |
| Agenda em Casos | 930 / 2.229 ms | 949 / 2.239 ms |

- A primeira linha abriu a Ficha com Agenda em voo. Sair de Casos cancelou essa leitura. Um 503 do resumo manteve fila e lista operáveis e a recuperação fez só um GET do resumo. Após 61 s na Home, Casos voltou a ler a página e o resumo e publicou a linha em 341 ms no celular e 340 ms no desktop.
- A revalidação do caso fora da primeira página abriu um GET de sessão e um GET mínimo de vínculo enquanto a ficha permanecia oculta. O 200 permitiu reexibir a ficha. No 403 a ficha e o caso saíram, mesmo com o término da resposta antiga de Visão. No 401 do vínculo houve retorno à entrada. Em outro ensaio, o 401 da sessão cancelou resumo e página geral pendentes. A Família com zero ou um vínculo nunca pediu as rotas da equipe.
- Na gaveta móvel, Enter nos acionadores superior e inferior abriu o mesmo diálogo e Escape devolveu foco visível ao acionador correto. O ensaio de teclado aconteceu depois das capturas principais. [Equipe](2631bd1/capturas/gaveta-profissional-390.jpg) · [Família](2631bd1/capturas/gaveta-familia-390.jpg)

### Retorno em Casos

Na volta pela linha da tabela, busca, filtro e página 2 foram preservados. O foco voltou à linha e a rolagem não mudou de 2.483 px no celular e 1.143 px no desktop.

O ensaio do atalho de atenção usou **Com pendência em aberto**, página 2 e busca **Prova 7**. Conferiu que o atalho e o motivo na tabela levam à mesma seção de Pendências. Voltou por toque ou clique, com Agenda e resumo atrasados. O foco reapareceu no atalho durante a espera e o ajuste de posição aconteceu após os painéis completarem.

| Viewport | Scroll antes → em espera → após | Posição do atalho antes → após |
| --- | ---: | --- |
| 390 × 844 | 606 → 490 → 606 px | (33, 458) → (33, 458) px |
| 1440 × 900 | 0 → 0 → 0 px | (1.103, 666) → (1.103, 666) px |

[Casos profissional no desktop](2631bd1/capturas/casos-profissional-1440.jpg) · [Casos administrativo no celular](2631bd1/capturas/casos-administrador-390.jpg) · [Atalho desktop antes](2631bd1/capturas/atencao-antes-1440.jpg) · [Atalho desktop depois](2631bd1/capturas/atencao-depois-1440.jpg)

## Execução

O build, a matriz de 78 contextos e 154 fases, as 35 interações e as seis jornadas manuais terminaram com **código 0**. A rodada preliminar recebeu 143 perto de cinco minutos, depois de gravar a última fase, o que indica interrupção pelo limite da sessão de comandos. Nesta rodada, o mesmo processo de matriz rodou em uma sessão Linux separada e devolveu 0 após **307 s**, incluindo os 61 s de espera da volta expirada. O ensaio de sessão lenta agora exige que os GETs protegidos aguardem o perfil confirmado. [Ambientes e rastros](2631bd1/)

A [prova manual](roteiro-manual.md) usa dados fictícios por HTTP em loopback. No terminal da demonstração, `revogar-vinculo` remove o caso da página 2 e `expirar-sessao` simula o 401. [Sequência por perfil e largura](2631bd1/manual.json) · [Autorização conectada em servidor e banco locais](../autorizacao-integrada/README.md)

### Smoke em 5a8a616

Build e jornada rápida, ambos com código 0, em dois contextos e oito fases. O percurso Home → Casos → Ficha → retorno manteve **8 / 2 / 4 / 4** pedidos de API em 390 e 1440 px, com **4.291 / 1.668 / 1.238 / 2.112 bytes**. A volta preservou busca, página, foco e rolagem. As oito capturas do smoke foram idênticas byte a byte às mesmas etapas e viewports de 2631bd1. Este smoke não atravessou a virada da semana. [Ambiente do smoke](5a8a616/ambiente.json) · [Jornada e chamadas](5a8a616/medicoes.jsonl)

Para repetir, use os comandos da matriz na [seção Reprodução](d7ba4ee/README.md#reprodução), com Node 22, a trava da VM e o diretório temporário no checkout. Gere os painéis depois de concluir a matriz e as interações do mesmo SHA.

```sh
python3 docs/auditoria-visual-2026-12/evidencias-fatia-1/revisao-visual/montar-paineis.py \
  "$prova" "$originais" "$prova/paineis"
```
