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

## J5 e J6 · compromissos do caso e remarcação (05/12/2026, branch `claude/jornadas-compromissos-caso`, PR #233 draft)

- **Onde está:** banco, rotas, contratos e telas feitos (7.1, 7.2, 7.3, 10.1); 7.0 parcial. Revisão independente feita (1 achado importante, local perdido no aceite, e 9 menores; todos corrigidos e conferidos na re-revisão). Ativação (7.4, 10.2) depende do `verificar:pr`, da CI e do teste do solicitante.
- **Evidência:** migration `20261209100000_compromissos_caso.sql` (interruptor `ffcm.agenda_caso.ativo`, desligado por padrão). Prova SQL `scripts/testar-compromissos-caso-local.sh` em banco efêmero com trava: passou (positivos e negativos de vínculo, colega, família, 24 h, aceite, recusa, revogação e auditoria). `web/compromissos-caso.test.tsx` (5) e `netlify/functions/_shared/compromissos-caso.test.ts` (7) passaram; `agenda-operacao`, `acompanhamento-familia`, `portal-familia-acompanhamento`, `cifra-autenticada`, `encaminhamento-api` e `agregadora` seguem verdes. `verificar:rapido` com typecheck e lint verdes. Prova conectada `scripts/prova-celular/compromissos-caso-conectado.sh` na pilha local: 21 verificações passaram após as correções (`docs/auditoria-visual-2026-12/evidencias-compromissos-caso/`). J8 já publicou o wrapper que chama `operacao.compromissos_avisos_familia`; a ordem de merge não importa.
- **Integrações combinadas:** J10 (#229) recebe `{ id, tipo, inicio }` dos compromissos previstos dos casos em que o profissional atua (com a visão mínima); quem mergear por último liga em `main.ts`. J8 (#222) já chama `operacao.compromissos_avisos_familia(uuid)` por wrapper estático (EXECUTE ao owner do Portal provado na SQL desta fatia).
- **J14 (#235), pedido da coordenação:** `operacao.compromissos_busca(integer)` (migration `20261209100100`) devolve id, caso, início, fim, tipo, situação e `completo` com o mesmo alcance da J5, limite de 1 a 101 e janela a partir de 30 dias atrás; EXECUTE ao `ffcmapp_busca_owner` só se o papel já existir (o #235 repete o grant na migration dele). Destinos: `#agenda/compromisso/<id>/<dia>` (Agenda no dia, cartão em destaque e focado) e `#paciente/<caso>/agenda-familiar/<id>` (destaque na Agenda da família). Prova SQL ampliada (colega, família, sem vínculo, limites, interruptor, grants) passou; `web/compromissos-caso.test.tsx` com 8 testes passou; `vitest related` dos arquivos de rota: 390 de 391, e a falha (`integracao-etapas-caso`) passou sozinha 12/12, sob carga 19.
- **Próximo passo:** `verificar:pr` do novo HEAD, CI verde e teste do solicitante pelo roteiro do PR.
- **Bloqueadores:** nenhum para a fatia. Em produção, as regras novas do `netlify.toml` exigem as variáveis de assinatura correspondentes (operação de release, não autorizada aqui).
- **Pendente de confirmação do solicitante:** catálogo fixo de tipos e modalidades; profissional sem gestão do caso agenda só para si; família não vê o nome do profissional; cancelamento visível à família; criação pela Ficha ficou para depois (parte da Agenda); lembretes declarados pela pessoa (resto da FR-089) não entraram.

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
