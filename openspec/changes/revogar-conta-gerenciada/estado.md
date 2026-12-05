# Estado — revogar-conta-gerenciada

**Atualizado em:** 05/12/2026 · **Branch:** `claude/revogar-conta-interna` · **Por:** Claude (worker Orca 27)

## Onde está

Banco, servidor, tela, prova conectada e revisão de segurança concluídos (1.1 a 3.2). Falta o gate de ativação, `pr-pronto` e CI (3.3).

## Última tarefa concluída — 3.2

- **Prova conectada** (`FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/revogar-conta.sh`, 05/12/2026, `ORCA27_REVOGACAO_E2E_OK`), com GoTrue real e a agregadora `api`:
  - A conta interna entra (senha no GoTrue mais admissão pela RPC real) e `/api/sessao` responde 200.
  - Negativos: CM 403, a própria conta 403, origem alheia e pedido sem sessão recusados, sem efeito.
  - A Administradora revoga (200, `sessoes_encerradas ≥ 2`). Na hora, a mesma sessão leva 401, a renovação no GoTrue dá 400 e a senha no GoTrue dá 400 `user_banned`. O JWT antigo não é readmitido.
  - A lista mostra quem, quando e o motivo, sem envelope cifrado. O evento auditado leva o motivo cifrado.
  - Na reativação, a sessão antiga continua 401 e a mesma senha volta a entrar.
  - Capturas a 390 e 1440 px em `~/worktrees/revogar-conta-interna-evidencias/`.
- **Limitações da prova conectada:**
  - A rota `/api/auth/interno` fica na Edge `auth`, fora da agregadora servida pela pilha. A entrada foi reproduzida com senha no GoTrue, `admitir_sessao_interna_nativa` e cookies do SDK.
  - A fixture `plano.sql` grava as contas Família com envelope `{}`, e a lista de Acessos falha fechada já na main. A prova regrava envelopes fictícios na pilha.
  - Recusas do CM e da própria conta param no servidor, antes do banco (mesmo padrão da criação). A auditoria de recusa no banco é a da fase A do SQL.
  - A última Administradora e a conta técnica estão provadas só no SQL.
- **Revisão independente de segurança** (`~/worktrees/rev-252-relatorio.md`), sem bloqueante. Corrigido:
  - trava consultiva antes de qualquer lock de linha, que eliminou o deadlock entre duas Administradoras; a prova de concorrência agora exige a espera na trava;
  - rollback que retirava `update(versao)`, que já existia antes;
  - ação auditada só depois do atestado validado;
  - falha da ponte Auth deixou de virar `sem_permissao`;
  - tokens de uso único apagados na revogação.
- **Ficaram como limites:**
  - a reativação limpa qualquer `banned_until`;
  - uma concessão Google pendente antiga do mesmo e-mail;
  - a contagem de Administradoras Google com o login Google desligado;
  - a ausência de segunda aprovação.

## Tarefa anterior — 2.2


- SQL: `scripts/local/verificar-banco.sh scripts/testar-revogar-conta-gerenciada-producao-local.sh` saiu 0 (05/12/2026), com `RV_FASE_A_NEGATIVAS_OK` … `RV_FASE_F_ACESSO_DIRETO_OK` e `RV_CONCORRENCIA_OK`. As demais provas `*_producao` da base passaram na mesma rodada.
- Positivas: revogar encerra a sessão da aplicação e a do Auth, apaga o refresh token, bloqueia o Auth, grava histórico e evento com motivo cifrado; reativar devolve o estado anterior e uma entrada nova é admitida.
- Negativas: CM (conta interna case_manager), a própria conta, atestado adulterado, campo extra e motivo sem cifra recusados sem efeito; a conta revogada não age; `authenticated` não lê o histórico nem executa a ponte; a última Administradora (inclusive a própria) e a conta técnica são protegidas; duas Administradoras revogando uma à outra ao mesmo tempo: a segunda espera a trava e é recusada.
- Vitest: `acessos-nativo` 18/18, `acessos-administracao` 17/17, `servico-acessos-http` + `compor-acessos-nativo` 8/8. `verificar:rapido` 0.

## Próximo passo

3.3: `pnpm run verificar:pr`, `scripts/pr-pronto.sh` e CI verde.

## Bloqueadores

- Nenhum.

## Decisões vigentes

- Não redefinir `api.acesso_gerenciado_privado` nem `identidade.contexto_acesso_vigente` (o #248 os altera por troca de trecho).
- Revogação só de conta `ativo`/`aguardando_confirmacao_email`. Convite Google pendente e reserva não confirmada ficam fora.
- Migration renumerada para `20261211400000`: a faixa atribuída (20261210400000–20261210499999) ficou abaixo da maior da main (`20261211100000`, #242) e o `verificar:migrations` recusa. Número único, acima da main e de todos os PRs abertos (o maior aberto é `20261211300000`, #247).

## Pendências de confirmação

- Em produção, a ponte Auth depende de `postgres` ter DML em `auth.users`, `auth.sessions` e `auth.refresh_tokens`, como no Supabase local. Conferir no release.
