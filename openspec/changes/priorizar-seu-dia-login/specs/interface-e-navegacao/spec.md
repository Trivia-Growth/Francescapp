## ADDED Requirements

### Requirement: Prioridade de carga de Seu dia

A abertura de Seu dia SHALL solicitar o resumo autorizado e os avisos da audiência vigente após confirmar a sessão. Os recortes amplos da carteira e a fila de pendências SHALL iniciar depois das primeiras respostas de resumo e avisos, incluindo falhas recuperáveis.

#### Scenario: recortes ainda pendentes

- **WHEN** resumo e avisos concluem e a carteira ou a fila ainda está carregando
- **THEN** o conteúdo principal permanece disponível e os recortes exibem seus estados de carga

#### Scenario: reabertura com resumo guardado

- **WHEN** Seu dia reaparece com um resumo da mesma audiência enquanto as leituras vigentes atualizam a tela
- **THEN** o resumo guardado pode aparecer e os recortes esperam a conclusão das leituras vigentes

#### Scenario: resposta após troca de audiência

- **WHEN** a audiência muda enquanto uma leitura de avisos ainda está em voo
- **THEN** essa resposta não libera os recortes da nova audiência

#### Scenario: atualização da contagem

- **WHEN** o resumo é renovado com a mesma audiência após a abertura de Seu dia
- **THEN** só a leitura de resumo é repetida

#### Scenario: abertura por familiar

- **WHEN** a sessão confirmada tem perfil familiar e a rota inicial aponta para Seu dia
- **THEN** só a carteira familiar é solicitada e as leituras de resumo, avisos e recortes da equipe não são feitas

### Requirement: Marcos locais da entrada Google

A interface SHALL antecipar a resolução DNS do GoTrue na intenção de entrada Google e medir, no navegador, clique, início do OAuth, retorno de callback validado e confirmação da sessão. As marcas SHALL conter apenas tempos.

#### Scenario: retorno autorizado

- **WHEN** o retorno corresponde ao fluxo da aba e a sessão é confirmada
- **THEN** o documento de retorno registra o marco de callback e depois o de sessão pronta

#### Scenario: retorno divergente

- **WHEN** o retorno não corresponde ao fluxo da aba
- **THEN** nenhum marco de callback validado ou sessão pronta é registrado
