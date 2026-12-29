## ADDED Requirements

### Requirement: FR-003 e FR-005 — Orientar respostas no roteiro de coordenação

A Anamnese SHALL oferecer texto com exemplo, rádio de escolha única e caixas de escolha múltipla de acordo com o roteiro vigente, mantendo os quatro estados de FR-003, fonte e data. A orientação de FR-005 SHALL usar situações concretas do cotidiano, sem pontuar ou inferir diagnóstico.

#### Scenario: Selecionar e reabrir uma pergunta orientada

- **WHEN** um CM autorizado adiciona uma pergunta orientada, marca Informado e completa escolhas, fonte e data
- **THEN** as escolhas SHALL começar vazias e reaparecer com o mesmo significado ao reabrir, inclusive após edição do roteiro

#### Scenario: Retomar registro legado ou campo pendente

- **WHEN** um registro livre existente ou um campo gravado como pendente é reaberto
- **THEN** o texto legado SHALL continuar editável e uma pergunta orientada pendente SHALL manter a definição, sem escolhas marcadas

#### Scenario: Recusar uma resposta inválida

- **WHEN** a gravação pede opções fora da definição, repete escolhas ou tenta substituir a definição já persistida
- **THEN** o servidor SHALL recusar a gravação

### Requirement: FR-004 — Preservar a origem nas jornadas orientadas da família

A orientação do relato familiar SHALL preservar autoria, fonte, audiência e revisão explícita na incorporação conforme o fluxo de origem.

#### Scenario: Consultar relato orientado após o envio

- **WHEN** o relato orientado pelo Portal ou o relato narrativo por link é enviado e um CM com a alçada correspondente o revê
- **THEN** o original SHALL permanecer disponível na origem permitida e sua incorporação SHALL manter a referência de proveniência na versão que a recebeu

#### Scenario: Comparar a resposta orientada com o contexto existente no painel

- **WHEN** a pessoa autorizada revisa a resposta Rotina recebida por link e a Anamnese tem uma Rotina orientada com estado conclusivo e respostas de Funcionalidade correspondentes
- **THEN** o painel SHALL exibir a resposta orientada e as referências de Organização, Autonomia e Suporte necessário que estejam preenchidas, junto do relato original

#### Scenario: Acesso de outro caso ou vínculo revogado

- **WHEN** uma sessão de outro caso ou com vínculo revogado solicita um relato ou uma versão profissional
- **THEN** a operação SHALL aplicar as alçadas vigentes e recusar acesso ao conteúdo sem permissão
