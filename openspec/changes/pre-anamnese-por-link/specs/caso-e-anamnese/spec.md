## ADDED Requirements

### Requirement: Pré-anamnese por link para apoiar FR-003

Na fase Inicial, o produto SHALL permitir que o CM responsável do caso, com sessão e vínculo vigentes, emita, revogue e revise a pré-anamnese antes da avaliação. O link entregue manualmente SHALL ser forte, revogável, válido por sete dias e permitir um envio definitivo sem login.

#### Scenario: Preenchimento pela família

- **WHEN** a família ou responsável abre o link válido
- **THEN** preenche em etapas um formulário sem nome pré-preenchido, identificador do caso ou outros dados do aplicativo
- **AND** O formulário SHALL limitar tentativas e receber o núcleo textual do §4: identificação, motivo, encaminhamento, história da demanda, potencialidades/interesses/recursos, rotina, saúde/tratamentos, relações familiares, rede de apoio e expectativas/objetivos. A coleta SHALL registrar informante autodeclarado, data e versão por resposta.
- **AND** ao enviar recebe confirmação genérica e o relato fica associado somente ao caso do link.

#### Scenario: Autodeclaração do paciente adulto

- **WHEN** o CM responsável vinculado confirma autorização expressa para a pessoa responder sobre o próprio caso
- **THEN** a emissão SHALL exigir 18 anos completos pela data de nascimento cadastrada e auditar o ato de autorização, vinculando o token ao caso e ao modo paciente
- **AND** o CM SHALL entregar diretamente o link de uso único. A pessoa preenche sem login, comprovação documental ou exposição do nascimento. O envio SHALL exigir o modo autorizado pelo token
- **AND** após revisão explícita, o sistema SHALL registrar a fonte Paciente como autodeclaração, com data e versão do relato. A origem por autodeclaração SHALL aparecer também na revisão profissional.

#### Scenario: Pré-anamnese no cadastro guiado (P16)

- **WHEN** o CM titular vinculado avança após Consentimentos e o envio por link está disponível
- **THEN** o guia SHALL oferecer gestão opcional dos links antes de Contexto e história clínica e permitir avançar sem aguardar o envio
- **AND** o primeiro bloco da Anamnese SHALL disponibilizar a revisão lado a lado com as respostas profissionais correspondentes.

#### Scenario: Link indisponível ou repetido

- **WHEN** o link não existe, expirou, foi revogado ou já foi consumido
- **THEN** a resposta é indistinguível entre esses estados e nenhuma submissão é gravada
- **AND** dois envios concorrentes pelo mesmo link resultam em no máximo um relato.

#### Scenario: Revisão de uma resposta familiar

- **WHEN** o CM responsável vinculado abre a Anamnese
- **THEN** vê as respostas da família ao lado do campo a revisar e pode aceitar o texto ou editar antes de incorporar explicitamente
- **AND** vê a resposta profissional correspondente quando já registrada
- **AND** a incorporação usa o histórico da Anamnese, identifica fonte Família, data e versão de origem, preserva o relato original cifrado e não produz fato clínico ou diagnóstico automático
- **AND** a tela identifica a incorporação pelo relato que a originou e sinaliza uma substituição ao reabrir o relato anterior
- **AND** uma edição concorrente da Anamnese exige revisão sobre a versão atual.

#### Scenario: Edição comum após incorporar um relato

- **WHEN** alguém com permissão edita a Anamnese sem passar pela revisão explícita da pré-anamnese
- **THEN** o servidor preserva a origem de uma resposta da pré-anamnese apenas se o mesmo campo continuar intacto na versão esperada
- **AND** o PATCH SHALL descartar referências de origem declaradas pelo cliente e o histórico conserva o texto e a origem das versões anteriores.

#### Scenario: Guarda do original e do histórico

- **WHEN** o CM revisa ou incorpora respostas ou a validade do link termina após um envio
- **THEN** o sistema SHALL guardar a submissão original cifrada, inclusive as respostas que ficaram sem incorporação, sob a alçada vigente do caso
- **AND** as versões da Anamnese SHALL manter a proveniência, e as solicitações do titular SHALL seguir o tratamento do FR-040.

#### Scenario: Anamnese indisponível e pré-anamnese disponível

- **WHEN** o interruptor vigente da Anamnese está desligado e a pré-anamnese continua disponível
- **THEN** a consulta clínica e a incorporação ficam suspensas, enquanto a gestão dos links e o formulário continuam sujeitos aos próprios controles de acesso.

#### Scenario: Acesso de outro perfil ou caso

- **WHEN** uma pessoa sem sessão e alçada vigentes ou sem vínculo com o caso tenta emitir, revogar, consultar ou incorporar
- **THEN** servidor e banco recusam a operação, inclusive por chamada direta.
- **AND** quando a perda de vínculo ou titularidade é confirmada antes da seleção transacional do relato, a chamada fica sem conteúdo clínico.

#### Scenario: Trilha sem conteúdo de saúde

- **WHEN** o sistema emite, revoga, recebe, lê ou incorpora um relato
- **THEN** audita a operação sem registrar token, conteúdo ou informante em claro na trilha.
