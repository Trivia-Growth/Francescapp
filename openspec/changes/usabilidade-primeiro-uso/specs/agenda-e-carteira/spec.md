## MODIFIED Requirements

### Requirement: FR-026 — Mostrar carteira filtrável por responsável, situação do acompanhamento, revisão e

**Fase de origem**: Inicial.

O produto SHALL mostrar a carteira filtrável por responsável, situação do acompanhamento, revisão e pendências. Cada sinal operacional SHALL ter um motivo visível. Quando o sinal indicar informação insuficiente porque a periodicidade ainda não foi acordada, as telas desta fatia SHALL mostrar “Frequência a combinar” no lugar dos motivos detalhados do serviço. O estado continua disponível nos filtros e nenhum sinal representa classificação clínica automática.

#### Scenario: Condição de aceite FR-026

- **WHEN** a equipe consulta a carteira autorizada
- **THEN** pode filtrar por responsável, situação do acompanhamento, revisão e pendências e vê a explicação de cada sinal operacional, incluindo o estado de informação insuficiente.

#### Scenario: Frequência ainda não combinada

- **WHEN** a equipe encontra um caso com informação insuficiente por falta de periodicidade na carteira, no Seu dia, na Visão ou nas Pendências
- **THEN** vê “Frequência a combinar” como explicação do estado, sem repetir os motivos brutos do serviço.

#### Scenario: Motivo de outros sinais operacionais

- **WHEN** a pessoa encontra um sinal em dia ou que pede atenção
- **THEN** vê os motivos do sinal junto ao estado.

### Requirement: FR-028 — Diferenciar situações operacionais das sinalizações clínicas feitas por profissional. Verde

**Fase de origem**: Inicial.

O produto SHALL diferenciar situações operacionais das sinalizações clínicas feitas por profissional. Verde ou “em dia” significa compromissos operacionais em dia, sem implicar ausência de risco clínico. A interface SHALL apresentar o aviso operacional uma vez por superfície visível com sinais, inclusive na carteira alternativa, em lugar de repeti-lo em cada cartão ou linha.

#### Scenario: Condição de aceite FR-028

- **WHEN** um sinal operacional verde ou “em dia” é exibido
- **THEN** a superfície informa que o sinal trata de compromissos operacionais e que ele não indica ausência de risco clínico.

#### Scenario: Aviso operacional na tela

- **WHEN** uma tela da carteira, do Seu dia, da Visão ou de Pendências mostra sinais operacionais
- **THEN** o aviso está disponível na própria superfície, inclusive a leitores de tela, e não se repete em cada sinal.
