## ADDED Requirements

### Requirement: FR-ETAPA-001 — Registrar e consultar etapa do Case Management

O sistema SHALL permitir que administradores e case managers vigentes com acesso ao caso registrem mudanças de etapa com motivo opcional cifrado e auditoria vinculada. A equipe autorizada pode consultar o histórico. A família com vínculo vê somente a etapa atual. O controle de disponibilidade nasce fechado.

#### Scenario: SC-ETAPA-001-A — Transição e reenvio

- **WHEN** uma case manager vigente e vinculada registra uma mudança a partir da versão atual e reenvia a mesma intenção após perder a resposta
- **THEN** o sistema mantém exatamente uma transição auditada e devolve o mesmo resultado

#### Scenario: SC-ETAPA-001-B — Audiência e revogação

- **WHEN** equipe vinculada, família vinculada, profissional de outro caso e profissional com vínculo recém-revogado consultam a etapa e tentam abrir o histórico com suas sessões ainda válidas
- **THEN** a equipe pode consultar ambos, a família recebe somente a etapa e os demais acessos são recusados

### Requirement: FR-ETAPA-002 — Projetar andamento e distribuição

O sistema SHALL projetar o andamento pela proporção de objetivos vigentes atingidos, de acordo com a audiência autorizada do plano. A ausência de objetivos produz ausência da barra. A distribuição administrativa inclui todos os casos permitidos e discrimina casos sem etapa.

#### Scenario: SC-ETAPA-002-A — Agregado progressivo com denominador explícito

- **WHEN** a equipe autorizada consulta um caso com objetivos vigentes e o administrador consulta a distribuição
- **THEN** o caso retorna numerador e denominador do plano e a distribuição concilia as etapas e a ausência com o total da Carteira administrativa
