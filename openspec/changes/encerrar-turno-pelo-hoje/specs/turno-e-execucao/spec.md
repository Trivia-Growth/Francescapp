## ADDED Requirements

### Requirement: Acessar encerramento e passagem pelo Hoje

O Hoje SHALL expor a ação Encerrar turno para o turno em andamento do profissional, nos termos de FR-055 e FR-057 (Evolução).

#### Scenario: Encerrar com passagem em três passos

- **WHEN** o profissional escolhe Encerrar turno e informa o resumo obrigatório e pendências opcionais
- **THEN** a interface SHALL permitir revisão e confirmação explícita antes de publicar a síntese e solicitar encerramento pelas operações vigentes.

#### Scenario: Encerramento não confirmado

- **WHEN** vínculo, turno, publicação ou encerramento não são confirmados
- **THEN** a interface SHALL manter a falha recuperável e não declarar sucesso.
