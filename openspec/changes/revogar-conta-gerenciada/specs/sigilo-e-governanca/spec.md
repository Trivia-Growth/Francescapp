# Spec Delta

## ADDED Requirements

### Requirement: Revogar e reativar conta gerenciada (FR-037)

**Fase de origem**: Inicial.

A Administradora SHALL poder revogar e reativar uma conta gerenciada, sempre com motivo. A revogação SHALL encerrar na hora as sessões ativas da conta, na aplicação e no Auth, e impedir nova entrada até a reativação. A operação, inclusive a recusa, SHALL ficar auditada com responsável, data e motivo. O CM responsável NÃO SHALL revogar conta, apenas vínculo de caso. A última Administradora com entrada válida, inclusive a própria, e a conta técnica NÃO SHALL ser revogadas.

#### Scenario: Sessão ativa cai na revogação
- **WHEN** a Administradora revoga uma conta com sessão aberta
- **THEN** o pedido seguinte dessa sessão é recusado, a renovação no Auth falha e uma nova entrada é recusada

#### Scenario: Sem alçada
- **WHEN** o CM responsável, outro profissional, a família ou a própria conta tenta revogar ou reativar, inclusive pela API
- **THEN** a operação é recusada sem efeito e a recusa fica auditada

#### Scenario: Última Administradora e conta técnica
- **WHEN** a revogação deixaria o sistema sem nenhuma Administradora com entrada válida, ou o alvo é a conta técnica
- **THEN** a operação é recusada e nada muda, inclusive quando duas Administradoras tentam revogar uma à outra ao mesmo tempo

#### Scenario: Reativação
- **WHEN** a Administradora reativa uma conta revogada, com motivo
- **THEN** a conta volta ao estado anterior e entra de novo, as sessões encerradas continuam encerradas e os vínculos de caso permanecem como estavam
