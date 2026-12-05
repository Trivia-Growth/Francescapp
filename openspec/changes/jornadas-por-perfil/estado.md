# Estado — jornadas-por-perfil

**Atualizado em:** 04/12/2026 · **Branch:** `claude/jornadas-por-perfil` · **Por:** Claude Code

## Onde está

Mudança aberta só com documentação: proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria de jornadas e das decisões do solicitante de 04/12/2026. Nenhuma fatia desta mudança foi iniciada.

## Última tarefa concluída

- Nenhuma tarefa de `tasks.md` concluída.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## Próximo passo

- Onda 1: J3 e J8 já despachados pela coordenação. Seguem J9 (2.x), J15 (4.1) e J16 (5.1).

- Benchmark de 05/12/2026 (PR `claude/jornadas-benchmark-specs`): FR-114 a FR-123 e tarefas 16 a 25, só documentação. `openspec validate jornadas-por-perfil --strict` resultou em "Change 'jornadas-por-perfil' is valid" (05/12/2026). B1 e B2 (tarefas 16 e 17) estendem a J3 e são candidatos a domingo, 07/12, só se ficarem prontos com prova e revisão. B3 a B10 seguem nas ondas 2 a 4.

## J4 · Meus casos e gestão do caso (`claude/jornadas-meus-casos`)

- **Onde está:** J4a em implementação (corte J4a/J4b aprovado em 05/12/2026, tasks 6.1 a 6.6).
- **Última tarefa concluída:** 6.1. Evidência: `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh scripts/testar-meus-casos-local.sh` → saída 0 (05/12/2026), com positivos e negativos de "Meus casos" e do Acesso da família (CM de outro caso, profissional comum, família, ex-responsável, substituição caduca, vínculo revogado, Administradora). Ordem de merge provada fora do repositório com as migrations reais de #220 e #223: J3 → J9 → J4 concede os dois EXECUTE ao owner de J4; J4 → J3 → J9 recebe o da J9, e o da J3 depende do grant simétrico combinado com o dono da J3.
- **Tarefas 6.2 e 6.3 concluídas:** rota e tela verdes nos testes; prova conectada ok (só `main` e integrada com #220/#223), capturas em `docs/auditoria-visual-2026-12/evidencias-meus-casos/`.
- **Revisão independente (codex, 05/12/2026):** 1 bloqueante e 6 achados, todos corrigidos: cancelar só fecha o acesso que a própria conta familiar materializou (policy e função), replay idempotente revalida sessão e alçada, recusa da conta familiar na pré-autorização auditada, caso em que só atua fora de "Meus casos" (cenário do FR-102), cache de papel como retrato com sondagem a cada Ficha, erro visível antes de confirmar o papel. Evidência: teste SQL → saída 0 com os novos negativos; `web/meus-casos.test.tsx` 5/5; provas conectadas (só `main` e integrada) ok no slot 1.
- **Reconferência do revisor (05/12/2026):** 4 achados remanescentes corrigidos: pré-autorização recusa id de vínculo existente (`operacao_divergente`), sondagem da Ficha confere abertura e paciente antes de gravar, rollback cobre wrapper, policy e grants novos, positivo com acesso familiar materializado. Teste SQL → saída 0.
- **Segunda reconferência:** colisão conferida só no caso do próprio convite (sem oráculo entre casos), com teste. Limitação registrada: antes de ligar as rotas familiares (hoje desligadas), reservar o `acesso_id` no servidor; a materialização (20261120400000) ainda audita sucesso numa colisão legada.
- **Ativação (05/12/2026):** `verificar:ativacao` em d78fa5a6 passou lint, typecheck, Deno e contratos/cadastro/funções/proxy; `test:web` teve 2 falhas em `integracao-resumo-carteira` e o celular 1 em `home-primitivas`, ambas por alertas extras do painel em harness sem a rota nova. Corrigido (jornada simulada responde a rota; painel oculto para quem não é CM antes de confirmar o papel); os dois arquivos repetidos: 9/9 e 6/6. Passos restantes do gate (build, trusted types, configuração, local, migrations, ambiente, celular 262 ok) executados. Teste SQL com o número novo → saída 0. **Prova de autorização positiva e negativa executada** (teste SQL e prova conectada).
- **Limitação:** sem função de Case Manager, uma falha de leitura antes de confirmar o papel oculta o painel; recarregar repete.
- **Próximo passo:** pr-pronto e CI; depois J4b. (6.4: `verificar:ativacao` e pr-pronto); depois J4b.
- **Limite do runner:** no slot 2, até a Agenda da `main` dá 503 (cofre sem configuração); provas rodadas no slot 1.
- **Bloqueadores:** nenhum para a J4a. A ativação depende da bancada conectada (tarefa 0.2) para a prova de navegador com dados.
- **Decisões vigentes:** design §2, decisões da coordenação de 05/12/2026 (responsável + vínculo; exportação inalterada; contratos J3/J9; convite familiar segue desligado).
- **Migration:** `20261208400000_meus_casos_gestao_caso.sql` (faixa 20261208400000–20261208499999, reservada pela coordenação em 05/12/2026; renumerar acima da `main` no merge). Rollback em `supabase/drafts/`. Nada aplicado em ambiente remoto.

## J4b · Equipe do caso pelo CM (`claude/jornadas-equipe-caso`, base `claude/jornadas-meus-casos`)

- **Onde está:** 6.5 concluída; 6.6 (tela e ativação) em andamento. PR empilhado sobre o #228 (J4a), com a base declarada.
- **Última tarefa concluída:** 6.5. Evidência: `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh scripts/testar-equipe-caso-local.sh` → saída 0 (05/12/2026). Rollback (`supabase/drafts/20261208900000_equipe_caso_cm_rollback.sql`) aplicado localmente depois da migration: corpos das quatro funções e ACL de volta ao md5 anterior, policies e papel removidos.
- **Decisões aplicadas (conservadoras, a confirmar com o dono):** o CM concede só a profissional ativo (nunca a si, à Administradora ou à família) e não revoga o vínculo de quem gere o caso (titular ou substituto vigente, inclusive o próprio): essa troca segue com a Administradora. A barreira sem paciente (consultar, encerrar, reconhecer) vale para quem gere algum caso ou já tem a própria barreira (para encerrar uma reserva aberta antes de perder a alçada).
- **Como:** ramo `elsif` do perfil profissional nos corpos vigentes por âncora única (método da DF-023, com owner, ACL e configuração conferidos), policies permissivas novas só para o CM, `api.equipe_caso_catalogo` com papel próprio (`ffcmapp_equipe_caso_owner`, sem login nem bypass). Rota `GET /api/pacientes/:paciente_id/equipe-catalogo` no domínio `equipe-caso` da agregadora (E12). Rotas de conceder, revogar e vínculos deixam o profissional chegar ao banco, que decide.
- **Testes:** `netlify/functions/_shared/equipe-caso.test.ts` (3) e `web/selecao-profissional.test.tsx` (13) verdes; `encaminhamento-api.test.ts` e `web/api.test.ts` verdes.
- **Próximo passo:** prova conectada com capturas 390/1440, revisão independente, `verificar:ativacao`, pr-pronto.
- **Migration:** `20261208900000_equipe_caso_cm.sql` (faixa 20261208900000–20261208999999). Nada aplicado em ambiente remoto. Rota nova exige o segredo `NETLIFY_ASSINATURA_ROTA_328F662A1667074CDFE49C51` no deploy (como a J4a).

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
