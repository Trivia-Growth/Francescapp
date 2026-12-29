## ADDED Requirements

### Requirement: Incorporação do relato do Portal à Anamnese para FR-003

Na fase Inicial, a Anamnese SHALL permitir ao CM titular com vínculo vigente, ou à Administradora ativa, incorporar explicitamente o relato que a família enviou pelo Portal, preservando o original.

#### Scenario: Listar e ler os relatos enviados

- **WHEN** o CM titular ou a Administradora abre "Relatos enviados pela família" na Anamnese de um caso
- **THEN** vê os relatos do caso com data de envio e marca de "já está na Anamnese", sem conteúdo na lista
- **AND** ao ler um relato vê os enunciados e rótulos das escolhas conforme recebidos e a observação íntegra, com a explicação de que incorporar copia o relato e mantém o original. O formato narrativo anterior continua legível.

#### Scenario: Incorporar o relato

- **WHEN** quem tem a alçada confirma a incorporação de um relato ainda não incorporado
- **THEN** a Anamnese ganha uma versão nova com uma entrada na seção "Relato da família durante o caso", com as perguntas respondidas, os rótulos selecionados e o texto da família, fonte "Portal da família", data do envio e referência imutável ao original
- **AND** a marca de incorporação e a versão nova são gravadas juntas, ou nenhuma delas; a auditoria registra a operação sem conteúdo.

#### Scenario: Incorporar de novo ou em disputa

- **WHEN** o mesmo relato é incorporado de novo, inclusive após resposta perdida ou por duas pessoas ao mesmo tempo
- **THEN** nenhuma versão nova é gravada e a tela informa que o relato já está na Anamnese
- **AND** se a Anamnese mudou enquanto a pessoa lia, a incorporação é recusada sem marca e pode ser repetida.

#### Scenario: Quem não tem a alçada

- **WHEN** um profissional que não é o CM titular, o ex-CM depois da troca de titularidade, o financeiro ou a família tenta listar, ler ou incorporar
- **THEN** servidor e banco SHALL recusar, inclusive por chamada direta, sem indicar a existência de dados.

#### Scenario: O original não muda

- **WHEN** um relato é incorporado, editado depois na Anamnese ou a incorporação é recusada
- **THEN** o original enviado pela família continua igual, e alterá-lo ou apagá-lo é recusado pelo banco.
