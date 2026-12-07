# Proposta — caderno-v2-fluxos-e-telas (item 35)

## Por quê

A primeira execução do caderno de teste v2 (07/12/2026, produção, contas `agenda+…` e casos
[TESTE]) achou defeitos de fluxo e de tela que atrapalham o uso diário sem quebrar permissão.
Esta frente corrige os de fluxos e telas: A5 (turno sem "não cobrar"), A7 (contato com tarefa
barrado pela trava de Tarefas), A8 ("Conferir e liberar" a cada salvamento), A9 (Equipe com
acesso trava a tela e a recarga dá "sem acesso"), A11 ("Ajustar regra" não leva à regra) e os
itens Incomoda I1–I21 que couberem sem decisão nova.

## O que muda

- Em PRs pequenos a partir de `origin/main`, cada um com teste por defeito e capturas antes e
  depois a 390 e 1440 px.
- Sem rota, migration ou permissão nova: as correções reaproveitam as rotas e protocolos
  existentes. A5 fica registrado também em `financeiro-fechar-mes` (cenário novo no delta).

## Fora do escopo

B1 (Administradora sem vínculo no Diário: decisão do dono), A1–A4, A6, A10 (outras frentes) e
qualquer item Incomoda que dependa de decisão de produto; esses ficam listados no estado.
