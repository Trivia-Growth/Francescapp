# Estado — bff-lista

**Atualizado em:** 07/12/2026 · **Branch:** `claude/bff-lista-registro` (a fatia entrou pelo #298) · **Por:** Claude (worker Orca)

## Onde está

Mergeado na `main` (#298, `41242baa`). O release (migration `20261214800000`, Edge `api`, site e interruptor por perfil) está com o executor do lote. O interruptor segue vazio.

## Última tarefa concluída

- `tasks.md` 4.2d: ativação registrada, com `verificar:ativacao` exit 0 em `45c8aeff`, selo do `verificar:pr`, CI verde e merge `41242baa`. As provas e os testes por grupo estão nas tarefas.

## Próximo passo

- 4.3: virada em produção, só com autorização (coordenação). Depois, medir com uma sessão e arquivar a mudança.

## Bloqueadores

- Nenhum. Os PRs #292 e #293 (execução) entram antes; a tela parte deles.

## Decisões vigentes nesta mudança

- Coordenação, 06/12/2026: B depois de A e A2; migrations a partir de `20261214800000`; interruptor `ffcm.telas.lista.perfis` vazio; rota `/api/telas/lista`; front com reserva; prova de paridade por perfil; medição local.

## Pendente de confirmação do solicitante

- Nenhuma. O escopo foi confirmado em 06/12/2026.
