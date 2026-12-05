## MODIFIED Requirements

### Requirement: FR-094 — Conta de perfil Financeiro, só financeira e sem acesso clínico

O sistema SHALL oferecer o perfil de conta `financeiro`. A conta desse perfil SHALL ler e registrar o financeiro do cuidado (valor por turno, despesa com comprovante e apuração de repasse) de todos os casos sem vínculo de caso, e SHALL ser negada no servidor e no banco em Diário, Anamnese, Plano de cuidado, Saúde, Meu turno, Tarefas e Carteira, mesmo que exista vínculo de caso para ela. A escolha de profissional, responsável e caso SHALL ser por nome. A conversão de uma conta profissional marcada no financeiro em conta `financeiro` SHALL ser ato explícito do Administrador, recusado enquanto a conta tiver vínculo de caso vigente; nenhuma conta muda de perfil sozinha. A conta do Financeiro SHALL poder entrar também por e-mail e senha, criada pelo Administrador em Configuração › Acessos com a função `financeiro` e o método e-mail e senha (por Google, o caminho segue o convite de Equipe), com os mesmos controles das demais contas internas (reserva atestada, confirmação do e-mail antes da primeira entrada, concessão e sessão próprias, revogação e auditoria) e o mesmo escopo só financeiro.

Fase: Evolução. Origem: decisão D1 do dono de 04/12/2026; entrada por e-mail e senha pela pendência do #219 (Orca 27, 05/12/2026).

#### Scenario: SC-094-A — Financeiro opera todos os casos sem vínculo

- **WHEN** a conta do Financeiro consulta despesas de dois casos sem vínculo com nenhum deles
- **THEN** recebe as despesas dos dois, registra despesa com comprovante, consulta valor por turno e apuração, e cada leitura fica auditada.

#### Scenario: SC-094-B — Financeiro não alcança conteúdo clínico

- **WHEN** a conta do Financeiro, mesmo com um vínculo de caso forçado, pede Diário, Anamnese, Plano, Saúde, Tarefas ou Meu turno
- **THEN** o banco recusa com `sem_permissao` ou privilégio insuficiente, enquanto um profissional vinculado lê os mesmos registros.

#### Scenario: SC-094-C — Outros perfis seguem fora do financeiro

- **WHEN** um profissional sem a marca, uma família ou um profissional marcado fora do caso vinculado pede o financeiro
- **THEN** recebe `sem_permissao` auditado, e o profissional marcado continua vendo só os casos vinculados.

#### Scenario: SC-094-D — Conversão só pelo Administrador

- **WHEN** o Administrador converte uma conta profissional marcada sem vínculo vigente, na versão mostrada
- **THEN** a conta passa a `financeiro`, perde a marca, tem as sessões abertas encerradas e a repetição da mesma chave é reconhecida; a conta com vínculo vigente, a versão divergente, a conta sem marca e qualquer ator que não seja Administrador são recusados.

#### Scenario: SC-094-E — Escolha por nome sem dado clínico

- **WHEN** a conta do Financeiro abre a área financeira
- **THEN** escolhe profissional, responsável e caso pelo nome, e o catálogo traz só identificador, nome, perfil e se a pessoa está ativa, sem e-mail nem conteúdo do caso.

#### Scenario: SC-094-F — Conta interna do Financeiro por e-mail e senha

- **WHEN** o Administrador cria em Configuração › Acessos uma conta interna com a função `financeiro`, e a pessoa confirma o e-mail e entra por e-mail e senha
- **THEN** a sessão traz o perfil e a função `financeiro`, a conta opera o financeiro de todos os casos sem vínculo e é negada no clínico como em SC-094-A e SC-094-B; antes da confirmação do e-mail a entrada é recusada; quem não é Administrador não cria a conta, e a reserva gerenciada com função `financeiro` por Google é entrada inválida; revogar a concessão ou desativar a conta corta o financeiro e a entrada nova; revogar, encerrar ou expirar uma sessão corta só aquela sessão; e-mail trocado ou desconfirmado no Auth, OTP no lugar da senha e sessão de outra pessoa são negados; a conversão continua recusada para conta de acesso gerenciado.
