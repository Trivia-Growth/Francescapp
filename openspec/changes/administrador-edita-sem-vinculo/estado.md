# Estado — administrador-edita-sem-vinculo

**Atualizado em:** 14/12/2026 · **Branch:** `claude/admin-edita-acompanhamento` · **Por:** Claude (worker Orca, Opus)

## Onde está

- O #366 foi integrado na main (squash `77fc7f83`), com a CI verde no HEAD `030cc17c` (execução 49319727208) e a revisão independente aprovada com ressalvas.
- PR de acompanhamento aberto, sem migration e sem mudança de comportamento: provas que faltavam e conferência das telas.

## Última tarefa concluída

- 2.2: telas conferidas. Vitest novo `web/relatorio-mensal.test.tsx` executado sozinho uma vez: 4/4 passaram.
- 2.1: provas SQL escritas. Elas só rodam na CI (`verificar:base-producao`); não houve bancada local.

## Próximo passo

- 2.3: acompanhar a CI do PR de acompanhamento.
- A release das migrations `20261219960000`/`960100` é da coordenação.

## Bloqueadores

- As provas novas (conversão, Administradora inativa, D3 e D4) ainda não rodaram. A CI remota será a primeira execução.

## Decisões vigentes

- D1 SIM: tarefas (revoga a decisão 6 de `tarefas-por-conta`).
- D2 SIM: atos do CM.
- D3 MANTER: plano de crise (DF-021).
- D4 MANTER: turno em leitura (D5).
- D5 SIM: marcador só no banco.
- Sem vínculo implícito; barreira de concessão intocada; marcador não forjável e sem conteúdo clínico.

## Pendente

- Exibição do marcador na tela Auditoria (D5, depois).
- PR separado do plano de crise só com sessão Google (prioridade baixa).
