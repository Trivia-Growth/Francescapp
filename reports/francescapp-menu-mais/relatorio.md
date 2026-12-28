# Menu Mais e atalhos da ficha

Item 174 do LittleDev. Branch local `codex/menu-mais-174` em `/home/lucas/worktrees/menu-mais-174`. A base conferida em `origin/main` é `d3ed5e982f941ffa949b842279273999b958f4c6`.

## Diff para a revisão estática

```sh
git -C /home/lucas/worktrees/menu-mais-174 diff d3ed5e98..codex/menu-mais-174
git -C /home/lucas/worktrees/menu-mais-174 diff --check d3ed5e98..codex/menu-mais-174
```

A interface segue o protótipo v2 aprovado. “Configuração do caso” aparece primeiro quando há alguma seção correspondente no acesso vigente. Abre a configuração atual, quando houver, ou a primeira da lista Cadastro, Equipe com acesso, Acesso da família e Complexidade e responsável. A lateral aparece somente nessas seções. No celular, ela vira um seletor recolhível. Grupos no menu abrem um de cada vez. A ficha mede a largura útil e mantém em “Mais › Seções da ficha” as abas que não cabem. O botão permanece com o texto “Mais” e indica visualmente quando a seção ativa está no menu ou na configuração.

O diff de produto abrange `web/ficha.tsx`, seu CSS e o texto do manual. Os testes reutilizam as rotas e fixtures da ficha. A superfície de família segue o caminho anterior no componente. A Visão no commit `56b253a6` altera quatro arquivos próprios, sem interseção de caminhos com este diff. A composição visual dos dois deltas ainda depende de prova.

## Causa identificada na correção anterior

O commit `40d579adc27d8728404db027ddab046990dd8e17` identifica que, no WebKit, o foco pode sair do resumo de “Mais” durante a sequência do gesto e o `onBlur` recolhe o menu antes de o botão receber o clique. O contêiner do menu recebe `tabIndex={-1}` para oferecer um destino de foco interno sem criar uma parada de Tab. A v2 preserva esse ajuste e reaproveita a ideia da regressão anterior, fazendo o mesmo clique ou toque a partir do painel Tarefas. O ensaio anterior fica preservado em sua worktree. A reprodução nesta worktree aguarda a prova abaixo.

## Roteiro da prova de navegador

Somente Vite local e fixtures fictícias do repositório. Rodar com a vaga liberada sob `scripts/local/com-trava.sh ffcm-testes`, um trabalhador. O arquivo `scripts/prova-celular/ficha-primitivas.pw.ts` contém os casos.

- **Tarefas → Rede a 1440 e 390, na base e no commit.** O teste confirma que Tarefas está efetivamente montada, abre “Mais” por clique a 1440 e toque a 390 e ativa Rede de cuidado uma vez. Na v2, expande “Saúde e contexto” pelo mesmo gesto. O resultado exige hash de Rede, conteúdo pronto de Rede e painel com o nome acessível correto, “Mais” fechado e foco no painel. Na base, a falha esperada no WebKit é um menu que recolhe antes de selecionar Rede. O Chromium fornece a comparação pelo mesmo caminho. Erro de preparação, falta de permissão na fixture ou falha em localizar controles não serve como reprodução.
- **Matriz corrigida em Chromium e WebKit, a 390 e 1440.** Um caso de administradora e um de profissional que só atua no caso em cada largura. Cada destino permitido é clicado a partir de Tarefas. Em cada nível, a prova usa os controles visíveis e exige o hash exato, o painel correspondente com nome acessível e um marcador visível de conteúdo pronto, o estado ativo, um único controle por seção e o menu fechado. Inclui os destinos de configuração, as abas diretas e recolhidas, e o próprio destino Tarefas. No perfil profissional, exige ausência dos controles restritos e recusa da abertura de cada seção restrita pelo hash. A passagem pela Carteira verifica Voltar, retorno de foco na linha e Avançar para Tarefas. A asserção de largura verifica ausência de rolagem horizontal da página.
- **Teclado, painel de configuração e família.** Os focais existentes foram adaptados ao novo caminho. O teste por teclado confere entrada no menu por Enter, primeiro controle por Tab, Esc com foco de volta em “Mais” e foco do painel após selecionar Rede. As provas de família preservam as abas e a proteção dos endereços restritos. Os testes da ficha em jsdom cobrem a abertura da configuração permitida, a exclusividade dos grupos e o retorno de foco. As provas em navegador cobrem CSS, hit testing e comportamento nativo de foco, que jsdom não modela.

### Preparação do WebKit

A instalação única de `pnpm exec playwright install webkit` baixou WebKit 27.2 (revisão 2388) para `~/.cache/ms-playwright`. A validação do host apontou `libevent-2.1-7t64`, `libavif16` e `libmanette-0.2-0` ausentes. A coordenação preparou uma cópia isolada em `/tmp/ffcm-174-webkit.nZ6HPs` com as bibliotecas e confirmou um smoke de renderização e clique. A prova da ficha segue pendente. O comando preparado passa os caminhos de binários e bibliotecas somente ao WebKit, e usa o cache padrão para o Chromium.

## Verificação focal

- Biome focal sob `scripts/local/com-vez-js.sh` nos arquivos de código e testes alterados, saída 0.
- `scripts/local/com-vez-js.sh pnpm run typecheck:web`, saída 0. A imagem forneceu Node 24.22.3 e o manifesto declara Node 22.
- Uma rodada sequencial com o timeout padrão concluiu 57/57 antes da ampliação da prova do cabeçalho. Com os dois casos extras, o arquivo da ficha passou 38/38 isolado. Na rodada integrada seguinte, houve 58/59, com timeout de 5 s no primeiro teste da ficha integrada. A reexecução sequencial com `--testTimeout=15000` passou 59/59 em `web/ficha-paciente.test.ts`, `web/ficha-integrada.test.ts`, `web/ficha-familia-diario.test.ts` e `web/manual-uso.test.tsx`. O timeout do repositório segue igual.

- `pnpm exec playwright test scripts/prova-celular/ficha-primitivas.pw.ts --list` coletou 16 casos, sem executar o navegador.

## Correções após a revisão de `d8a1b985`

- A referência do observador agora aponta para a faixa da ficha. Ao reduzir a largura, se a aba focada tiver de sair da faixa, “Mais” recebe o foco sem rolar a página, abrir o menu ou mudar de seção. O teste focal demonstrou primeiro a aba recolhida com foco no corpo da página e passou após a correção. A prova de navegador acrescenta a transição 1440 → 390 e exige que “Mais” continue operável pelo teclado.
- A matriz e a regressão exigem conteúdo pronto dos módulos reais, com respostas fictícias explícitas para as leituras, hash, painel rotulado e seleção. Um painel vazio, ocupado ou em falha de montagem não satisfaz o teste.
- O roteiro da janela usa um trabalhador sob a mesma vaga para comparar Tarefas → Rede na base e no candidato em WebKit e registrar a sequência de foco e gesto. Depois executa a matriz nos dois motores. A reprodução por gesto e a prova visual seguem pendentes da nova revisão e da liberação da janela. A coleta do Playwright encontrou 17 casos sem abrir navegador.
- A rodada posterior à correção passou 57/57 em `web/ficha-paciente.test.ts`, `web/ficha-integrada.test.ts` e `web/ficha-familia-diario.test.ts` sob o semáforo, com `--no-file-parallelism --testTimeout=15000`. O Biome focal e o `git diff --check` também passaram.

## Fixture de Execução e relatórios após a revisão de `36fc5dbf`

O dublê agora responde ao POST de reconciliação do caso fictício com a época inicial e sem recibo pendente. Essa resposta precede a leitura do catálogo e permite que o módulo emita “Catálogo consultado”. Os 66 focais da ficha e de `web/turno-execucao.test.ts` passaram sob o semáforo com `--no-file-parallelism --testTimeout=15000`. Biome e `git diff --check` passaram e o Playwright coletou 17 casos, sem abrir navegador. A matriz em navegador ainda aguarda liberação.

## Resultado da janela de navegador no slot 3

Em 28/12/2026, a janela da composição testou `34e7501d9ef46bfc8886d5fcd3b0a6e7e7832092` sobre `d3ed5e98`. A composição preserva `c29e9592` e aplica o delta da Visão de `56b253a6` e `b7c73121`. A execução usou um trabalhador, dados fictícios e Vite local. Nenhuma prova foi repetida.

```sh
exec 8>>"${XDG_RUNTIME_DIR:-/tmp}/ffcm-testes-3.lock"
flock -n 8
. scripts/local/memoria-local.sh
memoria_ok
FFCM_TRAVA_DETIDA_TESTES=1 FFCM_TESTES_SLOT=3 scripts/local/com-trava.sh testes \
  bash /tmp/ffcm-menu-mais-174-provar.4hNaHh.sh \
  34e7501d9ef46bfc8886d5fcd3b0a6e7e7832092 \
  'mantém a ficha administrativa sem os trechos da Anamnese recusada|aproxima o primeiro prazo das pendências e permite ir e voltar'
```

| Etapa | Passaram | Falharam |
| --- | ---: | ---: |
| Base WebKit 27.2, Tarefas → Rede | 2 | 0 |
| Composição Chromium | 11 | 4 |
| Composição WebKit 27.2 | 11 | 4 |

A abertura de Rede de cuidado a partir de Tarefas passou por clique a 1440 e por toque a 390 em ambos os motores no candidato. Na base WebKit, as duas ações também passaram. Nos eventos registrados, o foco do resumo foi diretamente para `ficha-aba-rede` antes do clique e “Mais” continuou aberto até selecionar o destino. A comparação confirma que os gestos funcionaram neste host e não reproduz o fechamento prematuro relatado. A causa identificada em `40d579ad` continua sem reprodução independente nesta janela.

Passaram também o foco em “Mais” ao redimensionar de 1440 para 390, a sequência de teclado e Esc nas duas larguras, a recusa do Cadastro para a família e os cinco cenários selecionados da Visão. Estes incluem a Administradora abrir Tarefas pelas abas ou pelo menu e os próximos passos por perfil.

As oito falhas da matriz ocorreram em Pendências para os dois perfis, as duas larguras e os dois motores. O hash de Pendências abriu e o painel mostrou o conteúdo pronto “Falta combinar a frequência de atualização do caso.”, correspondente ao estado fictício `informacao_insuficiente`. O teste aguardava “Nenhuma pendência neste caso.”, que corresponde a outro estado. Os destinos posteriores, a matriz de recusa de acesso por perfil e o histórico dessa matriz ficaram sem verificação nesta execução.

Os JSONs, logs de foco, contextos e traces estão na worktree sob `test-results/menu-mais-174.6YlEKk/`. A execução saiu com código 1. Os arquivos de produto voltaram ao SHA da composição e a cópia isolada do WebKit em `/tmp/ffcm-174-webkit.nZ6HPs` foi removida ao fim.

## Preparação da próxima janela única

O marcador da matriz para Pendências agora é “Falta combinar a frequência de atualização do caso.”, que corresponde à resposta fictícia `informacao_insuficiente` observada nos oito contextos de erro. O código de produto da composição anterior permanece igual. Cada destino permitido ou negado, a volta para Tarefas e a passagem pelo histórico usam uma página e um documento novos por etapa. Os passos seguintes executam mesmo quando há uma falha intermediária, e o resultado final exige a lista de falhas vazia.

A comparação mantém os dois gestos naturais. Acrescenta um controle causal a 1440 em que a prova transfere o foco de forma controlada entre pressionar e soltar o botão do mouse. A base precisa registrar foco no painel de Tarefas, menu fechado, nenhum clique confiável entregue a Rede e hash ainda em Tarefas. O candidato precisa registrar foco no ancestral do menu, menu aberto até soltar o mouse, clique confiável entregue ao botão e navegação para Rede com fechamento e foco de painel. O relatório Playwright anexa o estado registrado. Essa prova isola o efeito da transferência de foco, enquanto os dois gestos naturais mostram o comportamento observado do navegador sem intervenção.

Após liberar uma única vaga, o mesmo roteiro local `/tmp/ffcm-menu-mais-174-provar.4hNaHh.sh` espera o SHA aprovado e o diretório da nova cópia isolada em `FFCM_174_WEBKIT_ISOLADO`. Na mesma execução, compara os três casos do WebKit na base, valida a assinatura da falha no controle causal, testa o candidato em Chromium e WebKit a 390 e 1440 e roda o filtro da Visão registrado acima. A cópia da janela anterior foi removida. Nenhum navegador foi aberto para preparar este commit.

Biome e `git diff --check` passaram. Os 66 focais da ficha e Execução passaram sob o semáforo. A coleta estática do Playwright encontrou 33 casos nos dois arquivos, 19 da ficha e 14 da Visão.

A revisão de isolamento retirou o timeout do invólucro da etapa. A matriz aguarda os prazos próprios de navegação, ações e asserções e fecha a página no `finally`, antes de criar a seguinte. O controle com falha fictícia abre “Mais”, injeta um erro e exige que a página anterior esteja fechada, que a próxima abra no mesmo hash com o menu recolhido, que Rede abra corretamente e que o erro inicial permaneça no agregado. O roteiro exige o filtro da Visão e inclui esse controle ao executar o candidato nos dois navegadores, sob a mesma admissão da comparação com a base. A cópia preparada em `/tmp/ffcm-174-webkit.wReqCa` foi preservada.

## Resultado da janela da matriz isolada

A composição testada foi `76499caffb3e3c580cac9780c9605be4fa3b6ac2`. O slot 3 foi reservado uma vez, com um trabalhador, Vite local e dados fictícios. A janela executou base, Chromium, WebKit, Visão e controle de isolamento, sem retry.

```sh
exec 8>>"${XDG_RUNTIME_DIR:-/tmp}/ffcm-testes-3.lock"
flock -n 8
. scripts/local/memoria-local.sh
memoria_ok
FFCM_174_WEBKIT_ISOLADO=/tmp/ffcm-174-webkit.wReqCa \
  FFCM_TRAVA_DETIDA_TESTES=1 FFCM_TESTES_SLOT=3 \
  scripts/local/com-trava.sh testes bash /tmp/ffcm-menu-mais-174-provar.4hNaHh.sh \
  76499caffb3e3c580cac9780c9605be4fa3b6ac2 \
  'mantém a ficha administrativa sem os trechos da Anamnese recusada|aproxima o primeiro prazo das pendências e permite ir e voltar'
```

### Gestos naturais

A abertura de Rede a partir de Tarefas passou por clique a 1440 e toque a 390 na base WebKit e no candidato em Chromium e WebKit. Na base, nestes gestos o foco do resumo foi ao botão de Rede antes do clique e permaneceu dentro de “Mais”. O fechamento prematuro não se reproduziu naturalmente neste host.

### Controle causal com transferência de foco durante o clique

Na base WebKit, o foco caiu no painel de Tarefas, “Mais” fechou antes de soltar o botão do mouse, Rede não recebeu clique confiável e o hash continuou em Tarefas. No candidato, nos dois motores, o ancestral dentro de “Mais” recebeu o foco, o menu ficou aberto durante o gesto, Rede recebeu o clique confiável e o hash passou a Rede. O painel correto abriu, recebeu foco e o menu fechou após a escolha. O estado registrado nos três anexos `foco-e-clique-em-rede` distingue essa prova causal do teste de gesto natural.

### Matriz e Visão

Cada navegador aprovou 13 de 17 casos do candidato. Passaram o controle de isolamento com falha injetada, os dois gestos naturais, o controle causal, o retorno de foco ao redimensionar, os dois cenários por teclado, a recusa de Cadastro para família e os cinco casos da Visão. As quatro matrizes de cada navegador correram até o fim e agregaram os erros abaixo. Pendências passou.

- **Orientações, nos dois perfis e nas duas larguras.** A seção aberta mostrou “Nenhuma orientação registrada nesta prévia.”, mas a expectativa pedia “Nenhuma orientação registrada.”.
- **Sete endereços restritos do profissional, nas duas larguras.** Com Tarefas já aberta, o app preservou essa seção e restaurou seu hash ao recusar o destino. A asserção esperava a Visão, que corresponde à abertura inicial por endereço. A comparação parou no hash de cada recusa antes das asserções seguintes.

O resultado do launcher foi 1 pelas matrizes. JSONs, logs de foco, anexos e traces estão em `test-results/menu-mais-174.GFRCpB/`. A cópia isolada `/tmp/ffcm-174-webkit.wReqCa` foi removida após o encerramento do runner.

## Aviso da recusa de Complexidade e responsável

Os oito traces da janela confirmaram que Orientações carregou a mensagem “Nenhuma orientação registrada nesta prévia.”. Nos quatro cenários do perfil profissional, as sete recusas restauraram o hash de Tarefas. Seis mostraram o aviso esperado. A tentativa de abrir `gestao-caso` manteve Tarefas, mas ficou silenciosa nos dois motores e nas duas larguras.

A correção registra `gestao-caso` como seção conhecida em `web/ficha-paciente.ts`, o que habilita o aviso já usado pelas outras recusas. O fluxo continua escolhendo as seções conforme o acesso vigente. A auditoria dos 25 IDs literais montados em `secoesDaFicha` encontrou apenas `gestao-caso` ausente da lista. As rotas geradas do cadastro guiado já são reconhecidas por `secaoDoCadastroGuiado`; o ID de objetivo retornado dentro da seção de contexto identifica um registro e não é uma seção da ficha.

A regressão de integração abre Tarefas como profissional que só atua no caso, tenta o hash de Complexidade e responsável e exige o aviso, o retorno ao hash de Tarefas, a tarefa ainda em tela e a ausência do controle restrito. Em `0e59550a`, o comando focal falhou somente no aviso vazio. A matriz passou a verificar o texto real de Orientações e a exigir Tarefas, aviso e ausência do controle vedado após cada recusa.

No candidato, 67/67 focais passaram em `web/ficha-paciente.test.ts`, `web/ficha-integrada.test.ts`, `web/ficha-familia-diario.test.ts` e `web/turno-execucao.test.ts`, sob o semáforo com `--no-file-parallelism --testTimeout=15000`. Biome nos três arquivos de código alterados, `pnpm run typecheck:web` sob o semáforo e `git diff --check` passaram. O Playwright coletou os quatro cenários da matriz com `--list`. Nenhum navegador foi aberto.

## Classificação do gate amplo e adaptação dos testes

O `verificar:pr` de `f15aacc7` encontrou duas falhas Vitest e três Playwright. Os testes abaixo foram ajustados dentro do item 174. O código de produto segue igual ao SHA da janela já aprovada.

| Falha | Relação com a base e a composição | Prova preservada |
| --- | --- | --- |
| Cadastro sem rota de edição disponível | O teste procurava `ficha-aba-cadastro` na Visão. A seção existia no DOM da faixa antiga. A v2 só a monta após entrar em Configuração do caso. O caso passou em `d3ed5e98`. | A ação Configuração do caso abre Cadastro, que informa a indisponibilidade, e nenhum GET de paciente é feito. |
| Cadastro para administradora autorizada | O caso também passou em `d3ed5e98`. A v2 usa a entrada Configuração do caso e a lateral. A Visão não altera o controle de leitura dessa seção. | Com capacidade e rota disponíveis, abre Cadastro e mostra os contatos. O teste preserva também a recusa do perfil profissional. |
| Teclado e Anamnese a 320 px | Na base, todas as abas primárias ficam no DOM da faixa rolável. As regras responsivas da v2 em `web/ficha.tsx` recolhem a Anamnese se faltar espaço. O trace da composição contém somente Visão do caso na faixa a 320. | Testa a seta na faixa e acessa Anamnese por teclado pelo controle que o layout apresentou. Confere seleção, hash, painel rotulado, fechamento de Mais e foco ao voltar. |
| Busca e Plano a 390 px | A base usava `aria-selected`. O teste da v2 inferia o atributo pelo viewport. No trace Plano cabe nessa ficha, portanto é uma aba com `aria-selected=true`. O painel da Visão não decide essa distribuição. | Confere a seleção pelo papel do controle renderizado e mantém as asserções de rascunho, histórico e foco no título durante o carregamento. |
| Saída pelo Diário com BFF desligado | O teste de revalidação do Plano já usava a aba Diário na base e manteve o seletor na composição. A v2 pode recolher Diário a 390. O variante BFF ligado, a 1440, passou. A alteração da Visão pode afetar as consultas desse cenário, mas a falha observada ocorre antes delas, na tentativa de sair pelo Diário. | Usa o controle que a ficha oferece para Diário e Visão, verifica os dois hashes e conserva os controles de falha, recuperação, recusa e contagem das leituras do Plano. |

A cópia isolada da base, montada com `git archive d3ed5e98`, tem os fontes da base em `/home/lucas/worktrees/menu-mais-174-base-cadastro.8cZapT` e reaproveita os binários instalados. Sob `com-vez-js.sh`, o Vitest focal da base registrou 2/2 e deixou o perfil profissional fora do filtro. No candidato ajustado, o arquivo completo registrou 3/3. Biome e `git diff --check` passaram. Os logs estão em `test-results/menu-mais-174.JWLafm/vitest-cadastro-base.log` e `test-results/menu-mais-174.JWLafm/vitest-cadastro-candidato.log`. A avaliação da base Playwright acima é estática e aguarda confirmação em navegador.

### Comparação pendente

A janela mínima usa um Chromium, um trabalhador e o slot 3 para rodar somente os três cenários da tabela, primeiro com os testes originais da base e depois com o candidato. O filtro fixa os títulos e as larguras de 320 e 390. O roteiro local `/tmp/ffcm-menu-mais-174-cinco.DRv4RU.sh` exige o SHA limpo, registra os dois resultados e, se estiverem verdes, executa `pnpm run verificar:pr` no candidato sob a mesma trava. Nenhum navegador foi aberto para preparar a comparação.

Previsão para a comparação focal em condições semelhantes à última janela: cerca de 1 a 2 minutos, com até 3 minutos se houver partida fria ou timeout. O gate de PR anterior levou cerca de 25 minutos, dos quais 23 foram a suíte completa Playwright. A sequência com selo precisa de cerca de 26 a 30 minutos de vaga em condições semelhantes. Uma falha de base interrompe a progressão ao gate e fica registrada para revisão. Nenhum push foi feito.
