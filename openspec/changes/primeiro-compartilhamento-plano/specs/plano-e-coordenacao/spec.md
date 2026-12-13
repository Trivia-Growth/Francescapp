## ADDED Requirements

### Requirement: Primeiro compartilhamento do Plano do caso

O sistema SHALL permitir ao publicador autorizado preparar casos sem objetivo público histórico e compartilhar a versão vigente interna aprovada por ação explícita. O publicador SHALL ser Administradora autorizada ou CM titular vigente com vínculo e alçada de aprovação. A publicação SHALL preservar o objetivo aprovado e identificar aprovador e publicador separadamente.

#### Scenario: Publicar a versão aprovada para a família

- **WHEN** o publicador autorizado confirma o compartilhamento no caso preparado da versão vigente aprovada
- **THEN** o sistema grava a versão pública com trilha da aprovação, e a família com vínculo vigente lê apenas os objetivos vigentes compartilhados do seu caso

#### Scenario: Impedir a publicação sem as duas autorizações

- **WHEN** outro profissional, CM sem alçada, conta desvinculada ou solicitação para versão obsoleta, não aprovada ou de outro caso tenta publicar
- **THEN** o sistema recusa a publicação e mantém o conteúdo fora da audiência familiar

#### Scenario: Separar conflito de versão e perda de acesso

- **WHEN** a preparação ou publicação é recusada por conflito ou por perda exclusiva da alçada de escrever
- **THEN** a tela reconfirma a leitura, exibe a versão atual autorizada e oferece a ação permitida
- **AND** se a leitura for negada ou sessão ou caso mudar, a tela retira o conteúdo anterior e ignora a resposta tardia

#### Scenario: Conservar histórico e fluxo de revisão

- **WHEN** houver conteúdo compartilhado antes da mudança, revisão registrada ou a versão vigente voltar a interna
- **THEN** o sistema preserva as versões e as regras vigentes de acesso e revisão, sem usar histórico para republicar um objetivo retirado

#### Scenario: Manter a gravação ordinária conforme adoção

- **WHEN** alguém grava um objetivo em um caso preparado ou fora da adoção
- **THEN** o caso preparado mantém a audiência interna na gravação ordinária e o caso fora da adoção conserva a operação anterior
