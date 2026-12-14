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

#### Scenario: Componentes se adequam ao ponteiro

- **WHEN** a pessoa interage com um controle base de uma linha
- **THEN** botões e campos padrão apresentam mínimo de 38 px a partir de 64 rem com ponteiro fino e de 44 px em tela estreita ou com ponteiro grosseiro
- **AND** as abas apresentam mínimo de 40 px em tela ampla com ponteiro fino e 44 px nas demais, com traço e peso distinguindo a aba escolhida
- **AND** o foco de teclado é visível e caixas, chaves e rótulos de acionamento preservam a semântica e o alvo no toque

#### Scenario: Estado visual é compreensível sem cor

- **WHEN** um componente base mostra situação, erro, vazio ou opção desmarcada
- **THEN** texto, forma e nome acessível identificam o estado, com contraste e preferência por movimento reduzido preservados


#### Scenario: Casca e índice administrativo preservam a identificação e os alvos

- **WHEN** a pessoa usa o menu global ou o índice de Administração
- **THEN** os itens apresentam no mínimo 44 px em tela estreita ou com ponteiro grosseiro
- **AND** em tela a partir de 64 rem com ponteiro fino, o menu global e o índice amplo usam respectivamente 40 e 34 px
- **AND** peso, filete e fundo distinguem o destino ativo, e o foco de teclado permanece visível
