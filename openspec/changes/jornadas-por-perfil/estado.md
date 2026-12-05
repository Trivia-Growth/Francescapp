# Estado — jornadas-por-perfil

**Atualizado em:** 04/12/2026 · **Branch:** `claude/jornadas-por-perfil` · **Por:** Claude Code

## Onde está

A mudança começou com proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria de jornadas e das decisões de 04/12/2026.

- J10 iniciada na branch `codex/j10-hoje-profissional` a partir de `24f568fe`. A Agenda #214 fornece escala e turnos por vínculo. A coordenação liberou turnos e registro nesta frente e confirmou a dependência de J5 para os compromissos.

### J10 no PR #229

- Candidato em validação: Hoje para Profissional, com Agenda #214, abertura/retomada pelo serviço existente, indicação de passagem, registro rápido interno por padrão e link ao formulário completo do Diário.
- O catálogo versionado usa a chave `ffcm.registro.modelos` na migration `20261208700000`. A migration `20261208700001` projeta ciência pendente na Agenda do turno próprio. A leitura de disponibilidade do Diário projeta apenas tipos, áreas e instruções genéricas.
- Revisão independente de `34e37718` encontrou opt-in herdado ao trocar caso, perda de texto na recusa de áudio, agenda sem atualização na virada e fixtures da Home anterior. As correções no candidato ainda precisam de confirmação.
- Verificação no servidor: `scripts/local/verificar-banco.sh` com as suítes Agenda, Diário, turno atual e grupo 3 passou 4/4 em 20 s. A restauração descartável aplicou as duas migrations e passou as provas complementares. A agenda projeta ciência pendente no turno próprio, preserva negativas para terceiro caso e vínculo revogado e não registra consulta da passagem.
- `pnpm exec vitest run web/transcricao-audio.test.ts --reporter=minimal` passou 11 testes, incluindo retenção do texto em recusa de revisão e de exclusão. O pre-push passou lint, TypeScript, consistência das migrations e ambiente para `933054f8`.
- Revisão independente das correções até `7296bba2` confirmou a projeção SQL, a atualização da data, o reset de audiência e a retenção do texto. A ressalva de duplicação do trecho após revisão e recusa de exclusão foi corrigida em `63f4fdd6`, com contraprova na suíte de áudio.
- A primeira prova conectada no slot 1 abriu e retomou o turno em 390 px. O laboratório confirmou o reenvio idempotente e uma única evolução interna no Diário. A etapa de voz localizou um limite de roteamento da bancada: disponibilidade e revisão dependem da Edge de domínio. O roteiro passou a servir esse destino junto da agregadora e do POST síncrono em Node.
- Pendente: confirmação conectada da voz, revogação no formulário a 1440 px, capturas finais, acessibilidade e gate do PR. Compromissos entram pela J5. Atribuição de tarefas por conta fica em outra fatia, conforme `tasks.md`.

## Última tarefa concluída

- J10, tarefas 8.1 e 8.3: prova conectada a 390 px confirmou turno em dois acionamentos e retorno com **Retomar turno**, além de publicação de texto com audiência de equipe e reenvio sem duplicar a evolução. A suíte SQL da Agenda confirmou alcance e revogação.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## J15 e J16 (05/12/2026, branch `claude/pwa-tom-por-perfil`)

- J16 5.1 e 5.2: guia `docs/projeto/tom-por-perfil.md` e textos da família (Portal, agenda e recados, relatórios, atualizações, objetivos, dados do paciente, relato do Diário, erros por `web/tom-familia.ts`). Textos obrigatórios intocados. Regra de negócio inalterada. 5.3 segue contínua.
- J15: casca, manifesto, cores e imagens da casca offline provados em Chromium (`scripts/prova-celular/pwa-instalavel.mjs`). 4.1 (instalar em iPhone e Android reais) continua bloqueada por falta de aparelho.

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
