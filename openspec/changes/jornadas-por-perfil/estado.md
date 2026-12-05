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

## J12a (05/12/2026, branch `claude/j12a-contrato-recebimentos`)

- 9.1 concluída: migrations `20261208800000_financeiro_receita_familia.sql` (tabelas `financeiro.contrato_familia`, `financeiro.cobranca`, `financeiro.recebimento`, append-only, e RPC `api.financeiro_receita_privado`) e `20261208800100_grant_financeiro_receita.sql`. Prova: `scripts/testar-financeiro-receita-producao-local.sh`, fases A a D verdes no servidor (comando e marcas em `tasks.md`).
- Decisões de desenho: só Financeiro e Administradora (o profissional marcado com `habilitado_financeiro` é negado aqui); um contrato vigente por caso; uma mensalidade por contrato e competência; um avulso por turno; avulso sugerido de turno encerrado no mês (fuso de São Paulo); origem `compromisso` reservada para J5/J12c; cancelar é retificar.
- 9.2 concluída: rotas na agregadora `api` e telas "Cobranças do mês" (todas as famílias: cobrado, recebido, em aberto, lançar mensalidade, turnos sem cobrança) e "Extrato da família" (contrato, avulsos sugeridos, cobranças, recebimentos, quanto pagou mês a mês, correção por versão). Evidência em `tasks.md`; capturas em `~/.orca/bots/devinho/reports/francescapp-jornadas-2026-12/evidencias/j12a/`.
- Sem imagem de referência para o Financeiro: a comparação é com o build anterior (`antes-financeiro-*`).
- 9.3: revisão independente (com rerrevisão) e `verificar:ativacao` verde no servidor; evidência em `tasks.md`.
- Próximo: CI verde no PR #230 e teste do solicitante pelo roteiro "Como testar". J12b (NF ligada a `cobranca_id`) e J12c (repasse por turno ou sessão) usam este modelo.
- Limitações registradas: sem imagem de referência do Financeiro; mensalidade cancelada só volta por correção; dois contratos no mesmo mês podem ser cobrados; leituras limitadas a 2.000 lançamentos por caso.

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
