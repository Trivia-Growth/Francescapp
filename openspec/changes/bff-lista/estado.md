# Estado — bff-lista

**Atualizado em:** 06/12/2026 · **Branch:** `claude/tela-lista-spec` · **Por:** Claude (worker Orca)

## Onde está

Especificação validada. Banco, Edge e front prontos e testados. Faltam a medição, a prova conectada e a revisão.

## Última tarefa concluída

- `tasks.md` 3.2: suíte web com 1.384 testes passando, incluindo o caso da tela ligada. Antes, 2.3: Vitest da tela com 5/5 e rota rica sem regressão (33/33). Antes, 1.3: `tela_lista_producao.sql` com exit 0 (`TL_PERFIS_E_PARIDADE_OK`, `TL_NEGATIVOS_OK`, `TL_PRIVILEGIOS_OK`).

## Próximo passo

- 4.1: medição de antes e depois e prova conectada; depois, a revisão independente.

## Bloqueadores

- Nenhum. Os PRs #292 e #293 (execução) entram antes; a tela parte deles.

## Decisões vigentes nesta mudança

- Coordenação, 06/12/2026: B depois de A e A2; migrations a partir de `20261214800000`; interruptor `ffcm.telas.lista.perfis` vazio; rota `/api/telas/lista`; front com reserva; prova de paridade por perfil; medição local.

## Pendente de confirmação do solicitante

- Nenhuma. O escopo foi confirmado em 06/12/2026.
