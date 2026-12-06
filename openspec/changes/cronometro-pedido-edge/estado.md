# Estado — cronometro-pedido-edge

**Atualizado em:** 06/12/2026 · **Branch:** `claude/server-timing` · **Por:** Claude (worker Orca)

## Onde está

Cronômetro por etapa implementado e usado na medição local da etapa (a). Falta a revisão independente e a CI.

## Última tarefa concluída

- `tasks.md` 1.6a: correções da revisão independente.
- Evidência:
  - `cronometro-pedido.test.ts`: 9 testes passaram (3 novos: método de extensão, formato antes da assinatura, OTP medido).
  - `supabase/functions`, `auth-nativo`, `cofre-nativo` e configuração: 539 testes passaram, 6 pulados.
  - `deno check` de `auth` e `api` passou; typecheck sem erro.

## Próximo passo

- 1.6b: reconferência; depois `verificar:ativacao`, sair de draft e acompanhar a CI.

## Bloqueadores

- Revisão independente pendente.
- Nada em produção nesta etapa: testes automáticos em produção estão suspensos em 06/12/2026.

## Decisões vigentes nesta mudança

- `FFCM_SERVER_TIMING` desligado por padrão. Cabeçalho e registro levam só etapa, contagem, ms e o padrão de rota (`proposal.md`).

## Pendente de confirmação do solicitante

- Ligar o cronômetro em produção, e em que modo (`registro` não expõe nada ao navegador), fica para quando o dono liberar.
