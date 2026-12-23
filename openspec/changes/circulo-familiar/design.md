## Context

FR-002 e FR-124 separam relações, permissões e publicação. O círculo não alimenta a versão da Rede.

## Goals / Non-Goals

Registrar e listar, sem editar, publicar, convidar nem alterar contatos ou avisos.

## Decisions

- Portal e equipe usam caminhos distintos. A Edge valida origem, sessão, perfil e corpo fechado. A RPC atestada revalida sessão, caso e vínculo sob trava, com RLS forçada, sem grant de tabela para clientes.
- A autoria vem da sessão e é identificada pela conta na equipe. Nome e tipo seguem juntos no cofre com domínio próprio por caso e registro. O Portal não recebe identificadores de terceiros.
- Sem habilitação externa nesta fase. A entrada da Edge nasce desligada.

## Risks / Trade-offs

Troca de conta, caso ou envelope pode expor relações. Conferir autor e caso antes de abrir o envelope e repetir a verificação na persistência. Revogação exige nova autorização em cada operação. A prova integrada de RLS e a revisão independente ficam para a próxima etapa.
