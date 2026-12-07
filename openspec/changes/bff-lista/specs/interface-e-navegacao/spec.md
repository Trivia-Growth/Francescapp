## ADDED Requirements

### Requirement: Lista de casos com a primeira dobra em um pedido

Quando a tela da Lista estiver ligada para o perfil, a abertura da Lista de casos sem busca SHALL pedir a página, o enriquecimento, as etapas, o resumo e a distribuição por etapa num único pedido, `POST /api/telas/lista`. A tela SHALL NOT cair sozinha para as rotas atuais quando falhar, exceto pelo 404 do interruptor.

#### Scenario: abertura da Lista pela equipe

- **WHEN** a Administradora, o CM ou um Profissional abre a Lista sem busca com a tela ligada para o seu perfil
- **THEN** sai um pedido de tela, e nenhum pedido a `POST /api/pacientes/casos`, `GET /api/pacientes/resumo` ou `GET /api/carteira/distribuicao-etapas`

#### Scenario: busca e página seguinte

- **WHEN** a pessoa busca por texto, filtra por motivo ou pede a página seguinte
- **THEN** o pedido vai à rota rica atual, com o mesmo resultado de hoje

#### Scenario: tela desligada

- **WHEN** o interruptor da tela não inclui o perfil
- **THEN** a tela responde 404 uma vez por sessão, e a Lista abre pelos pedidos atuais, sem novo pedido à tela nessa sessão

#### Scenario: alcance preservado

- **WHEN** um Profissional sem vínculo com um caso abre a Lista pela tela
- **THEN** o caso não aparece na página nem conta no resumo, como nas rotas atuais

#### Scenario: perfil sem Lista

- **WHEN** o Financeiro ou a Família chama a tela
- **THEN** a resposta é 401 (sessão familiar dedicada) ou 403, sem nenhum bloco e sem nenhuma leitura de caso

#### Scenario: recusa e falha de bloco

- **WHEN** a tela responde 401 ou 403, ou o enriquecimento ou as Etapas da página são recusados
- **THEN** a Lista segue o fluxo de recusa das rotas atuais, sem cair nas rotas de reserva. Só o 404 da tela e o resumo ou a distribuição indisponíveis ou com erro voltam às rotas atuais
