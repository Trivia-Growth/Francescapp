## ADDED Requirements

### Requirement: Token de acesso verificado localmente na Edge

Com `FFCM_TOKEN_LOCAL` ligado, a Edge SHALL verificar o token de acesso localmente, contra o JWKS público do projeto mantido em memória, sem consultar o serviço de login por pedido. SHALL aceitar só algoritmo assimétrico da lista (ES256), emissor do projeto, audiência e papel `authenticated`, `sub` e `session_id` válidos e vida dentro do teto. A verificação local SHALL NOT substituir a admissão da sessão no banco, na transação do dado.

#### Scenario: token autêntico e vigente

- **WHEN** chega um token ES256 do projeto, dentro da validade, com `session_id` igual ao `x-sessao`
- **THEN** a Edge segue para a RPC sem ida ao serviço de login, e a RPC confere a sessão no banco

#### Scenario: token forjado ou de outra origem

- **WHEN** o token usa `alg none`, HS256, chave embutida, `kid` que o JWKS não publica, outro emissor, outra audiência ou papel diferente de `authenticated`
- **THEN** a resposta é 401, sem RPC

#### Scenario: JWKS indisponível

- **WHEN** o JWKS não pode ser obtido e não há cópia válida em memória
- **THEN** a resposta é 503, sem apagar o cookie e sem conceder acesso

#### Scenario: rotação de chave

- **WHEN** o projeto publica uma chave nova e passa a assinar com ela
- **THEN** tokens das duas chaves publicadas são aceitos e nenhuma sessão cai

### Requirement: Renovação do token em segundo plano sem expor credencial

A aba SHALL renovar o acesso por `POST /api/auth/renovar` antes do vencimento, sem ver o token nem o refresh, que ficam só no cookie HttpOnly. A renovação SHALL exigir origem do app, corpo `{}` e `x-sessao` da sessão do token, SHALL admitir a sessão no banco depois do giro e SHALL apagar o cookie quando a sessão tiver acabado. A aba SHALL fazer no máximo uma renovação por vez e repetir uma leitura recusada no máximo uma vez.

#### Scenario: token perto de vencer

- **WHEN** faltam menos de 3 minutos para o vencimento e a sessão segue vigente no banco
- **THEN** o refresh gira uma vez, o cookie é regravado e a resposta traz só `expira_em`

#### Scenario: saída ou conta revogada

- **WHEN** a pessoa saiu ou a conta foi revogada
- **THEN** a renovação responde 401 e apaga o cookie, e o dado já era negado pelo banco desde a revogação

#### Scenario: outro site tenta renovar

- **WHEN** o pedido chega com `Origin` de outro site, corpo diferente de `{}` ou `x-sessao` ausente
- **THEN** a resposta é 422, sem girar o refresh

#### Scenario: recusa persistente

- **WHEN** uma leitura recusada já foi repetida depois de uma renovação
- **THEN** a aba não renova de novo e devolve a recusa
