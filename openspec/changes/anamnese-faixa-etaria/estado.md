# Estado — Anamnese por faixa etária

- Base `6d8f1856` da main, checkout exclusivo. Planejamento inicial do item 37.
- Próximo passo: implementar a seleção no fluxo autenticado e provar de forma focal.
- Pilha integrada e gates pesados aguardam janela da coordenação após #335.

- PR draft #337 aberto com a proposta e o roteiro de aceite. Implementação preparada no checkout exclusivo com seção privada e guia. A seleção conserva o roteiro comum e as respostas gravadas e usa as listas etárias configuradas ou as perguntas padrão.
- Verificação rápida passou em lint, typecheck, ambiente e ordem de migrations. Node 24.22.3 nesta rodada, fora da faixa Node 22 do projeto. Os dois arquivos focais passaram com 28 testes, cobrindo virada civil dos 12 e 18, fallback, guia e resposta preexistente. Validação estrita do OpenSpec passou na abertura.
- A verificação rápida e os testes focais antecederam os últimos ajustes pontuais no fallback de cifra e no roteiro conectado. O Biome focado e `git diff --check` passaram após o ajuste.
- Pendente de janela: ensaio da migration sobre a referência local, prova conectada do guia para adulto, D5 e revogação, matriz SQL de acesso e prova do histórico real. Não enviar migration antes de `verificar:banco` e ensaio da referência. Revisões independentes seguem pendentes.
- Após a resposta sobre a janela, a prova focal da operação nativa passou com 10 testes. A asserção nova cobriu entrega apenas da faixa, exceção D5 e descarte após revogação da sessão. O roteiro conectado agora inclui caso sem nascimento, outro caso, retorno adulto e adolescente, duas versões e a preservação do envelope e autoria, privilégio direto ausente, D5 e revogação. Sintaxe Node e Biome conferidos, execução conectada pendente.
- A exibição e o progresso do guia agora selecionam a faixa antes de acrescentar perguntas de seu próprio fallback. A suíte de interface da Anamnese passou novamente com 22 testes.

## Janela local após #335

- HEAD de código ensaiado `d3d15e82787f53a28b3c009c17b30bbe03743f47`. `pnpm run verificar:base-producao` aplicou a migration em esquema descartável e executou 114 arquivos, saída 0. As duas marcas de perfis/transações e grants/atestado da pré-anamnese passaram.
- `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` com o seletor do diff e as suítes de vínculo, auditoria, histórico e configuração passou 5/6 e o ensaio de referência complementar. A sexta foi a falha esperada da cadeia antiga sem superusuário, em 20261124160000. Node 22.23.5.
- `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- sh scripts/e2e-conectado/cadastro-guiado.sh` passou após semear explicitamente o roteiro comum na fixture (diff de teste SHA-256 `c9c34c0cfd3456e974cba4e7c86c5c0d950474fd60e88497770f4354490d246e`). A primeira rodada parou ao procurar o seletor. A segunda confirmou catálogo, faixa adulta e interface do guia, nascimento ausente, faixa adolescente após mudar nascimento fictício, duas versões e preservação do envelope e da autoria original, D5 sem faixa, acesso direto à coluna negado e respostas 403 sem dados para outro caso e após revogação. O Drive foi dublê local.
- Travas de banco e testes, TMPDIR em disco e slot 1 com API local 55421 e borda de teste 55427. Mínimos de memória disponível 7,15 GiB na referência, 7,03 GiB na matriz e 5,82 GiB no guia. Pico amostrado do PSI de I/O ao longo da janela foi 30,25% em avg10, com recuo antes do limite de pressão sustentada. O slot 1 foi liberado e `pnpm run pilha estado` confirmou os três slots livres, sem contêiner ffcmapp em execução.
- Próximo passo no #337: revisão independente e reavaliação dos checks. A ativação está pendente. Nenhuma operação de produção.

## Correções após revisão de 78a40a10

- Parser compartilhado para validar e selecionar, com fallback para padrões em catálogo ativo e vazio explícito preservado. Proveniência etária cifrada nas novas respostas, inclusive pendentes. O guia mantém exigências de campos avulsos e legados. Ajuda administrativa atualizada na Central.
- A prova conectada anterior no HEAD 78a40a10 conferiu o cabeçalho após a troca e a preservação da cifra/autoria da versão 1, sem consultar histórico HTTP. A asserção de D5 conferiu 200 e ausência de faixa, sem comparar a versão devolvida. A nova prova foi preparada para comparar o documento e o cabeçalho de edição, observar opções com o seletor aberto antes e depois da troca, e conferir a completude com uma pergunta antiga pendente. A execução da nova prova aguarda janela.
- Node 22.23.5: 34 testes focais de interface da Anamnese, guia e contrato passaram. Após alinhar o resumo de pendências do passo, passaram novamente os 24 testes da interface. OpenSpec estrito, sintaxe do roteiro, Biome focal e diff limpo. Revisão e prova conectada do novo HEAD pendentes.

## Reverificação e novo delta

- A prova conectada em `59858364` chegou à reabertura após a mudança de faixa e parou na asserção Playwright ambígua, pois o título da pergunta aparecia como legenda e texto visível. Completude e D5 explícita ainda não foram executadas nessa rodada. Slot 1 devolvido, mínimo de memória disponível de 5,51 GiB e pico de PSI de I/O avg10 de 16,53%. Log e monitor locais em `~/.cache/ffcm-pr337-janela/guia-revisao.*`.
- Novo delta: o servidor consulta a versão autorizada e preserva a proveniência anterior, validando sugestões novas pela faixa e pelo catálogo vigente. O resumo do passo usa o mesmo roteiro efetivo do guia, com mínimos. O seletor conectado agora usa o grupo acessível da pergunta. Os 42 testes focais da operação nativa, Anamnese React e guia passaram com Node 22.23.5. Biome focal e diff conferidos. Nova execução conectada e revisão independente pendentes.

## Prova conectada de 87994312 e delta focal do mínimo

- Guia fictício em Node 22.23.5, com Supavisor no slot 1, saiu 0. Confirmou roteiro comum sem nascimento, opções adultas e adolescentes, preservação do registro e da cifra/autoria da versão 1, avanço de 2 para 3 passos com a pergunta adulta antiga ainda pendente, e D5 devolvendo exatamente a versão atual, sem faixa e com edição desabilitada. Confirmou também ausência de SELECT direto da coluna e recusas por outro caso e revogação. Drive dublê local. Log `~/.cache/ffcm-pr337-janela/guia-origem.log`. O log anterior do seletor ambíguo foi preservado.
- Slot 1 de pé em 77 s, API 55421, borda 55427 e temporários em disco. Mínimo de memória disponível de 5,42 GiB e pico amostrado do PSI de I/O avg10 de 21,15%. Ao fim, os três slots estavam livres e não havia contêiner ffcmapp em execução.
- O delta focal unifica o predicado do resumo e do progresso para perguntas do roteiro vigente, inclusive mínimos com resposta sem marca de esperado. A regra dos avulsos fora do mínimo e o resultado do progresso nos cenários conectados anteriores são equivalentes. As regressões de Anamnese e guia passaram com 31 testes no Node 22, incluindo mínimo pendente/respondido com o restante completo. Nenhuma mudança no servidor, SQL, fixture ou contrato neste delta. A prova conectada comprova apenas 87994312; falta reverificar o delta e executar os gates do HEAD final para ativação, sob janela própria.
