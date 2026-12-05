# Estado — jornadas-por-perfil

**Atualizado em:** 04/12/2026 · **Branch:** `claude/jornadas-por-perfil` · **Por:** Claude Code

## Onde está

Mudança aberta só com documentação: proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria de jornadas e das decisões do solicitante de 04/12/2026. Nenhuma fatia desta mudança foi iniciada.

## Última tarefa concluída

- Nenhuma tarefa de `tasks.md` concluída.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## J15 e J16 (05/12/2026, branch `claude/pwa-tom-por-perfil`)

- J16 5.1 e 5.2: guia `docs/projeto/tom-por-perfil.md` e textos da família (Portal, agenda e recados, relatórios, atualizações, objetivos, dados do paciente, relato do Diário, erros por `web/tom-familia.ts`). Textos obrigatórios intocados. Regra de negócio inalterada. 5.3 segue contínua.
- J15: casca, manifesto, cores e imagens da casca offline provados em Chromium (`scripts/prova-celular/pwa-instalavel.mjs`). 4.1 (instalar em iPhone e Android reais) continua bloqueada por falta de aparelho.

## J5 e J6 · compromissos do caso e remarcação (05/12/2026, branch `claude/jornadas-compromissos-caso`)

- **Onde está:** banco, rotas e contratos feitos; telas em andamento.
- **Feito com evidência:** migration `20261209100000_compromissos_caso.sql` (interruptor `ffcm.agenda_caso.ativo`, desligado por padrão) e prova SQL `scripts/testar-compromissos-caso-local.sh`, executada em banco efêmero com a trava `ffcm-banco`: passou (tarefas 7.1 e 10.1). Rotas no domínio exclusivo `compromissos` da agregadora (E12). `encaminhamento-api.test.ts` e `agregadora.test.ts` passaram (21 testes). `verificar:rapido` com typecheck verde.
- **Integrações combinadas:** J10 (#229) recebe `{ id, tipo, inicio }` dos compromissos previstos dos casos em que o profissional atua (visão mínima incluída); quem mergear por último liga em `main.ts`. J8 (#222) recebe `operacao.compromissos_avisos_familia(uuid)`; o pedido de wrapper e da linha em `api.origens_avisos_familia` foi repassado pela coordenação. Se a J8 entrar antes, a J5 faz essa linha.
- **Próximo passo:** Agenda da operação com compromissos e fila de remarcação; Agenda da família com pedido; capturas por perfil.
- **Bloqueadores:** nenhum para a fatia. A rota exige, em produção, as variáveis de assinatura das regras novas do `netlify.toml` (operação de deploy, não autorizada aqui).
- **Pendente de confirmação do solicitante:** catálogo fixo de tipos (sessão, consulta, visita, reunião) e modalidades; profissional sem gestão do caso só agenda para si; família não vê o nome do profissional.

## Próximo passo

- Onda 1: J3 e J8 já despachados pela coordenação. Seguem J9 (2.x), J15 (4.1) e J16 (5.1).

- Benchmark de 05/12/2026 (PR `claude/jornadas-benchmark-specs`): FR-114 a FR-123 e tarefas 16 a 25, só documentação. `openspec validate jornadas-por-perfil --strict` resultou em "Change 'jornadas-por-perfil' is valid" (05/12/2026). B1 e B2 (tarefas 16 e 17) estendem a J3 e são candidatos a domingo, 07/12, só se ficarem prontos com prova e revisão. B3 a B10 seguem nas ondas 2 a 4.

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
- Validação jurídica do catálogo de termos (B8) e escolha e licença dos instrumentos (B9), antes de dados reais.
