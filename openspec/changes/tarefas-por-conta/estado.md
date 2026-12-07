# Estado — tarefas-por-conta

**Atualizado em:** 06/12/2026 · **Branch:** `claude/tarefas-por-conta` · **Por:** Claude

## Onde está

As tarefas 1 a 3 estão implementadas e provadas localmente. Falta a revisão independente.

## Última tarefa concluída

- `tasks.md` 3. Telas.
- Evidências (06/12/2026):
  - `scripts/local/com-trava.sh banco scripts/testar-tarefa-atribuicao-producao-local.sh` saiu com código 0, sobre o esquema de produção mais as migrations novas, com as fases A a D:
    - A: CM e Administradora (sem vínculo) atribuem; o CM atribui a si mesmo. A consulta do caso por quem tem vínculo devolve só os nomes atribuídos, sem a lista elegível. "Minhas tarefas" acompanha a reatribuição.
    - B: recusados com auditoria e sem gravação o profissional não CM, o CM de outro caso, o titular sem vínculo, quem não tem vínculo, o Financeiro e a Administradora em "Minhas tarefas". Recusados como `responsavel_invalido` a conta sem vínculo, a Família, o Financeiro e a Administradora sem vínculo. Tarefa de outro caso dá `entrada_invalida`; versão vencida dá `conflito_versao`; sem atestado, recusa.
    - C: depois da revogação, `com_acesso=false`, a conta deixa de ser elegível e sai de "Minhas tarefas". Nenhum grant direto na tabela, e linhas imutáveis.
    - D: a Administradora lê as tarefas com o evento `permitido` e é recusada ao gravar. A profissional segue lendo; Família e Financeiro são recusados. Nenhum envelope antigo mudou (texto preservado).
  - Vitest: `web/tarefas-responsavel.test.tsx` (7), `web/tarefas-cuidado.test.ts`, `web/ficha-integrada.test.ts`, `netlify/functions/_shared/encaminhamento-api.test.ts` e os demais afetados passaram. `deno check` das funções `api` e `tarefas-cuidado` saiu com código 0. O `netlify.toml` foi regenerado e as duas regras novas reaproveitam variáveis de assinatura existentes.

## Próximo passo

- Revisão independente (tarefa 4) e, depois, ativação (tarefa 5).

## Bloqueadores

- Família na RPC de atribuição: a fixture SQL não admite sessão familiar pelo fluxo real, e a recusa observada é `nao_autenticado`, na admissão compartilhada e antes da auditoria. A recusa por perfil no corpo (`sem_permissao`) não foi exercitada com sessão familiar admitida.
- O rollback em `supabase/drafts/20261214800000_tarefa_atribuicao_rollback.sql` não foi exercitado.
- Prova conectada (pilha local e navegador) ainda não executada.

## Decisões vigentes nesta mudança

- As decisões 1 a 6 de `proposal.md` (coordenação, 06/12/2026).

## Pendente de confirmação do solicitante

- A conversão de registro do Diário em tarefa (`turno-execucao-conversao.tsx`, `conversao-diario.tsx`) continua pedindo o responsável em texto. Falta decidir se ela deixa de pedir (e o CM atribui depois) nesta fatia ou numa próxima.
- A contagem de tarefas por caso em "Meus casos" não entrou; o bloco "Minhas tarefas" agrupa por caso.
