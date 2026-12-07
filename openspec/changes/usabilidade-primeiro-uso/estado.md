# Estado — usabilidade-primeiro-uso

Item Orca 34 do relatório de primeiro uso. Base da avaliação em `8160a179` e PR sincronizado com `ba220f2a`. A frente paralela do tour segue separada. A autorização existente permanece como contrato.

## PR #297

A implementação cobre o catálogo com as 27 dicas e as superfícies sob esta frente. O formulário do Diário usa a data civil de São Paulo, mostra o erro por campo e foca o primeiro erro. O relatório usa a referência do servidor para o mês fechado anterior. O acesso familiar reutiliza os campos autorizados e só executa o encerramento após motivo e confirmação. Quando uma conta antiga não traz nome ou e-mail ao contrato, o cartão indica que a identificação está ausente.

### Evidência e pendências

- `pnpm exec openspec validate usabilidade-primeiro-uso --strict` passou.
- `pnpm run verificar:rapido` passou antes das últimas adequações de provas. As provas Playwright do Diário passaram a 320, 390 e 1440 px e o comparativo antes/depois foi produzido na mesma fixture. [Capturas](../../../docs/auditoria-visual-2026-12/evidencias-usabilidade-34/README.md)
- A revisão local de padrões e aderência conferiu o diff com a base `8160a179` e o relatório. As mutações ainda usam as mesmas rotas e provas de sessão. A revisão por outros agentes foi dispensada pela ordem de execução individual.
- Em 06/12 a coordenação liberou Visão (PRs #286 e #290 já integrados) e a Lista, cuja frente em paralelo ainda cobre o banco e a Edge. A Visão e a Lista exibem a frequência a combinar e as dicas de frequência e cadastro incompleto. A busca da Lista distingue o recorte da página de todos os casos disponíveis. Integração feita neste PR sobre `ba220f2a`.
- Pedido adicional do dono incorporado. Rótulos visíveis e exemplos fictícios esmaecidos nos campos deste recorte. O gatilho de ajuda entra na mesma linha quando há espaço e os campos sem dica mantêm a sua estrutura.
- `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/acesso-familia-conta.sh` retornou `ORCA27_E2E_OK`, com listagem nominal, vínculo pela Administradora, negativas para Família, CM de outro caso e conta sem sessão, encerramento pelo CM responsável e remoção do caso da conta familiar. Capturas 390/1440 guardadas.
- A rodada focal com Diário, Pendências e Cadastro passou 20/20 no Chromium. Os testes de Financeiro e Seu dia passaram 44/44 no Vitest. O gate inspeciona a versão com a Visão e a Lista integradas.
- A rechecagem de Lista, Visão, busca, Pendências e Ficha passou 113/113 no Vitest.
- Bancada local: `verificar:banco --todos` teve 174/180 aprovadas, uma falha esperada, cinco falhas nos ensaios `*_producao` e três suítes puladas por dependência da stack ou do Deno. A bancada disputa o contêiner fixo `ffcm-ensaio-producao`, e um cliente recebeu conexão recusada em localhost:5432. A coordenação assumiu a correção em outra frente e autorizou usar a CI como prova de banco neste PR de apresentação.
- Próximo passo: selar o HEAD, tirar de draft com `scripts/pr-pronto.sh` e conferir os jobs `verificar-ativacao` e `verificar-banco` na CI.
- A escala de corpo/metadados foi alinhada ao Design System. O contrato visual passou 26/26 após atualizar os valores esperados. O build, as provas de CSP/Trusted Types, PWA, configuração, migrations e ambiente passaram na retomada das etapas após o Vitest. A validação dos erros de Configuração passou 10/10 na prova focal.
- A primeira passagem ampla de Chromium identificou pontos de adaptação a 320 px, a nova largura da marca da Visão e asserções que ainda esperavam a fonte e o exemplo de data anteriores. As correções entram na nova leitura do HEAD.
- Conferência final de vocabulário alinhou também os retornos de Agenda, Cadastro, Diário, Plano, Rede, Tarefas, Lista e Equipe às expressões da interface.
- No Chromium, a entrada passou em 320 × 568 px. O diagnóstico de Meu turno mediu 303 px de conteúdo em um painel de 288 px: os campos nativos de data e hora ultrapassavam a grade. A prova de Meu turno e Escala passou a 320 px após permitir o encolhimento do campo e reduzir os recuos na consulta em telas estreitas. A coordenação liberou os diagnósticos focais em uma porta efêmera com um worker. O servidor encerrou e a porta foi liberada. A fila normal segue para o selo.
- O Vitest do HEAD anterior passou 1052/1053, com timeout de 5 s no cenário integrado do Plano. A prova focal completa do arquivo passou 5/5 após ajustar o limite do cenário de integração a 15 s, mantendo suas asserções.
