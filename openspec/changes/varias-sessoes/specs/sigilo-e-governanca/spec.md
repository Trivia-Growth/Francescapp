## ADDED Requirements

### Requirement: Várias sessões por conta, com teto e saída independente

Uma conta SHALL poder manter até 5 sessões vigentes, em abas do mesmo navegador ou em aparelhos diferentes. A saída SHALL encerrar só a sessão de quem saiu. A revogação da conta, a troca de perfil e o encerramento do vínculo SHALL valer para todas as sessões no pedido seguinte. O sistema SHALL auditar a admissão e o encerramento das sessões.

#### Scenario: duas sessões convivem

- **WHEN** a mesma conta entra numa segunda aba do mesmo navegador ou em outro aparelho
- **THEN** as duas sessões são aceitas nos pedidos seguintes, e a entrada da segunda não expira o cookie da primeira

#### Scenario: sair numa sessão não derruba a outra

- **WHEN** a pessoa sai numa das sessões
- **THEN** só aquela sessão passa a ser recusada, inclusive nas outras abas que a compartilham. Abas e aparelhos com sessões distintas continuam, e o servidor recusa a saída para um alvo diferente da sessão do token

#### Scenario: teto de sessões

- **WHEN** a conta é admitida numa sexta sessão vigente
- **THEN** a sessão admitida há mais tempo é encerrada e recusada no pedido seguinte, a nova fica, e o encerramento fica auditado como `encerrar_sessao_excedente`

#### Scenario: revogação, perfil ou vínculo

- **WHEN** a conta é revogada, o perfil muda ou o vínculo com o caso é encerrado
- **THEN** todas as sessões da conta perdem o acesso correspondente no pedido seguinte

#### Scenario: cookies além do orçamento do navegador

- **WHEN** a entrada nova, somada às sessões das outras abas, passaria do orçamento de bytes
- **THEN** saem os cookies das sessões que renovaram há mais tempo, até caber, e a aba cuja sessão saiu volta à entrada. Quando a credencial de uma sessão descartada da própria conta ainda é válida, a Edge tenta encerrá-la pela RPC de saída, que audita o encerramento

#### Scenario: operações simultâneas no mesmo navegador

- **WHEN** abas com o frontend atualizado iniciam entradas, retornos Google, renovações ou saídas simultâneas
- **THEN** cada mutação de cookies usa o estado deixado pela operação anterior, cookies encerrados saem antes da seleção por tamanho e uma sessão que ultrapassaria sozinha 10 KiB é recusada

#### Scenario: avisos no mesmo aparelho

- **WHEN** uma sessão sai ou é encerrada pelo teto ou descarte
- **THEN** ela deixa de receber avisos e de poder alterar a inscrição. Uma sessão vigente pode continuar usando a assinatura compartilhada e desligá-la explicitamente
