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
