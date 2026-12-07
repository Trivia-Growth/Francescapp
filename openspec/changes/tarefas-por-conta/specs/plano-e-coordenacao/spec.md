## ADDED Requirements

### Requirement: FR-017a — Responsável da tarefa por conta da equipe

**Fase de origem**: Evolução (decisão do dono de 06/12/2026).

O responsável da tarefa SHALL ser uma conta ativa da equipe com vínculo vigente ao caso, atribuída pelo Case Manager responsável vigente (titular ou substituto, com vínculo) ou pela Administradora. A atribuição SHALL ser conferida no banco a cada operação, versionada e auditada. Tarefas anteriores SHALL manter o responsável em texto como foi escrito. Quem recebe SHALL ver as suas tarefas em aberto no Hoje do profissional.

#### Scenario: CM atribui uma conta do caso
- **WHEN** o CM responsável atribui a tarefa a um profissional fictício com vínculo vigente ao caso
- **THEN** a atribuição é gravada com nova versão e auditada, e a tarefa aparece em "Minhas tarefas" do profissional

#### Scenario: Quem não gere o caso não atribui
- **WHEN** um profissional com vínculo que não é o CM responsável, um CM de outro caso, a Família ou o Financeiro tenta atribuir, inclusive pela API
- **THEN** a operação é recusada, nada é gravado e a recusa é auditada

#### Scenario: Responsável inelegível é recusado
- **WHEN** o CM tenta atribuir a uma conta sem vínculo vigente, à Família, ao Financeiro ou à Administradora sem vínculo
- **THEN** a operação é recusada como responsável inválido, sem gravação

#### Scenario: Responsável perde o vínculo
- **WHEN** o vínculo do responsável é revogado
- **THEN** a atribuição permanece no histórico, a tela do caso marca o responsável como sem acesso e a tarefa sai de "Minhas tarefas" dessa pessoa

#### Scenario: Tarefa antiga com responsável em texto
- **WHEN** uma tarefa criada antes da mudança é exibida
- **THEN** o texto do responsável aparece como foi escrito, até que o CM ou a Administradora atribua uma conta

#### Scenario: Conversão de registro em tarefa sem responsável em texto
- **WHEN** um registro do Diário ou uma ocorrência do turno é convertido em tarefa
- **THEN** a tarefa nova não grava responsável em texto; se quem converte gere o caso, pode escolher opcionalmente uma conta elegível, atribuída logo após a conversão; senão, a tarefa nasce sem responsável

#### Scenario: Administradora lê e atribui
- **WHEN** a Administradora abre a seção Tarefas de um caso
- **THEN** ela lê as tarefas com a leitura auditada e pode atribuir o responsável, sem criar nem editar o conteúdo
