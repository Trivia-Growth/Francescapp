## ADDED Requirements

### Requirement: Sistema visual com escala delicada

Na fase Inicial, a interface SHALL oferecer os oito papéis tipográficos documentados em `DESIGN.md`, com peso regular para leitura e peso médio para identificação. A escala SHALL manter o foco perceptível em controles interativos e a leitura confortável em tela estreita.

#### Scenario: Escala ajustada à tela

- **WHEN** a pessoa consulta a interface a 1440 px ou 390 px
- **THEN** o corpo padrão apresenta 15 px ou 16 px respectivamente
- **AND** o título editorial de página usa peso 500 e apresenta 32 px ou 28 px respectivamente
- **AND** os campos de digitação em toque preservam 16 px e controles mantêm alvo de 44 px no toque

#### Scenario: Página anunciada com foco de teclado preservado

- **WHEN** a navegação transfere programaticamente o foco ao título da nova página
- **THEN** o título segue focado, sem contorno visual
- **AND** na tabulação o controle focado apresenta indicação visível

#### Scenario: Comparação auditável

- **WHEN** a escala compartilhada muda
- **THEN** o contrato visual, a verificação de acessibilidade e as capturas do atlas a 1440 px e 390 px acompanham a lista das propriedades computadas que mudaram
