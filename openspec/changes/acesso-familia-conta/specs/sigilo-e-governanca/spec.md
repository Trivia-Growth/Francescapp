# Spec Delta

## ADDED Requirements

### Requirement: Vínculo de conta Família pela equipe (FR-037, decisão D3)

**Fase de origem**: Inicial.

A Administradora, ou o CM responsável pelo caso, SHALL poder dar a uma conta Família já ativa acesso a um caso informando o e-mail dessa conta, listar e encerrar esses acessos. A autorização SHALL ser conferida no servidor e no banco a cada operação, toda operação e recusa SHALL ficar auditada com responsável, data e motivo, e o encerramento SHALL ter efeito imediato. O convite por e-mail NÃO SHALL ser usado nem destravado por este caminho.

#### Scenario: CM responsável dá acesso a uma conta Família ativa
- **WHEN** o CM responsável informa o e-mail de uma conta Família confirmada pelo código e um motivo
- **THEN** a conta passa a ver o caso e a operação fica auditada como permitida

#### Scenario: Sem alçada no caso
- **WHEN** um profissional que não é o CM responsável, um CM de outro caso ou a própria família tenta listar, dar ou encerrar acesso, inclusive pela API
- **THEN** a operação é recusada sem efeito e a recusa fica auditada

#### Scenario: Encerrar acesso
- **WHEN** a Administradora ou o CM responsável encerra o acesso de uma conta Família com motivo
- **THEN** a família deixa de ver o caso no pedido seguinte e o mesmo id não reabre o acesso

### Requirement: Conta interna mantém a senha após a confirmação por código

**Fase de origem**: Inicial.

Uma conta interna criada pela Administradora com senha SHALL continuar entrando com essa senha depois de confirmar o e-mail pelo código, e NÃO SHALL entrar por senha antes do código.

#### Scenario: Senha depois do código
- **WHEN** a conta confirma o e-mail pelo código e entra com a senha definida na criação
- **THEN** a sessão é admitida

#### Scenario: Senha antes do código
- **WHEN** a conta tenta entrar com a senha antes de confirmar o código
- **THEN** a entrada é recusada e nenhuma sessão de aplicação é criada
