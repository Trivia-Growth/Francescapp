## ADDED Requirements

### Requirement: Pré-anamnese por link para apoiar FR-003

Na fase Inicial, o produto SHALL permitir que o CM responsável do caso, com sessão e vínculo vigentes, emita, revogue e revise a pré-anamnese antes da avaliação. O link entregue manualmente SHALL ser forte, revogável, válido por sete dias e permitir um envio definitivo sem login.

#### Scenario: Preenchimento pela família

- **WHEN** a família ou responsável abre o link válido
- **THEN** preenche em etapas um formulário sem nome pré-preenchido, identificador do caso ou outros dados do aplicativo
- **AND** O formulário SHALL limitar tentativas e receber o núcleo textual do §4: identificação, motivo, encaminhamento, história da demanda, potencialidades/interesses/recursos, rotina, saúde/tratamentos, relações familiares, rede de apoio e expectativas/objetivos. A coleta SHALL registrar informante autodeclarado, data e versão por resposta.
- **AND** ao enviar recebe confirmação genérica e o relato fica associado somente ao caso do link.

#### Scenario: Link indisponível ou repetido

- **WHEN** o link não existe, expirou, foi revogado ou já foi consumido
- **THEN** a resposta é indistinguível entre esses estados e nenhuma submissão é gravada
- **AND** dois envios concorrentes pelo mesmo link resultam em no máximo um relato.

#### Scenario: Revisão de uma resposta familiar

- **WHEN** o CM responsável vinculado abre a Anamnese
- **THEN** vê as respostas da família ao lado do campo a revisar e pode aceitar o texto ou editar antes de incorporar explicitamente
- **AND** a incorporação usa o histórico da Anamnese, identifica fonte Família, data e versão de origem, preserva o relato original cifrado e não produz fato clínico ou diagnóstico automático
- **AND** uma edição concorrente da Anamnese exige revisão sobre a versão atual.

#### Scenario: Acesso de outro perfil ou caso

- **WHEN** uma pessoa sem sessão e alçada vigentes ou sem vínculo com o caso tenta emitir, revogar, consultar ou incorporar
- **THEN** servidor e banco recusam a operação, inclusive por chamada direta.

#### Scenario: Trilha sem conteúdo de saúde

- **WHEN** o sistema emite, revoga, recebe, lê ou incorpora um relato
- **THEN** audita a operação sem registrar token, conteúdo ou informante em claro na trilha.
