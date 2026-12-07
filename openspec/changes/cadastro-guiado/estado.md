# Estado — cadastro-guiado

**Atualizado em:** 07/12/2026 · **Branch:** `claude/cadastro-guiado` · **Por:** Codex

## Onde está

Base `16afa6a8` em `origin/main`, com #300. PR [#330](https://github.com/Trivia-Growth/Francescapp/pull/330) em rascunho. A parte clínica usa os módulos da ficha e retoma pela Visão. A identificação administrativa grava o repasse do novo caso quando a Administradora confirma o vínculo.

## Última tarefa concluída

Tarefa 3.1. O roteiro conectado `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- sh scripts/e2e-conectado/cadastro-guiado.sh` confirmou o cadastro por Administradora, a recusa de responsável fora da função CM, o rollback após falha induzida na atribuição e a repetição com um único caso, vínculo e tarefa. O CM titular abriu o guia pela sua tarefa no Seu dia. `pnpm run verificar:banco` confirmou as ACLs do cadastro guiado e as provas de atribuição de #300 no esquema descartável restaurado da referência de produção. A prova confirmou a recusa da Administradora ao guia e do CM a outro caso. Passou pelas oito etapas, gravou um PDF fictício com categoria Termo, audiência de equipe e versão disponível, conferiu a retomada no primeiro passo pendente e, após revogar o vínculo, confirmou tanto a recusa ao guia quanto a retirada da tarefa. O Google Drive foi substituído por dublê de loopback. As duas capturas, 390 e 1440 px, foram inspecionadas e a tela não teve rolagem horizontal.

Vitest de preparação de cadastro (9), progresso (4), integração Visão e acesso (31 na suíte e mais um cenário focal de renovação e troca de titular), Anamnese (18) e edição de documentos (13) têm evidência focal. A revisão encontrou a possibilidade de ocultar o repasse depois de 12 casos. O Seu dia agora prioriza os repasses antes do primeiro recorte de leitura e oferece paginação. O Vitest de tarefas por conta passou com 9 cenários, incluindo um repasse após 13 casos comuns e a navegação pelas páginas. A revisão independente confirmou a correção. OpenSpec passou na validação estrita. `pnpm run verificar:rapido` passou em lint, tipos, ambiente e migrations.

A checagem `FFCM_BANCO_SEM_PULO=1 pnpm run verificar:banco --todos` encerrou com 184 de 185 suítes aprovadas, uma falha esperada da cadeia antiga sem superusuário e ensaio completo da referência. Foram executadas separadamente e passaram as três provas de Deno/Supavisor que o seletor exclui: conexão direta em cluster isolado, conexão transacional no pooler local e regras de atendimento com fixture fictícia.

## Próximo passo

Concluir os gates locais de ativação, publicar o selo do HEAD, encaminhar o SHA à coordenação para a revisão solicitada e acompanhar a CI do PR. Revisões independentes de padrões e especificação concluídas com correções de identificação sem prova, Anamnese, troca de titular, sessão renovada e destinos de tarefas.

## Bloqueadores

- A prova conectada foi repetida com sucesso após a paginação. A ativação integral parou por timeout de 5 s no teste preexistente de filtro da demonstração. Esse cenário passou isoladamente em 1,74 s e a rodada integral precisa ser repetida. O Deploy Preview antigo do Netlify falhou no #330 e também no #318.
- O roteiro usa um dublê local de Google Drive. Uma chamada ao Google real exigiria autorização própria.

## Decisões vigentes nesta mudança

- Item 37 F2 de 07/12. A Administradora identifica e indica o CM que conduz a parte clínica. Ela informa o prazo, com prioridade média. Consentimento usa a categoria institucional Termo, com audiência interna, e só conta com disponibilidade confirmada.
- Lucas confirmou em 07/12 o acesso no cadastro, com auditoria. O fluxo guiado exige confirmação explícita da concessão para a conta ativa do CM indicado e para o novo caso. O vínculo é gravado antes da tarefa na mesma transação. A indicação administrativa comum continua disponível.
- Continuação em Codex autorizada pelo Lucas. A execução usa somente o checkout isolado.

## Pendente de confirmação do solicitante

Homologação da fatia após os gates. Nenhuma operação em produção está autorizada.
