## ADDED Requirements

### Requirement: Cadastro guiado do caso (FR-001 a FR-006)

Na fase Inicial, o sistema SHALL apresentar uma sequência de oito passos: Identificação, Responsáveis e rede próxima, Consentimentos e autorizações, Anamnese de identificação e história clínica, Anamnese emocional, funcional e familiar, Saúde, Rotina e recursos, Síntese e prioridades. Saúde é facultativa para a conclusão.

#### Scenario: Cadastro inicial e repasse

- **WHEN** a Administradora confirma a identificação, o CM e o prazo no passo 1
- **THEN** a confirmação do cadastro SHALL orientar a Administradora sobre o repasse e a etapa clínica SHALL ser conduzida pelo CM com vínculo vigente.

#### Scenario: Salvar, pular e retomar

- **WHEN** o CM salva um passo, pula outro ou sai
- **THEN** a navegação SHALL mostrar um passo por vez com dica e exemplo e preservar os registros confirmados
- **AND** a Visão SHALL oferecer retomada pelo primeiro passo obrigatório pendente e derivar o progresso dos registros vigentes. Uma falha de leitura SHALL aparecer como indisponibilidade e o guia SHALL preservar o aviso existente ao sair com alterações pendentes.

#### Scenario: Conferir os mínimos nos registros

- **WHEN** o guia consulta os registros confirmados
- **THEN** a rede SHALL contar com responsável legal ou indicação explícita de que a própria pessoa é responsável, e contexto SHALL conter rotina e pontos fortes
- **AND** os blocos da Anamnese SHALL usar as perguntas configuradas pertinentes, com fonte e data nos estados respondidos, inclusive desconhecido e não se aplica.

#### Scenario: Negar abertura clínica fora da coordenação vinculada

- **WHEN** Família, Financeiro, Administradora sem vínculo, outro profissional ou conta com vínculo revogado abre o endereço do guia clínico diretamente
- **THEN** a aplicação SHALL anunciar a recusa e não montar o guia. A autorização das leituras e gravações individuais SHALL continuar sendo aplicada no servidor e no banco.
