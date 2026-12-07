## ADDED Requirements

### Requirement: Várias sessões por conta, com teto e saída independente

Uma conta SHALL poder manter mais de uma sessão vigente ao mesmo tempo, em abas do mesmo navegador ou em aparelhos diferentes, até o teto de 5 sessões vigentes por conta. Ao admitir uma sessão além do teto, o sistema SHALL encerrar a sessão mais antiga pela admissão, manter a nova e registrar o encerramento na auditoria. A saída SHALL encerrar só a sessão de quem saiu. Revogar a conta, trocar o perfil ou encerrar o vínculo SHALL valer para todas as sessões da conta no pedido seguinte. Uma entrada nova no mesmo navegador SHALL NOT expirar o cookie de outra aba enquanto as sessões do navegador couberem no orçamento do cabeçalho `Cookie`.

#### Scenario: duas sessões convivem

- **WHEN** a mesma conta entra numa segunda aba do mesmo navegador ou em outro aparelho
- **THEN** as duas sessões são aceitas nos pedidos seguintes, e a entrada da segunda não expira o cookie da primeira

#### Scenario: sair numa sessão não derruba a outra

- **WHEN** a pessoa sai numa das sessões
- **THEN** só aquela sessão passa a ser recusada; a outra continua, e uma sessão não consegue encerrar outra

#### Scenario: teto de sessões

- **WHEN** a conta é admitida numa sexta sessão vigente
- **THEN** a sessão admitida há mais tempo é encerrada e recusada no pedido seguinte, a nova fica, e o encerramento fica auditado como `encerrar_sessao_excedente`

#### Scenario: revogação, perfil ou vínculo

- **WHEN** a conta é revogada, o perfil muda ou o vínculo com o caso é encerrado
- **THEN** todas as sessões da conta perdem o acesso correspondente no pedido seguinte

#### Scenario: cookies além do orçamento do navegador

- **WHEN** a entrada nova, somada às sessões das outras abas, passaria do orçamento de bytes
- **THEN** saem os cookies das sessões que renovaram há mais tempo, até caber, e a aba cuja sessão saiu volta à entrada
