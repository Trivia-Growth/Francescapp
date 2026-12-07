# Tarefas — financeiro-fechar-mes (item 34, problema 11)

- [x] 1. Spec curta: proposta, design (decisões e ameaças), delta FR-126, estado.
- [x] 2. Cálculo dos passos (`web/fechar-mes.ts`): competência sugerida, período, estados por passo, agregação de despesas e apuração com paralelismo limitado; Vitest.
- [x] 3. Tela do roteiro (`web/financeiro-fechar-mes.tsx`), destino na lateral e aba; painéis embutidos; Vitest de tela (carrega sem consultar, falta → pronto, falha sem total, voltar).
- [x] 4. Prova conectada na pilha local com a conta Financeiro (semente no mês anterior, lançar mensalidade, negativas por perfil pela API e pela tela) e capturas 390/1440.
- [x] 5. Revisão independente, correções, `verificar:ativacao`, selo `verificar:pr` e PR.

## Correções do caderno v2 (item 35, 07/12/2026)

- [x] 6. FIN-04 (A5): opção "Não cobrar" no turno a decidir, reaproveitando registrar cobrança + correção cancelada (sem migration); Vitest de tela com falha parcial e repetição pelas mesmas chaves; capturas antes/depois 390/1440.
