## ADDED Requirements

### Requirement: Sessão admitida uma vez na transação da tela

A montagem de uma tela num pedido SHALL rodar numa única transação do banco, com a sessão admitida uma vez nessa transação (sessão vigente, não encerrada nem revogada, concessão e perfil ativos). O resultado da admissão SHALL ficar só em variável local, e a leitura SHALL NOT travar linhas.

#### Scenario: uma admissão por pedido

- **WHEN** a primeira dobra é montada
- **THEN** a transação admite a sessão uma vez, verifica um atestado e faz uma única transação no banco para os blocos

#### Scenario: sessão encerrada ou concessão revogada

- **WHEN** a sessão foi encerrada, a concessão revogada, o usuário desativado ou o `session_id` do pedido difere do token
- **THEN** a resposta é 401 sem dado e sem bloco

#### Scenario: vínculo revogado entre dois pedidos

- **WHEN** o vínculo do Profissional é revogado depois de um pedido de tela bem-sucedido
- **THEN** o pedido seguinte é recusado

### Requirement: Regra única por bloco, atestado e cifra na tela agregada

Cada bloco da tela SHALL aplicar a mesma regra de autorização e a mesma projeção da rota separada do bloco, com a equivalência provada por paridade de dados e de auditoria por perfil. A agregadora SHALL exigir um atestado da Edge válido para a operação e a entrada do pedido. Campos clínicos SHALL sair do banco cifrados e ser decifrados só na Edge.

#### Scenario: Administradora sem vínculo lê a anamnese

- **WHEN** a Administradora pede o bloco `anamnese` de um caso em que não tem vínculo
- **THEN** o bloco vem `ok` com `pode_editar = false`, como na leitura administrativa (D5) pela rota da anamnese

#### Scenario: Profissional sem vínculo

- **WHEN** um Profissional pede a tela de um caso sem vínculo vigente, ou de um caso inexistente
- **THEN** a resposta é 403 sem nenhum bloco, igual nos dois casos, e nenhuma função de bloco é executada

#### Scenario: chamada direta ao banco

- **WHEN** alguém chama a agregadora com o próprio token sem atestado, com atestado expirado, de outra operação ou de outra entrada, ou chama uma função interna de bloco
- **THEN** a chamada é recusada; `anon`, `authenticated` e `service_role` não têm `EXECUTE` nas funções internas, e um ator diferente do token é negado

#### Scenario: paridade de dados

- **WHEN** a mesma conta fictícia pede a tela e, em seguida, as rotas separadas dos mesmos blocos
- **THEN** os dados de cada bloco são iguais

### Requirement: Auditoria da tela agregada por paridade

Um pedido de tela SHALL gravar, na mesma transação e com um único `request_id`, exatamente os eventos de auditoria de bloco que as rotas separadas gravariam, sem os eventos de sessão repetidos. A recusa na admissão SHALL gravar um único evento negado e nenhum de bloco.

#### Scenario: paridade de eventos

- **WHEN** a mesma conta fictícia pede a tela e, em seguida, as rotas separadas dos mesmos blocos
- **THEN** os eventos de bloco (ação, resultado, objeto, paciente) são os mesmos, sem os eventos de sessão repetidos

#### Scenario: leitura administrativa auditada

- **WHEN** a Administradora lê a anamnese de um caso sem vínculo pela tela
- **THEN** a auditoria registra a mesma ação e o mesmo resultado da leitura pela rota da anamnese

#### Scenario: recusa auditada uma vez

- **WHEN** a admissão recusa o caso (perfil sem ficha, sem vínculo, caso inexistente ou atestado inválido)
- **THEN** existe um único evento negado da tela com o `request_id` do pedido, sem o id do caso, e nenhum evento de bloco; a recusa de sessão segue a porta de sessão (evento de sessão negado), e o `session_id` divergente do token é recusado antes de qualquer gravação

### Requirement: Financeiro e família na tela da ficha

O Financeiro SHALL ser recusado antes de qualquer bloco clínico. A família SHALL receber somente conteúdo publicado a ela, e só do caso com vínculo vigente.

#### Scenario: Financeiro

- **WHEN** uma conta do Financeiro pede a tela de qualquer caso
- **THEN** a resposta é 403, com um evento negado e nenhuma função de bloco clínico executada

#### Scenario: família vê só o publicado

- **WHEN** um familiar com vínculo vigente pede a tela do seu caso
- **THEN** vêm só os blocos do Portal com conteúdo publicado à família; o pedido para outro paciente ou com vínculo revogado é 403
