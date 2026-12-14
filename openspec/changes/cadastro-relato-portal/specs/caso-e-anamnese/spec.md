## ADDED Requirements

### Requirement: Conferência de cadastro e relato autenticado para FR-001 e FR-003

Na fase Inicial, o Portal SHALL oferecer a conferência dos dados já disponíveis à conta familiar vinculada e o envio textual à revisão clínica do CM autorizado.

#### Scenario: Conferir os dados e retomar a preparação

- **WHEN** uma conta familiar ativa com vínculo vigente abre o cadastro do caso selecionado
- **THEN** a pessoa confere nome e nome de preferência da projeção familiar vigente e pode avançar para o relato
- **AND** o servidor guarda a passagem pela conferência e o texto salvo em rascunho próprio da conta e caso, disponível em nova sessão autorizada da mesma conta
- **AND** o cadastro oficial mantém sua fonte de edição.


#### Scenario: Retomar após perda da resposta ao salvar

- **WHEN** a conta perdeu a resposta de uma gravação e repete a mesma chave de comando, revisão esperada e texto
- **THEN** servidor e banco SHALL verificar novamente a alçada e recuperar a confirmação, se ainda corresponder à revisão gravada
- **AND** corpo diferente para a mesma confirmação é recusado, e uma revisão concorrente mais recente exige consulta antes de nova edição.

#### Scenario: Enviar e recuperar o comprovante

- **WHEN** a conta envia explicitamente uma revisão salva e válida do próprio rascunho
- **THEN** o servidor SHALL registrar o original textual cifrado e imutável, com autoria autenticada, origem Portal, data e versão
- **AND** a repetição da mesma operação, inclusive concorrente ou após resposta perdida, devolve o mesmo comprovante enquanto a alçada estiver vigente
- **AND** uma revisão ultrapassada ainda sem envio é recusada, preservando o rascunho mais recente.

#### Scenario: Acesso por outra conta, outro caso ou vínculo revogado

- **WHEN** uma conta em outro caso, outra conta familiar do mesmo caso, ou uma sessão com acesso revogado tenta recuperar, gravar ou enviar rascunho alheio ou obter seu comprovante
- **THEN** servidor e banco SHALL impedir o acesso, inclusive por chamada direta, sem indicar a existência de dados alheios
- **AND** o Portal descarta o conteúdo temporário quando perde a alçada ou o contexto muda.

#### Scenario: Novo vínculo depois de revogação

- **WHEN** a família recebe um novo vínculo após perder o acesso anterior ao mesmo caso
- **THEN** a preparação do vínculo novo SHALL começar sem texto do vínculo anterior
- **AND** nenhum comando do vínculo revogado recupera recibo ou altera registros do vínculo novo, e o original já aceito conserva a referência e a alçada clínica.

#### Scenario: Revisão do original pelo CM

- **WHEN** o CM titular com sessão e vínculo vigentes abre o relato na Anamnese disponível
- **THEN** pode ler original, autor, origem Portal, data e versão para revisão clínica, sem receber o rascunho
- **AND** eventual incorporação é explícita e preserva o original, inclusive o texto que ficar de fora, sob a alçada vigente
- **AND** outra pessoa ou ex-CM sem alçada é recusado e a auditoria registra a operação sem conteúdo do relato.
