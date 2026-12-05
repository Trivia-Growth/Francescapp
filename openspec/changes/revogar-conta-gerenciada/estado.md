# Estado — revogar-conta-gerenciada

**Atualizado em:** 05/12/2026 · **Branch:** `claude/revogar-conta-interna` · **Por:** Claude (worker Orca 27)

## Onde está

Banco, servidor e tela implementados (tarefas 1.1, 2.1 e 2.2). Falta a prova conectada (3.1), depois a revisão independente e o gate.

## Última tarefa concluída — 2.2

- SQL: `scripts/local/verificar-banco.sh scripts/testar-revogar-conta-gerenciada-producao-local.sh` saiu 0 (05/12/2026), com `RV_FASE_A_NEGATIVAS_OK` … `RV_FASE_F_ACESSO_DIRETO_OK` e `RV_CONCORRENCIA_OK`. As demais provas `*_producao` da base passaram na mesma rodada.
- Positivas: revogar encerra a sessão da aplicação e a do Auth, apaga o refresh token, bloqueia o Auth, grava histórico e evento com motivo cifrado; reativar devolve o estado anterior e uma entrada nova é admitida.
- Negativas: CM (conta interna case_manager), a própria conta, atestado adulterado, campo extra e motivo sem cifra recusados sem efeito; a conta revogada não age; `authenticated` não lê o histórico nem executa a ponte; a última Administradora (inclusive a própria) e a conta técnica são protegidas; duas Administradoras revogando uma à outra ao mesmo tempo: a segunda espera a trava e é recusada.
- Vitest: `acessos-nativo` 18/18, `acessos-administracao` 17/17, `servico-acessos-http` + `compor-acessos-nativo` 8/8. `verificar:rapido` 0.

## Próximo passo

3.1 prova conectada na pilha descartável com capturas; depois revisão independente de segurança.

## Bloqueadores

- Nenhum. A pilha local espera memória livre na VM.

## Decisões vigentes

- Não redefinir `api.acesso_gerenciado_privado` nem `identidade.contexto_acesso_vigente` (o #248 os altera por troca de trecho).
- Revogação só de conta `ativo`/`aguardando_confirmacao_email`. Convite Google pendente e reserva não confirmada ficam fora.
- Migrations na faixa 20261210400000–20261210499999.

## Pendências de confirmação

- Em produção, a ponte Auth depende de `postgres` ter DML em `auth.users`, `auth.sessions` e `auth.refresh_tokens`, como no Supabase local. Conferir no release.
