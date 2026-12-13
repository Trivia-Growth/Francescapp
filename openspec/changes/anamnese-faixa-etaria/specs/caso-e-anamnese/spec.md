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

#### Scenario: Substituição de sugestões etárias
- **WHEN** o catálogo ativo tem apenas perguntas de outra faixa ou linhas etárias inválidas
- **THEN** a Anamnese mantém as sugestões padrão da faixa atual. Uma lista explicitamente vazia não acrescenta sugestões do catálogo.

#### Scenario: Completude após troca de roteiro
- **WHEN** uma sugestão exclusivamente etária registrada como pendente sai do roteiro vigente
- **THEN** o guia mantém a pergunta e seu estado no registro, mas não a exige para concluir o passo.
- **AND** campos avulsos e registros legados sem marcador continuam sujeitos à regra de completude vigente.
