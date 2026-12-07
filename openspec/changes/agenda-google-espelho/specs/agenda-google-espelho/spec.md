## ADDED Requirements

### Requirement: Espelho institucional por profissional

A Fase 1 do item 38 SHALL espelhar os compromissos do caso (FR-104) e a escala (FR-056) para calendários secundários individuais da conta institucional agenda@. A agenda SHALL ser compartilhada para leitura somente com o profissional elegível, ainda que sua entrada no FFCMApp seja por senha. Somente sessão administrativa vigente SHALL iniciar e finalizar o consentimento institucional.

#### Scenario: Consentimento institucional autorizado

- **WHEN** a Administradora em sessão válida consente no Google com a conta institucional prevista
- **THEN** a conexão fica disponível à sincronização e nenhuma credencial é entregue ao navegador.

#### Scenario: Consentimento recusado

- **WHEN** a solicitação vem de sessão sem perfil administrativo, com state expirado ou consumido, ou com outra conta Google
- **THEN** a conexão institucional não é criada nem substituída.

#### Scenario: Carga inicial com elegibilidade

- **WHEN** a primeira sincronização executa
- **THEN** enfileira somente compromissos previstos e turnos de escala vigentes ou futuros, com profissional ativo e vínculo atual com o caso
- **AND** o título leva o nome da pessoa acompanhada e a descrição usa somente tipo, horário, local ou modalidade e link para o sistema.

### Requirement: Convergência do espelho

O sistema SHALL registrar trabalho pendente na transação da alteração e processá-lo em lotes com retentativa. IDs Google SHALL ser derivados dos IDs das origens.

#### Scenario: Alteração, cancelamento e repetição

- **WHEN** o mesmo item é reenviado, alterado, cancelado ou passa a outro profissional
- **THEN** o calendário converge sem duplicação, removendo o evento cancelado ou o do responsável anterior e atualizando o evento elegível.

### Requirement: Isolamento e revogação do espelho

O servidor e o banco SHALL impedir leitura da fila, credenciais e mapeamentos por usuários comuns. A sincronização SHALL usar apenas o vínculo vigente com o caso e a conta profissional ativa.

#### Scenario: Revogação de acesso a um caso

- **WHEN** o profissional perde o vínculo com um caso
- **THEN** o compartilhamento é removido antes da exclusão seletiva dos eventos desse caso
- **AND** a leitura somente volta após a limpeza confirmada e se houver vínculos elegíveis
- **AND** falha de limpeza mantém a leitura suspensa e enfileira nova tentativa.

#### Scenario: Revogação da conta profissional

- **WHEN** a conta profissional é revogada
- **THEN** o compartilhamento é removido e envios ou retentativas não o recuperam enquanto vigorar a revogação.
