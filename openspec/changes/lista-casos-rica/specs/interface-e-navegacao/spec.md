## ADDED Requirements

### Requirement: VIS-036 — Consultar lista de Casos enriquecida pela Carteira autorizada

A lista interna SHALL oferecer leitura paginada por cursor com busca e filtros no servidor. A projeção SHALL preservar sessão, vínculo e audiência da fonte, com código estável e dados operacionais derivados dos registros autorizados.

#### Scenario: SC-VIS-036-A — Buscar além da primeira página

- **WHEN** uma pessoa da equipe pesquisa um nome, código ou responsável dentro da sua audiência
- **THEN** recebe ocorrências paginadas do recorte autorizado em ordem da Carteira com tipos e datas de ação, contato e prazo quando houver fonte elegível.

#### Scenario: SC-VIS-036-B — Perfil fora da audiência ou revogado

- **WHEN** uma pessoa sem vínculo, com sessão revogada ou uma família tenta obter linhas da lista interna
- **THEN** o servidor e o banco aplicam a audiência vigente e auditam a decisão sem registrar nomes ou termos de busca.
