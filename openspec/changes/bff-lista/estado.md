# Estado — bff-lista

**Atualizado em:** 06/12/2026 · **Branch:** `claude/tela-lista-spec` · **Por:** Claude (worker Orca)

## Onde está

Especificação validada. Banco (grupo 1) e Edge (grupo 2) prontos e testados. Falta o front.

## Última tarefa concluída

- `tasks.md` 2.3: Vitest da tela com 5/5 e rota rica sem regressão (33/33). Antes, 1.3: `tela_lista_producao.sql` com exit 0 (`TL_PERFIS_E_PARIDADE_OK`, `TL_NEGATIVOS_OK`, `TL_PRIVILEGIOS_OK`).

## Próximo passo

- Grupo 3 (front).

## Bloqueadores

- Nenhum. Os PRs #292 e #293 (execução) entram antes; a tela parte deles.

## Decisões vigentes nesta mudança

- Coordenação, 06/12/2026: B depois de A e A2; migrations a partir de `20261214800000`; interruptor `ffcm.telas.lista.perfis` vazio; rota `/api/telas/lista`; front com reserva; prova de paridade por perfil; medição local.

## Pendente de confirmação do solicitante

- Nenhuma. O escopo foi confirmado em 06/12/2026.
