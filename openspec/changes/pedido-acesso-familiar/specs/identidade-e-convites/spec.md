## ADDED Requirements

### Requirement: Pedido familiar no próprio caso (FR-051, FR-052 e FR-053)
O sistema SHALL aceitar o e-mail indicado por familiar com vínculo vigente, com recibo privativo e uma pendência por caso e endereço normalizado.

#### Scenario: Restauração sem entrada de pedidos
- **WHEN** a família restaura o Portal sem confirmação de disponibilidade dos pedidos
- **THEN** o Portal preserva o foco e as leituras de feed e Plano, sem montar o cartão ou consultar recibos automaticamente
- **AND** a indicação de disponibilidade não concede permissão para ler ou gravar pedidos

#### Scenario: Dois familiares repetem o pedido
- **WHEN** familiares vinculados indicam o mesmo endereço
- **THEN** cada vínculo vê somente seu recibo e a equipe recebe uma pendência, sem aviso ou acesso automático

#### Scenario: Aprovação restrita
- **WHEN** Administradora vigente ou CM titular vinculado aprova pedido com solicitante ainda vinculado
- **THEN** a transação audita e prepara o convite individual para a Administradora emitir o link, preservando validade e vínculo somente no aceite

#### Scenario: Revogação ou disputa
- **WHEN** muda a titularidade, cai o vínculo do solicitante selecionado ou outra decisão vence
- **THEN** a tentativa obsoleta não produz convite nem sobrescreve a decisão

#### Scenario: Recusa
- **WHEN** a autoridade vigente recusa
- **THEN** registra a decisão sem convite, vínculo nem mensagem a terceiro

#### Scenario: Próprio e-mail ou caso alheio
- **WHEN** o familiar indica o endereço da própria conta ou tenta usar outro caso sem vínculo
- **THEN** o sistema recusa sem criar pedido nem informar se um terceiro tem conta

#### Scenario: Limites simultâneos de pendências (e3205)
- **WHEN** o familiar tem cinco recibos pendentes em vínculos vigentes ou o caso tem vinte pendências únicas
- **THEN** o sistema SHALL impedir apenas a inclusão que excederia algum teto, inclusive em disputa pela última vaga, com o mesmo erro sem endereço ou informação de conta
- **AND** retomar o próprio recibo continua possível nos dois tetos e outro autor com vaga pode aderir à pendência sem ocupar outra vaga do caso

#### Scenario: Decisão libera vagas
- **WHEN** a equipe aprova ou recusa o pedido
- **THEN** a pendência deixa de contar para o caso e para cada autor, sem carência após recusa nem mudança da validade do convite

#### Scenario: Perda do último vínculo (e3473)
- **WHEN** o vínculo de um solicitante é revogado
- **THEN** o sistema SHALL excluir os recibos desse vínculo na mesma transação e preservar pedidos compartilhados enquanto outro autor mantiver vínculo vigente
- **AND** ao perder o último vínculo, mesmo com a entrada desligada, excluir a pendência, liberar a vaga e registrar somente a auditoria mínima do encerramento por falta de vínculo, sem endereço, derivados ou material de autorização

#### Scenario: Reentrada concorrente
- **WHEN** outro familiar indica o mesmo endereço enquanto a última revogação aguarda confirmação
- **THEN** a confirmação da revogação determina um pedido novo com protocolo próprio e o rollback permite aderir à pendência original
- **AND** reconceder o vínculo não devolve o protocolo antigo nem permite decidir pelo recibo revogado

#### Scenario: Retenção após aprovação ou recusa
- **WHEN** uma decisão é confirmada
- **THEN** o sistema SHALL retirar do pedido os dados do destino e da autorização, mantendo apenas o estado e os metadados necessários aos recibos privados enquanto houver vínculo
- **AND** a última revogação elimina esses registros sem alterar a decisão auditada ou o convite aprovado e o vínculo do destinatário continua condicionado ao aceite
