## ADDED Requirements

### Requirement: Círculo de relações da família

Evolução de FR-002 (Inicial), preservando FR-124 (Evolução). O Portal SHALL aceitar somente nome e tipo escola, familiar ou amigo de conta familiar autenticada e vinculada. A conta SHALL consultar somente suas entradas no caso. A equipe autorizada da Rede SHALL consultar com autoria, sem publicação automática ou concessão.

#### Scenario: Contribuir sem publicar
- **WHEN** a família registra uma escola, um familiar e um amigo
- **THEN** a autora revê os três e a equipe da Rede identifica a autoria sem alterar o ecomapa

#### Scenario: Isolar autores e casos
- **WHEN** outra conta do caso abre o círculo
- **THEN** não recebe entradas da primeira conta nem pode indicar outro autor

#### Scenario: Recusar sem vínculo
- **WHEN** a família tenta ler ou escrever em outro caso ou depois da revogação
- **THEN** a operação é recusada sem conteúdo ou gravação

#### Scenario: Rejeitar campos indevidos
- **WHEN** chegam nome vazio, tipo desconhecido ou campos adicionais
- **THEN** nada é gravado

#### Scenario: Rever o histórico completo
- **WHEN** a conta familiar ou a equipe tem mais de uma página de relações visíveis
- **THEN** a tela oferece continuação em ordem estável até o fim, sempre na audiência autorizada e sem repetir a inclusão após resposta perdida

#### Scenario: Revogação concorrente
- **WHEN** inclusão e revogação concorrem pelo mesmo caso e vínculo
- **THEN** a inclusão termina antes da revogação ou é recusada após ela, sem gravar depois da revogação confirmada
