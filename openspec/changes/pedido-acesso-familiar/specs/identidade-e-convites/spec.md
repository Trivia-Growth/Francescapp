## ADDED Requirements

### Requirement: Pedido familiar no próprio caso
O sistema SHALL aceitar o e-mail indicado por familiar com vínculo vigente, com recibo privativo e uma pendência por caso e endereço normalizado.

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
