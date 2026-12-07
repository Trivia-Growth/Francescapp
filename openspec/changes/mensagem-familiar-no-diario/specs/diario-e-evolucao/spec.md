## ADDED Requirements

### Requirement: Enviar mensagem à equipe pelo Diário familiar

No fluxo Falar com a equipe (FR-008 e FR-013, fase Inicial), a família SHALL poder escrever uma mensagem e solicitar retorno da equipe pelo Diário. A data é opcional e, ausente, SHALL assumir o dia local do envio.

#### Scenario: Mensagem simples

- **WHEN** familiar autorizado envia apenas a mensagem
- **THEN** o Diário SHALL publicar o relato com data do dia e retorno solicitado e informar que a equipe verá e responderá ali.

#### Scenario: Mensagem com data

- **WHEN** familiar autorizado preenche uma data válida
- **THEN** a publicação SHALL manter a data informada.

#### Scenario: Envio recusado

- **WHEN** falta texto, há data inválida ou o familiar perdeu acesso
- **THEN** a interface SHALL informar a falha e não confirmar a publicação.
