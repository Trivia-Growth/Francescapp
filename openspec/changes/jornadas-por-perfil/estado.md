# Estado — jornadas-por-perfil

**Atualizado em:** 04/12/2026 · **Branch:** `claude/jornadas-por-perfil` · **Por:** Claude Code

## Onde está

Mudança aberta só com documentação: proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria de jornadas e das decisões do solicitante de 04/12/2026. Nenhuma fatia desta mudança foi iniciada.

## Última tarefa concluída

- Nenhuma tarefa de `tasks.md` concluída.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## Próximo passo

- Onda 1, em paralelo: J3 (tarefas 1.x), J9 (2.x), J8 (3.x), J15 (4.1), J16 (5.1). J3 e as telas da casca começam depois do merge de J1.
- Tarefa 0.1 (reconciliar a agenda local com J5) antes de iniciar J5.

## Bloqueadores

- J5 depende da tarefa 0.1 e do merge de J2 (#214).
- J12a, J12b e J12c dependem da frente J7 (perfil Financeiro) provada.
- As provas conectadas locais dependem da tarefa 0.2 (bancada servindo todas as rotas).

## Decisões vigentes nesta mudança

- D1 a D5 e as decisões 1 a 20 de 04/12/2026, listadas em `design.md`.
- Substituem: "sem periodicidade obrigatória de revisão" (`plano-cuidado-objetivos`), a exclusão de cobrança, mensalidade e contrato (`financeiro-despesa-e-repasse`) e a agenda com origem no Google (`agenda-e-carteira`).

## Pendente de confirmação do solicitante

- Valor padrão de X (dias sem registro) e quais registros contam.
- IA na redação do relatório mensal (v1 sem IA).
- Avulsos gerados automaticamente a partir do realizado ou lançados pelo Financeiro.
- Base do valor por sessão: profissional, tipo de sessão ou caso.
- Absorver ou manter `agenda-local-e-lembretes` (tarefa 0.1).
- Passos do tour por perfil (tarefa 15.1).
