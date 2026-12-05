# Estado — jornadas-por-perfil

**Atualizado em:** 04/12/2026 · **Branch:** `claude/jornadas-por-perfil` · **Por:** Claude Code

## Onde está

Mudança aberta com proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria e das decisões do solicitante de 04/12/2026.

### J8 · Avisos familiares

- Em implementação no PR #218. O Portal mostra o sino e a Central de avisos do acompanhamento. A projeção da migration `20261205700000` usa as versões publicadas de documentos e das respostas aos relatos do próprio familiar. As fontes de compromisso e revisão do plano entram com J5 e J9.
- `pnpm run verificar:rapido` passou com Node 22 após os ajustes da revisão independente de Padrões e Especificação. A central tem paginação, links ao item com identidade opaca no fragmento e descarte em caso de revogação. A seleção e a marca de leitura usam o mesmo snapshot no banco.
- Próximo passo da J8 é provar a migration e as negativas de autorização no PostgreSQL do servidor, rodar o simulador de roteamento e validar o Portal conectado em 390 e 1440 px. Os gates e a ativação aguardam essas provas.

## Última tarefa concluída

- Nenhuma tarefa de `tasks.md` concluída.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## Próximo passo

- Onda 1: J3 e J8 já despachados pela coordenação. Seguem J9 (2.x), J15 (4.1) e J16 (5.1).

## Bloqueadores

- J5 depende do merge de J2 (#214).
- J12a, J12b e J12c dependem da frente J7 (perfil Financeiro) provada.
- As provas conectadas locais dependem da tarefa 0.2 (bancada servindo todas as rotas).

## Decisões vigentes nesta mudança

- D1 a D5 e as decisões 1 a 20 de 04/12/2026, listadas em `design.md`.
- Defaults da coordenação de 04/12/2026 (design): X = 7 dias; agenda local absorvida por J5; avulsos lançados pelo Financeiro com sugestão do realizado; valor por sessão na mesma tabela do turno; passos do tour rascunhados para revisão.
- Relatório mensal com rascunho escrito por IA, revisado e publicado pelo CM, com prompt restrito ao publicável do caso (decisão complementar de 04/12/2026, design §9).
- Substituem: "sem periodicidade obrigatória de revisão" (`plano-cuidado-objetivos`), a exclusão de cobrança, mensalidade e contrato (`financeiro-despesa-e-repasse`) e a agenda com origem no Google (`agenda-e-carteira`).

## Pendente de confirmação do solicitante

- Aprovação dos passos do tour por perfil, depois do rascunho (tarefa 15.1).
