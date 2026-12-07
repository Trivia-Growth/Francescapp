# Estado — financeiro-fechar-mes

**Atualizado em:** 07/12/2026 · **Branch:** `claude/fechar-mes-financeiro` · **Por:** Claude (worker Orca, item 34)

## Onde está

Tarefas 1–3 concluídas: cálculo (`web/fechar-mes.ts`), tela (`web/financeiro-fechar-mes.tsx`), destino "Fechar o mês" na lateral da conta Financeiro e aba para quem tem receita e notas. Painéis embutidos: `PainelMensal` (novo `mesFixo`), `PainelFamilias`, `Despesas` e `Apuracao` (novo `inicial`, consulta ao abrir) exportados, `PainelNotasFiscais`.

## Última tarefa concluída

- 3 — tela e navegação. Evidência (07/12/2026): `scripts/local/com-vez-js.sh pnpm exec vitest run web/fechar-mes.test.ts` → 8/8; `web/financeiro-fechar-mes.test.tsx` → 5/5 (mês anterior sem "Consultar", falta → pronto ao lançar mensalidade, seguir/voltar com foco, falha de despesas sem total e "Tentar de novo", sem notas não aparece); suítes web que citam o Financeiro → 140/140 depois de ajustar a lista da lateral em `navegacao-casca.test.tsx`; `pnpm run verificar:rapido` verde.

## Próximo passo

Tarefa 4: prova conectada com a conta Financeiro na pilha local e capturas 390/1440.

## Decisões vigentes

D1–D5 do `design.md`: só leitura pelas rotas existentes, sem migration; falha não vira número; "falta" só onde o dado define; painéis reaproveitados; mês anterior sugerido.

## Bloqueadores

Nenhum.
