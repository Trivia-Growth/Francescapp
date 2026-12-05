# Estado · financeiro-acesso-interno

**Onde está:** tarefas 1.1 a 2.2 concluídas na branch `claude/financeiro-interno` (base `origin/main` `dabc8c1e`). Falta revisão independente, `verificar:pr`, `pr-pronto` e CI.

**Decisões vigentes:** perfil próprio do #219 (D1 de 04/12/2026); entrada interna com os mesmos controles das demais contas internas (pedido do Orca 27). Migration na faixa reservada `20261210100000–20261210199999`.

## Evidência (fatos verificados na VM, 05/12/2026)

- `scripts/testar-financeiro-acesso-interno-producao-local.sh` (sob a trava `banco`, esquema de produção + migrations novas como `postgres`): rc=0.
  - A: profissional não cria conta Financeiro (negado e auditado, nada gravado); Administradora cria pela reserva e confirmação atestadas; entrada recusada antes do OTP; depois do OTP a sessão traz perfil e função `financeiro`, concessão `financeiro`/`interno` vinculada sem marca, quatro passos auditados; a conta Financeiro é negada em Acessos.
  - B: conta interna lê despesas de dois casos sem vínculo, registra despesa, abre comprovante, consulta valor, apuração e catálogo (aparece nele como `financeiro` ativo); vínculo novo recusado pelo gatilho; com vínculo forçado, Diário, Anamnese, Plano, Saúde, Tarefas, Meu turno, Carteira, catálogo e exportação de turno negados; contraprova do profissional vinculado lê os nove.
  - C: profissional interno sem marca negado em despesa e catálogo; `concessao_interna_ativa` (gate do turno) falsa para a conta Financeiro e verdadeira para o profissional interno.
  - D: concessão revogada, sessão revogada e conta desativada: despesa e catálogo negados (auditado) e entrada nova recusada; desfeita cada revogação, a mesma sessão volta a operar.
  - E: conversão recusada (`conflito`) para a conta Financeiro interna e para conta interna de profissional marcada, sem mudar perfil, concessão ou função.
  - F: reversão no banco descartável (audiência, reserva, grant e CHECK de volta).
  - Prova do #219 no mesmo ensaio, com a reversão desta fatia antes da dele: fases A–E verdes.
- Vitest: `web/acessos-administracao.test.tsx` 15 ok; `netlify/functions/_shared/auth-nativo/interno.test.ts` 13 ok (o caso novo falha sem o contrato: 1 falha / 12 ok).
- `verificar:rapido`: typecheck ok; lint ok após formatação.

## Próximo passo

Revisão independente (autorização), `verificar:pr`, `scripts/pr-pronto.sh`, CI.

## Pendências e bloqueadores

- Sem tela de revogação de conta de equipe (nenhuma conta tem); revogação provada no banco.
- Arquivamento: depende do arquivamento de `financeiro-perfil-proprio` (o delta modifica FR-094, que entra por ele).
- Produção: migration não aplicada; nada criado fora do banco descartável.
