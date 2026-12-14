# Estado — anamnese-secoes-recolhiveis

Item LittleDev #57. Worktree exclusiva criada a partir de `2d2b1f84` e alinhada à main `5311347d` após o #346. O diff de produto é disjunto. A coordenação autorizou ajustar uma linha da prova de rascunho herdada do #346 para abrir a seção antes de editar.

A rota completa agrupa entradas e sugestões aplicáveis. Controles da resposta continuam montados quando recolhidos. A passagem para o cadastro guiado mantém a edição por passo e o protocolo de escrita vigente. Vitest focal passou em 34 testes. O pre-push local e a validação estrita da change passaram.

Chromium com fixtures passou em 16 cenários. A rota recolhe todos os grupos, permite abertura simultânea e grava o rascunho de grupos fechados. Toque a 390 px e teclado a 1440 px passaram sem overflow, com controles de abertura de pelo menos 44 px. As provas incluíram adição, foco de erro, D5, recusa, histórico, pré-anamnese, passo de História e aviso de saída. A mesma fixture registrou o antes e o depois. A bancada foi devolvida às 11h26.

Após o parecer do #347, a edição também mostra os títulos das seções já registradas sem campos e sem respostas, após o roteiro e na ordem recebida. A leitura D5 continua mostrando os blocos com entradas autorizadas. A rodada focal Chromium passou em 12 cenários, incluindo a distinção entre seção registrada e título ainda não adicionado, o foco de erro e um único PATCH com respostas alteradas em duas seções a 390 e 1440 px. A validação OpenSpec estrita passou e a bancada foi devolvida ao #48.

A prova conectada no SHA `a584d43c` confirmou dois salvamentos de duas respostas, um PATCH por largura (390 e 1440 px), recarga, recusa de outro caso e leitura D5 com PATCH recusado. A captura D5 mostrou pendências falsas em campos respondidos. O cálculo da base também consultava controles de edição, ausentes nesse perfil.

O ajuste calcula o resumo da leitura pelas respostas persistidas das entradas autorizadas e mantém pendência em campo esperado sem resposta ou marcado como pendente. O resumo de edição e guia continua usando o rascunho. A regressão focal falhou nos três cenários com `a584d43c` e os dois arquivos Vitest passaram com a correção (37 testes). Próximos passos são a captura focal D5 na janela serial e o aceite visual no draft.
