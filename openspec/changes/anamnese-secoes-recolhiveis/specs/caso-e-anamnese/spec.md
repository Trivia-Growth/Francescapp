## MODIFIED Requirements

### Requirement: FR-003 — Oferecer anamnese de coordenação em seções, com preenchimento gradual e

**Fase de origem**: Inicial.

O produto SHALL oferecer anamnese de coordenação em seções, com preenchimento gradual e estados “informado”, “desconhecido”, “não se aplica” ou “pendente”, fonte e data. A case manager deve localizar as seções incompletas. A rota completa da ficha SHALL mostrar as seções em uma página, recolhidas na entrada e com abertura e fechamento independentes.

#### Scenario: Condição de aceite FR-003

- **WHEN** a funcionalidade FR-003 for exercida no contexto e com as autorizações descritos no requisito
- **THEN** a case manager SHALL localizar as seções incompletas e preencher respostas com estado, fonte e data conforme o fluxo vigente.

#### Scenario: Roteiro aplicável em caso novo

- **WHEN** uma conta com edição abre a rota completa, inclusive quando a Anamnese está vazia
- **THEN** a ficha SHALL mostrar os títulos das seções do roteiro com perguntas aplicáveis e das seções já registradas, inclusive quando estas estão sem campos e sem respostas, com inclusão deliberada de cada sugestão
- **AND** abrir ou recolher seções SHALL manter rascunho e pendências e dispensar consultas adicionais e escrita.

#### Scenario: Salvamento ou correção com seção recolhida

- **WHEN** a conta altera entradas em mais de uma seção e fecha uma delas antes de salvar
- **THEN** o formulário SHALL enviar todos os campos editados no salvamento único vigente
- **AND** acrescentar uma pergunta ou identificar erro focal SHALL revelar a seção pertinente sem descartar outras entradas.

#### Scenario: Leitura, revogação e cadastro guiado

- **WHEN** uma conta usa a Anamnese conforme sua autorização de caso
- **THEN** a leitura administrativa SHALL agrupar apenas as entradas retornadas pelo fluxo autorizado, e a recusa ou revogação SHALL continuar seguindo o descarte vigente
- **AND** no cadastro guiado SHALL permanecer a apresentação e gravação por passo.
