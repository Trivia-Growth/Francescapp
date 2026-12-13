# Estado — aviso-vinculo-profissional

**Atualizado em:** 13/12/2026 · **Branch:** `codex/59-3a-aviso-vinculo` · **Por:** Codex

## Onde está

Fatia 3A implementada sobre `10cc7147`. O PR draft #356 contém o planejamento. O código permanece no checkout até o gate de banco.

## Última tarefa concluída

- Tarefa 2. `scripts/local/com-vez-js.sh pnpm exec vitest run netlify/functions/_shared/aviso-nativo.test.ts web/avisos.test.ts` passou com 10 testes. `pnpm run verificar:rapido` passou e `pnpm exec openspec validate aviso-vinculo-profissional --strict` validou a change.

## Próximo passo

- Tarefa 3. Reexecutar `scripts/testar-aviso-vinculo-profissional-producao-local.sh` na base descartável com a migration do Plano local `444ffa6e` (blob `377fa31d`) após Nome e antes da 3A. Depois, executar `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` e registrar a revisão independente sobre `git diff 10cc7147...HEAD`.

## Bloqueadores

- A primeira rodada restaurou o esquema e aplicou Nome → Plano → 3A → 3A. A fixture falhou porque o banco recusou um vínculo de Financeiro. A fixture corrigida autentica Financeiro sem vínculo e mantém as demais negativas. A tentativa de reteste saiu com 75 porque Fotos ocupava a trava. Nova janela de banco depende do LittleDev. A prova composta, a reversão, o roteiro conectado e a revisão independente seguem pendentes.

## Decisões vigentes nesta mudança

- Migration provisória `20261219400000`. Aplicar após o Plano #353. O aviso usa somente o canal interno e a atribuição vigente decide quando mostrar “Ver tarefas”. Coordenar a atualização conjunta do contrato, do cliente e do banco, pois leitores antigos da lista usam enum fechado.

## Pendente de confirmação do solicitante

- Nenhuma.
