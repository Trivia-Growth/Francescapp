# Estado — financeiro-fechar-mes

**Atualizado em:** 07/12/2026 · **Branch:** `claude/fechar-mes-financeiro` · **PR:** #307 (merge feito pelo dono em 07/12/2026) · **Por:** Claude (worker Orca, item 34)

## Correção pós-caderno v2 (item 35, 07/12/2026) — branch `claude/caderno-v2-fechar-mes-nao-cobrar`

- Defeito FIN-04 (A5): o passo 3 mandava decidir "se não é cobrado", mas só havia "Lançar avulso". Agora cada turno tem "Não cobrar": grava o avulso com origem no turno (rota existente de cobrança) e o corrige como cancelado com o motivo "Turno não cobrado da família." (rota existente de correção). Cancelado não soma no extrato; o índice único da origem tira o turno de "a decidir". Sem migration nem rota nova; acesso inalterado (as duas rotas já exigem a audiência financeira no servidor).
- Falha entre as duas gravações: a tela diz que o turno ficou registrado sem a marca e "Não cobrar" de novo repete as mesmas chaves (idempotente). Se a pessoa sair antes, o avulso aparece ativo na lista e "Corrigir › Cancelar esta cobrança" conclui.
- Evidência: `scripts/local/com-vez-js.sh pnpm exec vitest run web/financeiro-fechar-mes.test.tsx` → 6/6 (teste novo falha sem a correção: não há o botão). Capturas antes/depois 390/1440 em `docs/auditoria-visual-2026-12/evidencias-caderno-v2/fin04-*` (bancada local com serviço dublê; não é prova conectada).
- Pendente: prova conectada na pilha local e revisão independente do PR.

## Onde está

Tarefas 1–4 concluídas. Roteiro "Fechar o mês" implementado, revisado (revisão independente) e provado de ponta a ponta na pilha local com a conta Financeiro. Tarefa 5: revisão e `verificar:ativacao` feitos; selo `verificar:pr` e `pr-pronto` em seguida.

## Última tarefa concluída

- 4 — prova conectada e capturas. Evidência (07/12/2026):
  - `scripts/prova-celular/financeiro-fechar-mes-conectada.sh <dir>` → `FECHAR_MES_CONECTADA_OK` (pilha local descartável, semente `plano`, dados fictícios no mês anterior). Financeiro a 390 e 1440 px: mês anterior escolhido; passos sem "Consultar" ("Falta lançar 1 mensalidade", "Falta receber R$ 250,00 de 1 família", "1 turno com cobrança a decidir", "Para conferir · 1 despesa · R$ 120,00", "Pronto · R$ 280,00 a pagar", "Nenhuma nota no mês"); lançar a mensalidade → passo 1 "Pronto" e 1 linha no banco; família aberta no passo 2; turnos do profissional sem digitar datas; resumo R$ 3.450 cobrado, R$ 200 recebido, saldo R$ 3.250, a pagar R$ 280. Barra do celular com 7 itens em uma linha; sem rolagem horizontal; sem erro de página; nenhuma chamada a `/api/pacientes`.
  - Negativas: Profissional, CM e Família → 403 `sem_permissao` sem `dados` nas seis rotas que o roteiro lê (extrato, notas, catálogo, despesas, apuração, receita do caso) e sem o destino na tela; sem sessão → 401.
  - Medida (D1): passos prontos em 690–990 ms.
  - Capturas: `docs/auditoria-visual-2026-12/evidencias-fechar-mes/`.
  - Vitest: `web/fechar-mes.test.ts` 9/9, `web/financeiro-fechar-mes.test.tsx` 5/5, `web/navegacao-casca.test.tsx` 20/20, suítes web do Financeiro 140/140.
- Revisão independente (subagente, diff e spec): sem chamada nova nem rota clínica. Corrigidos: troca de família/passo bloqueada durante gravação (risco de duplicar recebimento); recarga mantém o último dado do mês (painel e aviso não somem); retomada lida ao montar (voltar de outra aba repõe mês/passo/conferidos); lote antigo para de pedir; contagem de notas sem a linha extra; "Saldo do mês" no resumo, igual à aba; `aria-controls` só com o passo aberto; texto de recarga no design.

## Ativação (07/12/2026, main com o #298 integrada)

- `pnpm run verificar:ativacao` (com `~/.deno/bin` no PATH) → saída 0: lint, typecheck, typecheck Deno, Vitest (contratos 215, cadastro 137 + 9 pulados, funções 423 + 6, proxy 998 + 16, web 1428), build, PWA, migrations, ambiente, celular (Playwright 294 passados, 14 pulados preexistentes).
- Sem migration nem SQL: `verificar:banco` não tem suíte afetada pelo diff.
- Roteiro "Como testar" = a prova conectada acima (`FECHAR_MES_CONECTADA_OK`).

## Limitações e pendências de confirmação

- **Negativa clínica do Financeiro nesta prova:** a ficha do caso respondeu 503 também para a Administradora (controle positivo) nesta pilha, então o 503 do Financeiro não prova recusa. O roteiro não chama rota clínica (conferido nas requisições da página); a negativa clínica do perfil segue provada em SQL pela fase B de `financeiro-perfil-proprio`.
- **Auditoria por leitura — decidido pelo dono em 07/12/2026:** aceitos, por ora, um evento auditado por caso e um por profissional a cada abertura (carteira pequena). A RPC de resumo com um evento só entra se a medição em produção mostrar peso.
- Despesas acima de 500 versões por caso e notas acima de 50 na competência: limites das rotas existentes; as notas avisam quando há mais páginas.

## Próximo passo

Medir em produção, depois do release, o volume de eventos de auditoria por abertura do roteiro; se pesar, propor a RPC de resumo. Sincronizar e arquivar a mudança.

## Decisões vigentes

D1–D6 do `design.md`.

## Bloqueadores

Nenhum. Release depende de autorização do solicitante.
