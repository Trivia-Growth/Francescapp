# Agenda e Financeiro · prova 4.2

Prova do build de produção de `66109f0d` com API fictícia no Chromium a 390 × 844 e 1440 × 900. Para o Financeiro, o mesmo roteiro passou no build do [draft #203](https://github.com/Trivia-Growth/Francescapp/pull/203), HEAD `47cf032f` (que altera somente documentação em relação ao código capturado no #203). A frente 4.2 reaproveita a composição e a retomada já feitas no #203. O diff da frente contém provas e evidências.

## Comparativos

| Superfície | 390 px | 1440 px |
|---|---|---|
| Prévia da Agenda em Seu dia | [R9 × build](agenda-comparativo-390.webp) | [R8 × build](agenda-comparativo-1440.webp) |
| Agenda individual após revogação de edição | [Captura](agenda-somente-consulta-390.webp) | [Captura](agenda-somente-consulta-1440.webp) |
| Financeiro do #203 com valor confirmado pelo dublê | [R9 × build](financeiro-comparativo-390.webp) | [R4 × build](financeiro-comparativo-1440.webp) |

R8 e o recorte da Home em R9 dão a posição de Próximos compromissos. No build, o painel mantém a data curta e o título do compromisso. Em tela larga, divide a faixa com a fila de atenção e a lista de casos. Em 390 px, a fila de atenção precede o painel, como previsto no design para a primeira ação móvel. O atalho **Abrir agenda** continua na primeira dobra. A barra móvel agrupa o comando em **Mais** quando a Carteira tem prévia confirmada. O caminho some no menu da rota Como funciona. A captura estendida preserva a barra fixa em sua posição no viewport inicial.

Financeiro usa os módulos de coleção de R4/R9 como gabarito de composição, pois os originais não têm uma tela dedicada. O #203 agrupa título, contexto e abas, põe consulta e registro lado a lado em 1440 px e empilha os cartões em 390 px. A quantia e a vigência aparecem juntas no resultado. As capturas conferiram Cormorant Garamond e DM Sans carregadas e zero transbordamento horizontal do documento. Os originais usam dados e conteúdo institucional diferentes. A Agenda individual se refere à própria conta Google, sem projetar compromissos de uma agenda institucional compartilhada.

## Rede e estados

| Entrada ou ação | Total HTTP¹ | Agenda | Resultado |
|---|---:|---:|---|
| Carteira direta, nos três atrasos | 7 | 2 | `GET conexao` → `GET compromissos`, consumidos na prévia |
| Seu dia direto | 8 | 2 | Mesma sequência. A fila fica acionável com o GET de compromissos retido |
| Como funciona direto | 4 | 0 | Tela de ajuda abriu e a rota de regras respondeu |
| Seu dia → Como funciona | 1 | 0 | Nenhuma leitura de Agenda depois da saída |
| Ficha de Pendências direta | 6 | 0 | Caso fictício autorizado disponível |
| Carteira, falha e recuperação | 6 | 4 | A lista fica visível durante o 503. Conexão 200, compromissos 503, conexão 200, compromissos 200 |
| Agenda individual | 9 | 9 | Consulta própria, um POST de alteração confirmado pelo dublê e releitura. Os POSTs de vínculos e realização são consultas em lote |
| Agenda individual reaberta após revogação | 12 | 7 | `GET pendencia` 403. Compromisso permanece, ação Alterar some e nenhum POST de edição sai |
| Financeiro direto, falha e recuperação | 5 | 0 | Sondagem da audiência, consulta por ação explícita, erro 503 recuperável e valor/validade legíveis |
| Revogação financeira e retorno | 7 | 2 | Área e valor retirados. A Carteira volta e consome sua própria prévia. A Ficha permanece acessível |

¹ Métodos e estados das requisições da aplicação, sem arquivos estáticos. Os totais acima são do build da main. [Rede da main](rede.json) · [Rede do Financeiro no #203](rede-financeiro-203.json)

Não houve leitura de Agenda sem consumidor nas rotas observadas. O GET da conexão que reaparece ao abrir Minha agenda faz parte da verificação do painel detalhado. O detalhe consulta período próprio e o estado das operações antes de permitir editar. O Financeiro pode acabar na Carteira quando a audiência é negada, portanto as duas chamadas detectadas nesse percurso vêm da Carteira. A medição mantém o carregamento atual e a revalidação.

## Latência controlada da Carteira

Uma abertura fria por combinação. Tempos em ms desde o início da navegação, arredondados. Moldura e ação são os instantes em que o navegador observou o título e o primeiro link visíveis. A diferença da última coluna usa o fim da primeira resposta de lista. A medição não isola o tempo de pintura do componente do agendamento do Chromium.

| Largura | Atraso por resposta | Primeira pintura | Resposta da sessão | Moldura | Ação | Lista → ação | Mudança de layout² |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 390 | 0 | 160 | 329 | 443 | 456 | 42 | 0,000 |
| 390 | 300 | 108 | 550 | 626 | 940 | 28 | 0,333 |
| 390 | 1.200 | 108 | 1.467 | 1.547 | 2.763 | 29 | 0,682 |
| 1440 | 0 | 104 | 259 | 350 | 386 | 38 | 0,340 |
| 1440 | 300 | 100 | 540 | 618 | 929 | 26 | 0,336 |
| 1440 | 1.200 | 108 | 1.444 | 1.528 | 2.746 | 30 | 0,336 |

² Soma dos deslocamentos sem interação recente, sem janelas de sessão. Representa a jornada inteira, incluindo as trocas de moldura, e pode diferir do CLS de campo. A moldura com título ficou acima de 400 ms em cinco amostras. A sessão e a carga do módulo antecedem esse título. A prova não mediu o tempo entre clique e feedback visual. A ação da primeira linha apareceu entre 26 e 42 ms após a lista. [Medições sem arredondamento](latencia.json)

## Autorização e limites

- Auth, PostgREST e banco locais, com o build servido na mesma origem e sessão encaminhada à Edge agregadora. A entrada técnica por senha inválida devolveu 401. A senha fictícia válida devolveu 200, abriu Seu dia e emitiu zero pedidos de Agenda. O teste conectado de sessão Google do profissional vigente passou usando identidade fictícia do Supabase local. A pilha foi parada ao final.
- Banco local, quatro suítes com código 0 e ensaio do esquema versionado de produção com código 0. `testar-agenda-google-autorizacao-local.sh` e `testar-agenda-google-privilegios-local.sh` cobrem a Agenda individual. `testar-financeiro-grant-local.sh` e `testar-financeiro-aprovacao-vinculo-producao-local.sh` cobrem audiência, vínculo vigente, outro caso, revogação e acesso direto, com as exceções administrativas previstas no banco. O Chromium prova desmontagem e manutenção da Ficha com respostas controladas.
- A agenda global de e-mail compartilhado consta como fora da V1 nas [tarefas da integração Calendar](../../../openspec/changes/agenda-google-integracao/tasks.md). Consulta, edição e revogação institucional continuam pendentes. A prova de Agenda usa sessão Google fictícia e confirmação editável simulada. A disponibilidade do Google real na origem autorizada continua por confirmar.
- Os pré-requisitos 3.4 e 4.1 seguem nos [PRs #203](https://github.com/Trivia-Growth/Francescapp/pull/203) e [#200](https://github.com/Trivia-Growth/Francescapp/pull/200). O estado 4.2 permanece aberto para o aceite integrado e critérios ainda sem prova.

## Como testar

A checagem após integrar a main `6d938ed4` repetiu o roteiro do build em 390 e 1440 px. As imagens de Seu dia, Carteira e Financeiro coincidiram pixel a pixel com as capturas da validação anterior. Em Minha agenda, a data e a hora variaram com o relógio da fixture. As dez capturas administrativas conservaram as dimensões. A única diferença foi de 35 pixels, em até dois níveis de cor, nos controles de data da Auditoria a 1440 px. Passaram 24 cenários de Administração entre capturas, índice, consumo e primitivas. Os dois cenários opcionais de `administracao-primitivas` ficaram desativados.

Na prova integrada, a Ficha passou de seis para oito pedidos na abertura, incluindo o retrato de equipe e a reconfirmação de vínculo após o 403 do dublê. A Ficha continua sem pedidos de Agenda. Os totais da tabela acima são os da base das pranchas.

Na VM, com Node 22.23.5, Chromium instalado e dados de fixture do repositório:

1. Execute `scripts/local/com-trava.sh testes scripts/local/guarda-local.sh pnpm run build:web`.
2. Execute `scripts/local/com-trava.sh testes scripts/local/guarda-local.sh node scripts/prova-celular/agenda-financeiro.mjs web/dist /tmp/prova-agenda-financeiro`. Para repetir somente Financeiro no #203, passe seu diretório de build e acrescente `financeiro`.
3. Confira a prévia de Agenda da conta profissional fictícia. O dublê confirma uma alteração. Ao reabrir depois do 403 de edição, o compromisso continua visível e Alterar deixa de aparecer.
4. No Financeiro do mesmo perfil fictício, a consulta recupera o erro transitório e mostra R$ 123,45 por turno com vigência de 01/12/2026. Ao retirar a audiência, o link direto não reabre o painel e a Ficha do caso permanece disponível.
5. Execute a prova focal de banco. A negativa de outro caso e de vínculo revogado deve ocorrer no banco, mesmo que a pessoa ainda tenha audiência financeira.

```sh
FFCM_BANCO_PARALELO=1 FFCM_BANCO_SEM_PULO=1 scripts/local/verificar-banco.sh \
  scripts/testar-agenda-google-autorizacao-local.sh \
  scripts/testar-agenda-google-privilegios-local.sh \
  scripts/testar-financeiro-grant-local.sh \
  scripts/testar-financeiro-aprovacao-vinculo-producao-local.sh
```

As quatro suítes passaram em 3, 3, 3 e 40 segundos, respectivamente. O runner chama `scripts/local/base-producao.sh` após as suítes quando há migrations posteriores ao esquema versionado. Nessa execução o ensaio também passou.

Para o login conectado, suba `scripts/local/pilha.sh subir sessao` na pilha local descartável sob `com-trava.sh pilha` e a guarda. Carregue a fixture versionada `scripts/paridade-edge/identidade.sql` e aplique `20261203100000_consulta_sessao_por_pedido.sql` no banco local criado pelo runner. Sirva com `scripts/local/pilha.sh servir api FFCM_AUTH_ATIVADO=true FFCM_AUTH_TECNICA_ATIVADO=true`. Na mesma origem local, execute `node scripts/e2e-conectado/agenda-senha.mjs` sob `com-trava.sh testes` e a guarda. Para a sessão Google fictícia, carregue o ambiente de `scripts/local/pilha-edge-local.sh ambiente` e execute `pnpm exec playwright test --config playwright.e2e-conectado.config.ts sessao.pw.ts -g 'profissional vigente entra'`. Encerre o servidor local e execute `scripts/local/pilha.sh parar`.
