# Estado — cronometro-pedido-edge

**Atualizado em:** 06/12/2026 · **Branch:** `claude/server-timing` · **Por:** Claude (worker Orca)

## Onde está

Cronômetro por etapa implementado e usado na medição local da etapa (a). Falta a revisão independente e a CI.

## Última tarefa concluída

- `tasks.md` 1.5: medição local "antes".
- Evidência:
  - `cronometro-pedido.test.ts`: 6 testes passaram.
  - `supabase/functions/_shared`, `cofre-nativo`, `configuracao-servidor-falha` e `auth-nativo`: 536 testes passaram, 6 pulados.
  - `deno check` de `funcao-edge.ts`, `api/index.ts` e `auth/index.ts` passou.
  - `pnpm run verificar:rapido` passou, assim como `verificar-ambiente.mjs`.
  - Bancada `medir-telas.sh` na pilha descartável: exit 0. Resultado no relatório da etapa (a), fora do repositório.

## Próximo passo

- 1.6: revisão independente; depois `verificar:ativacao` e CI.

## Bloqueadores

- Revisão independente pendente.
- Nada em produção nesta etapa: testes automáticos em produção estão suspensos em 06/12/2026.

## Decisões vigentes nesta mudança

- `FFCM_SERVER_TIMING` desligado por padrão. Cabeçalho e registro levam só etapa, contagem, ms e o padrão de rota (`proposal.md`).

## Pendente de confirmação do solicitante

- Ligar o cronômetro em produção, e em que modo (`registro` não expõe nada ao navegador), fica para quando o dono liberar.
