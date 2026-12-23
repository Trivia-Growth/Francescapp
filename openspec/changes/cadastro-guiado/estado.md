# Estado — cadastro-guiado

**Atualizado em:** 23/12/2026 · **Branch:** `codex/visao-repasse-inicial` · **Por:** Codex

## Correção após revisão · 4.2

A revisão de `bd174873` identificou que a primeira resposta de atribuição podia chegar depois de mudar a titularidade ou a tarefa. Agora somente uma candidata válida dispara quatro releituras paralelas pelas rotas existentes, independentes da retomada. Conferem titularidade, vínculo, estado da tarefa reservada e a mesma atribuição v1 com acesso e instante inicial. A revisão da sessão, a abertura da ficha, a identidade, o perfil e a seção precisam continuar vigentes. Leituras separadas não oferecem uma fotografia transacional nem atualização contínua.

Com Node 22.23.5 e Deno 2.9.8 disponível, `scripts/local/com-vez-js.sh pnpm exec vitest run web/integracao-visao-acesso.test.ts` passou nos 42 cenários então presentes, incluindo BFF ligado e desligado, espera da confirmação, perda de titularidade com vínculo mantido, conclusão, reatribuição, revogação e outra ficha. O cenário adicional de troca de sessão e conta passou isolado no mesmo comando com `-t 'conta anterior'` (1 executado, 42 fora do filtro). A prova de retorno mede só pedidos posteriores à resposta retida. `pnpm run verificar:rapido`, OpenSpec estrito e `git diff --check` passaram.

Próximo passo é a reconferência pelo mesmo revisor antes de liberar a prova conectada abaixo. Só foram usados dublês nesta correção. A decisão do manual segue aberta.

## Visão do repasse inicial · 4.1

Base `cfd92482`. A Visão relê titularidade, vínculo e tarefa reservada. Só a tarefa aberta consulta os responsáveis em segundo plano. A linha exige a atribuição vigente de versão 1 à própria conta com acesso e instante válido. O tempo é calculado na apresentação. A linha não altera progresso, retomada, resumo clínico ou avisos.

`scripts/local/com-vez-js.sh pnpm exec vitest run web/cadastro-guiado.test.ts web/integracao-visao-acesso.test.ts` passou em 43 testes com dados fictícios, incluindo foco durante a leitura, resposta antiga, recusa isolada, tarefas encerradas, reatribuição e perda de acesso da conta. `pnpm exec openspec validate cadastro-guiado --strict`, `pnpm run verificar:rapido` e `git diff --check` passaram. Provas locais com transporte simulado, sem validação conectada nova.

Próximo passo após revisão independente, em 390×844 e 1440×900, com BFF ligado e desligado, abrir Ana fictícia como CM titular Bia com repasse inicial de duas horas, conferir linha sob o medidor, data acessível, quebra sem rolagem horizontal, motivo e foco clínicos, navegar por teclado e retomar pelo mesmo link. Reabrir após marcar o aviso como lido (linha permanece), reatribuir ou encerrar (linha ausente) e revogar vínculo (acesso negado). Navegador, pilha, banco e ativação ficaram fora desta rodada. Decisão do manual em aberto.

## Histórico de 07/12/2026 · `claude/cadastro-guiado`

## Onde está

Base `16afa6a8` em `origin/main`, com #300. PR [#330](https://github.com/Trivia-Growth/Francescapp/pull/330) em rascunho. A parte clínica usa os módulos da ficha e retoma pela Visão. A identificação administrativa grava o repasse do novo caso quando a Administradora confirma o vínculo.

## Última tarefa concluída

Tarefa 3.1. O roteiro conectado `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- sh scripts/e2e-conectado/cadastro-guiado.sh` confirmou o cadastro por Administradora, a recusa de responsável fora da função CM, o rollback após falha induzida na atribuição e a repetição com um único caso, vínculo e tarefa. O CM titular abriu o guia pela sua tarefa no Seu dia. `pnpm run verificar:banco` confirmou as ACLs do cadastro guiado e as provas de atribuição de #300 no esquema descartável restaurado da referência de produção. A prova confirmou a recusa da Administradora ao guia e do CM a outro caso. Passou pelas oito etapas, gravou um PDF fictício com categoria Termo, audiência de equipe e versão disponível, conferiu a retomada no primeiro passo pendente e, após revogar o vínculo, confirmou tanto a recusa ao guia quanto a retirada da tarefa. O Google Drive foi substituído por dublê de loopback. As duas capturas, 390 e 1440 px, foram inspecionadas e a tela não teve rolagem horizontal.

Vitest de preparação de cadastro (9), progresso (4), integração Visão e acesso (31 na suíte e mais um cenário focal de renovação e troca de titular), Anamnese (18) e edição de documentos (13) têm evidência focal. A revisão encontrou a possibilidade de ocultar o repasse depois de 12 casos. O Seu dia agora prioriza os repasses antes do primeiro recorte de leitura e oferece paginação. O Vitest de tarefas por conta passou com 9 cenários, incluindo um repasse após 13 casos comuns e a navegação pelas páginas. A revisão independente confirmou a correção. OpenSpec passou na validação estrita. `pnpm run verificar:rapido` passou em lint, tipos, ambiente e migrations.

A checagem `FFCM_BANCO_SEM_PULO=1 pnpm run verificar:banco --todos` encerrou com 184 de 185 suítes aprovadas, uma falha esperada da cadeia antiga sem superusuário e ensaio completo da referência. Foram executadas separadamente e passaram as três provas de Deno/Supavisor que o seletor exclui: conexão direta em cluster isolado, conexão transacional no pooler local e regras de atendimento com fixture fictícia.

A rodada conectada após a revisão confirmou recusa sem gravação para cada um dos cinco interruptores do repasse, para CM inativo e para perfis sem alçada. Confirmou leitura do #300 no modo somente leitura, indisponibilidade com a leitura desligada, cadastro e concessão comuns, duas chamadas concorrentes com um único resultado, auditoria consultável por caso e rollback dos eventos. Também confirmou o termo interno, a gravação e releitura do responsável legal, o progresso, a sequência, a retomada e a retirada do guia e da tarefa após a revogação normal com a mesma sessão clínica aberta. As capturas de 390 e 1440 px foram conferidas. No mesmo código, `FFCM_BANCO_PARALELO=1 FFCM_BANCO_SEM_PULO=1 pnpm run verificar:banco` passou. As duas suítes aplicáveis e o ensaio de 102 arquivos passaram, com uma falha esperada da cadeia antiga. A prova do #300 confirmou um repasse dentro do limite de 500 após semear 501 atribuições anteriores.

A prova da reserva do identificador passou pelo mesmo papel que cria tarefas comuns. A inserção usual foi aceita, a combinação reservada foi recusada, e o repasse continuou no resultado com 501 atribuições anteriores. O banco afetado e a prova conectada completa passaram novamente com a nova política.

O teste focal do executor passou nos 21 cenários. O cadastro comum e o guiado preservaram a reconciliação diante de uma indisponibilidade genérica. O código específico do repasse apareceu apenas quando os interruptores impediram a gravação guiada. O banco afetado e a prova conectada completa passaram após ajustar esse retorno.

## Próximo passo

Rever a correção que preserva a reconciliação do cadastro e executar os gates de ativação antes de tirar o PR de rascunho. Revisões independentes de padrões e especificação concluídas com correções de identificação sem prova, Anamnese, troca de titular, sessão renovada e destinos de tarefas.

## Bloqueadores

- A prova conectada foi repetida com sucesso após a paginação. A revisão da coordenação no SHA publicado `37421555` pediu controles de escrita para o repasse, eventos listados na auditoria por caso e proteção contra o limite de 500 atribuições. A coordenação confirmou as correções no SHA `de97aa6e`. A revisão de padrões encontrou complementarmente que uma tarefa comum podia usar a combinação que identifica o repasse. O banco agora reserva essa combinação e protege dados legados com uma verificação prévia. A coordenação aceitou o SHA `66afd49d` após os dois pareceres focais. O Vitest do gate encontrou uma regressão na classificação da indisponibilidade genérica da RPC. A negativa definitiva agora tem código próprio, reservado à criação guiada. O Deploy Preview antigo do Netlify falhou no #330 e também no #318.
- A prova conectada gravou Termo e responsável legal. Percorreu Anamnese, Saúde, Rotina e Síntese sem salvar dados nesses passos. O Google Drive foi substituído por dublê local.

## Decisões vigentes nesta mudança

- Item 37 F2 de 07/12. A Administradora identifica e indica o CM que conduz a parte clínica. Ela informa o prazo, com prioridade média. Consentimento usa a categoria institucional Termo, com audiência interna, e só conta com disponibilidade confirmada.
- Lucas confirmou em 07/12 o acesso no cadastro, com auditoria. O fluxo guiado exige confirmação explícita da concessão para a conta ativa do CM indicado e para o novo caso. O vínculo é gravado antes da tarefa na mesma transação. A indicação administrativa comum continua disponível.
- Continuação em Codex autorizada pelo Lucas. A execução usa somente o checkout isolado.

## Pendente de confirmação do solicitante

Homologação da fatia após os gates. Nenhuma operação em produção está autorizada.
