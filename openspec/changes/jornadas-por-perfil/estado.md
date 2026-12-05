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

## J4b · Equipe do caso pelo CM (`claude/jornadas-equipe-caso`, PR #231, base `claude/jornadas-meus-casos`)

- **Onde está:** 6.5 e 6.6 implementadas; revisão independente PASS (Codex, 3 rodadas); ativação em andamento (pr-pronto e CI pendentes). PR empilhado sobre o #228 (J4a), com a base declarada.
- **Última tarefa concluída:** 6.5. Evidência: `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh scripts/testar-equipe-caso-local.sh` → saída 0 (05/12/2026), com titular e substituto aceitos; CM de outro caso, responsável sem vínculo, profissional comum, família, ex-responsável, substituição caduca (por transferência e pelo relógio), vínculo revogado e repetição com a reserva original após perder a alçada recusados sem efeito e auditados; colisão de id com vínculo de outro caso → `conflito` auditado; Administradora inalterada. Rollback aplicado localmente depois da migration: corpos das quatro funções e ACL de volta ao md5 anterior, policies e papel removidos.
- **6.6 (tela):** prova conectada `scripts/prova-celular/equipe-caso-conectada.sh` (slot 1) → ok: o CM concede e revoga pela tela; caso alheio e família → 403 auditados; caso em que só atua sem a seção. Capturas e comparativos em `docs/auditoria-visual-2026-12/evidencias-equipe-caso/`.
- **Revisão independente:** rodada 1 FAIL (1 bloqueante, 5 importantes, 2 menores), rodada 2 FAIL (1 bloqueante, 1 importante, 2 menores), rodada 3 **PASS**. Corrigidos: colisão de id atômica e auditada no caso do CM, recusa de qualquer perfil decidida e auditada no banco, catálogo com inativos que têm vínculo e `elegivel` sempre booleano, proteção de membership da DF-023, botão de revogação oculto para quem gere o caso, testes de repetição e substituição vencida.
- **Gate de ativação (05/12/2026, HEAD bec124d6):** lint, typecheck, Deno, contratos 210, cadastro 137, funções 372, proxy 853 ok. `test:web` 19 falhas por timeout com load 33 na VM; os 15 arquivos repetidos com load ~9 → 15/15 (79 testes). Passos seguintes do gate (build, trusted types, configuração, local, migrations, ambiente, celular 263 ok) → saída 0. Teste SQL de autorização positivo e negativo → saída 0.
- **Decisões aplicadas (conservadoras, a confirmar com o dono):** o CM concede só a profissional ativo (nunca a si, à Administradora ou à família) e não revoga o vínculo de quem gere o caso (titular ou substituto vigente, inclusive o próprio). A barreira sem paciente vale para quem gere algum caso ou já tem a própria barreira.
- **Riscos residuais fechados (pedido da coordenação de 05/12/2026, antes do merge):** no caminho do CM nenhum id vem confiado do cliente. O banco confere `cadastro.cm_id_derivado` (SHA-256): o vínculo concedido = (ator, caso, profissional, chave de idempotência); a reserva da barreira = (ator, caso, época, ação, vínculo alvo); o comando de encerramento = (ator, época, reserva). Id de vínculo de outro caso, id qualquer, reserva derivada de outro caso e comando qualquer são recusados e auditados; reserva aberta num caso não serve para conceder em outro (`conflito`); revogar no próprio caso com o vínculo de outro caso é recusado. A tela do CM deriva os mesmos ids (`web/id-equipe-caso.ts`, vetor fixo conferido no teste SQL e no Vitest), sem mudar o contrato HTTP; o caminho da Administradora segue com ids aleatórios, como antes. Revisão independente desta rodada (caffca1e): PASS; os dois menores viraram testes (duas abas na mesma reserva derivada: só uma escrita confirma, a outra recebe `conflito_idempotencia`; encerramento repetido após resposta perdida devolve o mesmo recibo sem avançar a época). Decisões da coordenação: as duas regras conservadoras ficam (vão ao dono no sábado); cartões da R5 depois.
- **Visual:** a seção reaproveita o componente da Administradora nos tokens do Design System; os cartões "Equipe Envolvida" da R5 ficam como proposta para o dono (mudariam também a tela da Administradora).
- **Migration:** `20261208900000_equipe_caso_cm.sql` (faixa 20261208900000–20261208999999). Nada aplicado em ambiente remoto. A rota nova exige o segredo `NETLIFY_ASSINATURA_ROTA_328F662A1667074CDFE49C51` no deploy.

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
