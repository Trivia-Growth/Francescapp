## ADDED Requirements

### Requirement: Tarefa de cadastro do caso por conta (FR-017)

Na fase Inicial, o sistema SHALL entregar ao CM indicado e com vínculo vigente uma tarefa pendente de prioridade média, intitulada “Completar o cadastro do caso”, com o prazo escolhido pela Administradora no passo 1. A tarefa SHALL aparecer em “Minhas tarefas” e abrir a retomada do cadastro.

#### Scenario: Repetir a confirmação e revogar o vínculo

- **WHEN** o mesmo cadastro é reconciliado depois de uma resposta incerta
- **THEN** o repasse SHALL produzir uma única tarefa atribuída à conta. Após revogação do vínculo, a tarefa SHALL sair de “Minhas tarefas”, preservando a atribuição histórica.

#### Scenario: Lista de atribuições no modo de leitura ou com muitos registros

- **WHEN** o CM consulta “Minhas tarefas” com a leitura do #300 ativa
- **THEN** o sistema SHALL permitir a consulta mesmo com a escrita desligada e SHALL priorizar os repasses antes do limite da coleção. Se a leitura do #300 estiver desligada, a rota SHALL sinalizar indisponibilidade.

#### Scenario: Uma tarefa comum não confirma a identificação

- **WHEN** a equipe grava uma tarefa comum de acompanhamento
- **THEN** o banco SHALL reservar o identificador do repasse para a admissão e o guia SHALL usar apenas a tarefa de repasse como evidência da identificação.

#### Scenario: Repasse inicial na Visão do caso (FR-006 e FR-017)

- **WHEN** o profissional CM titular abre a Visão com vínculo confirmado, a tarefa reservada do caso está pendente ou em andamento e a atribuição vigente é a primeira, para sua conta com acesso
- **THEN** a Visão SHALL mostrar sob o medidor “Completar o cadastro do caso”, estado, atribuição a você, tempo desde a atribuição e horário absoluto acessível, sem copiar texto livre ou criar aviso de FR-072
- **AND** a leitura complementar SHALL preservar o resumo clínico, o progresso e a retomada sem bloquear a abertura.

#### Scenario: Repasse sem confirmação nesta visita

- **WHEN** falta evidência atual, há recusa, instante inválido ou futuro, tarefa encerrada, outra conta, reatribuição ou resposta de outra visita, sessão ou caso
- **THEN** a Visão SHALL omitir a linha, sem reter a atribuição, inferir conclusão ou alterar o tratamento de perda de acesso.

#### Scenario: Mudança enquanto a atribuição está em trânsito

- **WHEN** chega uma atribuição inicial candidata na Visão
- **THEN** antes de exibir a linha, a Visão SHALL reconfirmar na mesma sessão e visita a titularidade, o vínculo, o mesmo estado aberto da tarefa reservada e a mesma atribuição inicial vigente com acesso. Qualquer divergência SHALL impedir a linha, inclusive perda de titularidade com vínculo mantido.
