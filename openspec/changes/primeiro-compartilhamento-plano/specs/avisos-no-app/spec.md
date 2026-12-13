## ADDED Requirements

### Requirement: Aviso familiar de primeiro compartilhamento do Plano

O sistema SHALL derivar o aviso interno de primeiro compartilhamento de um evento gravado com a publicação, para cada vínculo familiar ativo elegível naquele ato. O aviso SHALL ser distinto de revisão periódica e autorizado novamente na consulta, marca de leitura e abertura do caso. A implantação SHALL conservar os avisos históricos e a resposta compatível para clientes anteriores.

#### Scenario: Avisar uma vez por vínculo autorizado

- **WHEN** a primeira publicação autorizada é confirmada para um caso
- **THEN** cada destinatário elegível recebe um aviso interno que abre os objetivos compartilhados do caso, mesmo se a operação for repetida

#### Scenario: Excluir operações sem publicação

- **WHEN** a equipe grava um rascunho, consulta um plano antigo, aprova uma versão ou repete uma leitura
- **THEN** o sistema não cria aviso de primeiro compartilhamento

#### Scenario: Revalidar publicação e vínculo

- **WHEN** o vínculo é revogado, o caso selecionado muda ou a versão que originou o aviso deixa de ser vigente e compartilhada
- **THEN** o aviso sai da projeção daquele destino, sua marca de leitura é recusada e a abertura reaplica a audiência atual

#### Scenario: Preservar o aviso de revisão

- **WHEN** o CM registra revisão posterior com o Plano compartilhado
- **THEN** o aviso de revisão mantém sua origem e pode ser lido independentemente do aviso de primeiro compartilhamento

#### Scenario: Desativar Portal e manter a autorização do destino

- **WHEN** a coordenação desliga a chave persistida do Portal da família
- **THEN** a família deixa de ver ou marcar o aviso no Portal
- **AND** uma pessoa que já sabe abrir o Plano só recebe objetivos vigentes compartilhados segundo a chave do Plano e seu vínculo vigente
