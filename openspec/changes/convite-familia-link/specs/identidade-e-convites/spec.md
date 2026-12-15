## ADDED Requirements

### Requirement: FR-051 — Entregar o convite individual por link copiável

Com o canal de link ligado, a Administradora SHALL poder autorizar o convite individual e receber um link de convite para enviar por conta própria, sem e-mail. O link SHALL ser mostrado uma única vez, com a validade efetiva e o aviso de que quem tiver o link entra como a família do caso. O banco SHALL guardar apenas o resumo do token. Gerar outro link SHALL invalidar o anterior; a Administradora SHALL poder desativar o link. Somente a Administradora SHALL gerar, listar e desativar links.

#### Scenario: Link gerado e aberto pela família
- **WHEN** a Administradora autoriza o e-mail da pessoa da família com o canal de link ligado
- **THEN** a tela SHALL mostrar o link uma vez, com copiar e validade, e a pessoa que abrir o link SHALL criar a senha (conta nova) ou entrar com a senha de sempre (conta existente) e abrir só o portal do caso autorizado

#### Scenario: Link usado, vencido, regenerado, desativado ou desconhecido
- **WHEN** alguém abre um link já usado, vencido, substituído, desativado, de convite cancelado ou que nunca existiu
- **THEN** o sistema SHALL responder da mesma forma, sem dizer qual é o caso, e SHALL orientar a pedir um novo link

#### Scenario: Perfil sem alçada e interruptor desligado
- **WHEN** outro perfil tenta gerar um link, ou a chave do banco ou a entrada da Edge estão desligadas
- **THEN** nenhum link SHALL ser gerado nem aberto, e desativar um link SHALL continuar possível
