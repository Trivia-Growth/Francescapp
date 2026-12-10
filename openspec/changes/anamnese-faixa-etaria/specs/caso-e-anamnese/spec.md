## ADDED Requirements
### Requirement: Roteiro etário de FR-003
Na fase Inicial, a Anamnese autenticada SHALL aplicar automaticamente perguntas infantis (0–11), adolescentes (12–17) ou adultas (18+) pela data civil de São Paulo e nascimento cadastrado.
#### Scenario: Anamnese e guia por idade
- **WHEN** a equipe vinculada consulta a Anamnese ou seu passo no guia
- **THEN** vê o roteiro comum e as sugestões aplicáveis à faixa, com aviso e roteiro comum quando o nascimento está indisponível.
#### Scenario: Transição preserva versões
- **WHEN** o aniversário ou a configuração muda as sugestões vigentes
- **THEN** as respostas registradas e suas versões, fonte e autoria permanecem acessíveis sob a autorização vigente.
#### Scenario: Autorização preservada
- **WHEN** a leitura é recusada ou a leitura atual é permitida apenas por D5 sem vínculo
- **THEN** a faixa não é entregue, e D5 continua limitado à consulta vigente.
