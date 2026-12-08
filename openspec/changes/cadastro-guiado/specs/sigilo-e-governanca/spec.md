## ADDED Requirements

### Requirement: Concessão explícita ao CM na admissão guiada (FR-037)

Na fase Inicial, a Administradora SHALL confirmar expressamente na admissão guiada o acesso da conta Case Manager ao novo caso. O servidor e o banco SHALL verificar conta ativa e função Case Manager, limitar o vínculo ao novo caso e auditar o repasse. A gravação do cadastro, do vínculo e da tarefa SHALL ser atômica. A auditoria por caso SHALL incluir a concessão e a atribuição com o identificador da tarefa.

#### Scenario: Seleção comum ou alvo inelegível

- **WHEN** a Administradora indica um responsável sem confirmar a concessão ou tenta encaminhar a uma conta inelegível
- **THEN** o sistema SHALL preservar a indicação administrativa sem vínculo no primeiro caso e recusar a admissão guiada integralmente no segundo caso.

#### Scenario: Concessão ou gravação de tarefas indisponível

- **WHEN** a Administradora confirma o fluxo guiado e qualquer interruptor vigente de concessão, conferência ou gravação de tarefas está desligado
- **THEN** o banco SHALL recusar o cadastro guiado antes de gravar caso, vínculo ou tarefa. A indicação administrativa comum e a concessão convencional SHALL seguir seus controles próprios.
