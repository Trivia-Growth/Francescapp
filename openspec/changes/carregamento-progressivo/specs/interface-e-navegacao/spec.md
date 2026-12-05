## ADDED Requirements

### Requirement: Abertura progressiva da casca

Quando a aba guarda um acesso, a abertura SHALL pedir a consulta de sessão antes de avaliar o pacote principal e SHALL mostrar a forma da casca, sem dado, até a sessão ser confirmada ou recusada. A resposta antecipada SHALL ser usada no máximo uma vez, só pela consulta de sessão com o mesmo caminho, modo e fluxo, e SHALL passar pela mesma validação da consulta comum. Cada região da tela SHALL reservar o espaço do conteúdo enquanto carrega e SHALL carregar de forma independente das demais.

#### Scenario: sessão presumida confirmada

- **WHEN** a aba guarda modo e fluxo de acesso e a sessão é confirmada
- **THEN** a tela de entrada não aparece, a consulta de sessão sai uma única vez, nenhum dado é entregue ou pintado antes da confirmação e não sai leitura além das antecipações já existentes

#### Scenario: sessão expirada na abertura

- **WHEN** a consulta antecipada responde 401
- **THEN** a forma da casca sai, a tela de entrada volta e nenhuma leitura de dado é feita

#### Scenario: outra conta ou outro fluxo

- **WHEN** a resposta antecipada traz outra sessão, ou o fluxo da aba mudou antes da adoção
- **THEN** a resposta é recusada ou descartada, e a aba segue o caminho comum de recusa ou de nova consulta

#### Scenario: sem acesso guardado

- **WHEN** a aba não guarda acesso, ou o retorno do Google não corresponde ao fluxo da aba
- **THEN** nada é pedido antes da casca e a tela de entrada aparece como antes

#### Scenario: barra da família estável

- **WHEN** a família com uma pessoa vinculada abre o app e a lista de vínculos ainda está em leitura, ou o Portal está montando
- **THEN** a barra mantém a altura do começo ao fim, com o título e o caminho disponíveis ao leitor de tela

#### Scenario: título da barra fora da entrada

- **WHEN** a família abre direto uma rota que não depende da lista de vínculos, ou a lista falha
- **THEN** o título da barra aparece normalmente

#### Scenario: primeira dobra da Central

- **WHEN** a Administradora abre a Central e os avisos ainda não responderam
- **THEN** casos em atenção e indicadores já são pedidos, cada um com sua espera com forma, e a falha de um não derruba o outro
