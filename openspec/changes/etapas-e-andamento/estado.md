# Estado

Base `687fe7aee0683322d90387bff432466bba2e65ca`. Servidor no [PR #179](https://github.com/Trivia-Growth/Francescapp/pull/179). Os [defaults do Backlog C 2 e 3](adr.md) estão atrás da flag `ffcm.etapas_caso.ativo`, fechada por padrão e validada no RPC. O redesign consome o contrato de `packages/contracts/src/etapas-caso.ts` com andamento progressivo, histórico sob demanda e uma leitura em lote para a página.

Tarefa 2 concluída no ambiente local. OpenSpec passou em modo estrito. `verificar:rapido` passou com Node 22.23.5. Os seis testes HTTP focais passaram com o SDK, cifra e atestado reais e transporte de rede fictício. O PostgreSQL descartável executou a prova de sessão nativa e familiar, vínculo, RLS, histórico, auditoria obrigatória, retorno idempotente, revogação e distribuição. A migration foi numerada após `20261202200000`. A verificação do SHA e o ensaio final do esquema de produção restaurado em ambiente descartável são registrados no PR.

Tarefa 3 segue aberta para revisão independente e integração visual. A flag permanece fechada no arquivo da migration. Prova conectada em staging, aplicação remota, deploy e merge dependem da coordenação.

As entradas Netlify e Edge declaram os caminhos como literais para o analisador estático de roteamento. A tabela de encaminhamento usa os mesmos caminhos do contrato HTTP.
