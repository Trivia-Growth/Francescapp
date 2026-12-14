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

### Requirement: Confirmação e gravação de permissões administrativas

Na fase Inicial, as telas administrativas SHALL apresentar o nome cadastrado acima do e-mail quando ambos estiverem disponíveis. Na ausência do nome, a interface SHALL usar a identificação existente. Alterações de permissões administrativas SHALL preservar as verificações de sessão, autorização e versão dos serviços existentes.

#### Scenario: Visualizar e confirmar uma alteração séria

- **WHEN** a pessoa aciona a chave de acesso ao financeiro, de aprovação de plano de crise ou de aprovação de objetivos
- **THEN** um diálogo descreve quem receberá ou perderá a permissão e conserva o foco dentro dele
- **AND** cancelar ou pressionar Esc retorna o foco ao controle sem enviar alteração
- **AND** aceitar atualiza a chave enquanto envia uma gravação e anuncia “Salvo” após confirmação do servidor

#### Scenario: Resultado incerto ou alteração recusada

- **WHEN** uma gravação confirmada falha ou tem resposta incerta
- **THEN** a chave volta ao último valor confirmado e a interface anuncia o motivo da recusa ou, se o resultado é incerto, “Conferindo…” enquanto relê e “Não foi possível confirmar.” enquanto aguarda uma nova consulta
- **AND** quando a leitura do servidor confirma o valor desejado a região viva anuncia “Salvo” e, quando confirma o anterior, anuncia “Não foi salvo. Tente de novo.”
- **AND** uma falha de rede conserva a escolha para repetição explícita com a mesma chave e versão da operação
- **AND** um envio concorrente é bloqueado e confirmações novas, mudanças opostas e pessoas diferentes usam chaves distintas

#### Scenario: Dar ou encerrar acesso

- **WHEN** a pessoa chega à revisão final de Dar acesso ou solicita o encerramento de um acesso da família
- **THEN** uma confirmação para o pedido atual identifica quem e quais os efeitos antes de escrever e é operável por teclado
- **AND** só aceita a ação após confirmação e validação dos dados obrigatórios existentes
- **AND** o encerramento é anunciado e o foco volta à lista quando a linha perde o botão
- **AND** uma sessão sem autorização continua recebendo a recusa do serviço existente
