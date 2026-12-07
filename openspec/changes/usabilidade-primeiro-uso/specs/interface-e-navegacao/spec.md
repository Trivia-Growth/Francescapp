## ADDED Requirements

### Requirement: Ações e estados claros no primeiro uso

As superfícies do item Orca 34 SHALL explicar o estado, o próximo passo e as informações necessárias perto do controle correspondente, com vocabulário de caso e pessoa acompanhada.

#### Scenario: Campo obrigatório vazio

- **WHEN** a pessoa tenta registrar evolução ou apurar um período sem preencher um campo obrigatório
- **THEN** o erro aparece junto do campo e o foco chega ao primeiro campo inválido.

#### Scenario: Dica junto de um rótulo

- **WHEN** a pessoa toca o botão de ajuda ou o aciona pelo teclado
- **THEN** o texto da dica fica disponível para leitura visual e por leitor de tela, e Escape fecha a dica.

#### Scenario: Conferência antes de gravar

- **WHEN** a conferência bloqueia um novo cadastro ou objetivo
- **THEN** a interface explica o bloqueio ao lado de Continuar, que executa a conferência existente.

#### Scenario: Encerrar acesso da família

- **WHEN** a pessoa autorizada abre a ação de encerramento em um cartão
- **THEN** a interface identifica o acesso quando os dados estão disponíveis e só envia o motivo após confirmação.

#### Scenario: Mês do relatório mensal

- **WHEN** a equipe abre a ficha do relatório mensal
- **THEN** a seleção inicial corresponde ao mês fechado anterior e a interface avisa sobre mês em curso ou rascunho sem registros publicados.

#### Scenario: Agenda sem conexão

- **WHEN** a consulta de conexão confirma que a agenda Google está desconectada
- **THEN** a interface explica que a agenda ainda não foi configurada.

#### Scenario: Exemplo de preenchimento

- **WHEN** uma caixa de texto está vazia nos formulários desta fatia
- **THEN** aparece um exemplo fictício curto e legível como placeholder, com o rótulo sempre visível.
