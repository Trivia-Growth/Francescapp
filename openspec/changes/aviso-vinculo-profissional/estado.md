# Estado — aviso-vinculo-profissional

**Atualizado em:** 13/12/2026 · **Branch:** `codex/59-3a-aviso-vinculo` · **Por:** Codex

## Onde está

Fatia 3A implementada sobre `10cc7147` no PR draft #356. A SQL, a reversão e a prova focal estão prontas para o ensaio local.

## Última tarefa concluída

- Tarefa 2. `scripts/local/com-vez-js.sh pnpm exec vitest run netlify/functions/_shared/aviso-nativo.test.ts web/avisos.test.ts` passou com 10 testes. `pnpm exec openspec validate aviso-vinculo-profissional --strict` validou a change.

## Próximo passo

- Tarefa 3. Executar `scripts/testar-aviso-vinculo-profissional-producao-local.sh` sobre base descartável, com a SQL do Plano antes da 3A. Depois, executar a verificação de banco e registrar a revisão independente sobre `git diff 10cc7147...HEAD`.

## Bloqueadores

- Janela de bancada autorizada pelo LittleDev pendente. A prova composta, a reversão, a autorização e o roteiro conectado seguem pendentes até execução. A coordenação organiza a revisão independente.

## Decisões vigentes nesta mudança

- Migration provisória `20261219400000`. Aplicar após o Plano #353. O aviso usa somente o canal interno e a atribuição vigente decide quando mostrar “Ver tarefas”. Coordenar a atualização conjunta do contrato, do cliente e do banco, pois leitores antigos da lista usam enum fechado.

## Pendente de confirmação do solicitante

- Nenhuma.
