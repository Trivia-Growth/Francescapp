## ADDED Requirements

### Requirement: Ficha do caso com a primeira dobra em um pedido

Quando a tela da ficha estiver ligada para o perfil, a abertura da Visão do caso SHALL pedir a primeira dobra num único pedido, `GET /api/telas/ficha/:paciente_id`, junto com a moldura e sem esperar a lista de pacientes. A tela SHALL NOT cair sozinha para as rotas antigas por bloco quando falhar.

#### Scenario: abertura da Visão pela equipe

- **WHEN** a Administradora, o CM responsável ou um Profissional com vínculo abre `#paciente/:id/visao` com a tela ligada para o seu perfil
- **THEN** sai um pedido de tela, nenhum pedido às rotas antigas dos blocos da primeira dobra e nenhum `GET /api/pacientes`, em no máximo dois níveis em série depois da sessão

#### Scenario: recusa do caso

- **WHEN** a tela responde 401 ou 403
- **THEN** a Visão é esvaziada antes do aviso, o fluxo de acesso perdido é disparado uma única vez e nenhum dado do caso fica na tela

#### Scenario: tela desligada

- **WHEN** o interruptor da tela não inclui o perfil
- **THEN** a tela responde 404 uma vez por sessão e a ficha abre pelos pedidos atuais por bloco, sem novo pedido à tela nessa sessão

#### Scenario: orçamento de pedidos

- **WHEN** a ficha é aberta pela equipe com a tela ligada, antes da moldura em um pedido
- **THEN** a abertura completa, com uma rolagem até o fim, faz no máximo 10 pedidos

### Requirement: Blocos da ficha sob demanda e com estado próprio

Os blocos abaixo da dobra SHALL ser pedidos só quando chegam perto da vista, num único pedido `GET /api/telas/ficha/:paciente_id/blocos?nomes=…` para os blocos que entram na margem no mesmo quadro. Cada bloco SHALL ter estado próprio (`ok`, `sem_permissao`, `indisponivel`, `erro`), e a falha de um bloco SHALL NOT derrubar os demais.

#### Scenario: bloco abaixo da dobra

- **WHEN** a pessoa rola e os blocos de plano e rede entram na margem de leitura no mesmo quadro
- **THEN** sai um único pedido de blocos com esses dois nomes, e nenhum bloco é lido antes de chegar perto da vista

#### Scenario: falha isolada de um bloco

- **WHEN** um bloco volta com `erro`
- **THEN** só esse bloco mostra o erro com nova tentativa, e os outros continuam com seus dados

#### Scenario: Documentos recusado

- **WHEN** a tela devolve `documentos` com `sem_permissao`
- **THEN** a aba Documentos sai da ficha, como na recusa da rota de documentos
