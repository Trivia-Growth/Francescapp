# Estado — cache-chaves-vault-isolate

**Atualizado em:** 05/12/2026 · **Branch:** `claude/cache-chaves-vault` · **Por:** Claude (worker Orca)

## Onde está

Retomada em 06/12/2026 como item 2 da etapa (a) do plano de arquitetura, empilhada sobre o PR do cronômetro (`claude/server-timing`). A janela limita a aquisição, conforme a decisão de revogação em até 15 min, e os envoltórios por uso saíram. Faltam a medição local e a revisão.

## Última tarefa concluída

- `tasks.md` 1.3e: correções da revisão de 06/12/2026.
- Evidência:
  - `pnpm exec vitest run netlify supabase/functions`: 1.344 testes passaram, 22 pulados.
  - `cofre-nativo.test.ts`: 3 testes novos (relógio civil recuando; último cancelamento sem segunda leitura simultânea; rajada de 9 com publicação simultânea, 9 transações e 8 retidas).
  - Typecheck sem erro.
- A medição local de 1.3d continua válida para o ganho: as correções mexem em concorrência e relógio, não na taxa de acerto.

## Próximo passo

- 1.3f: reconferência; depois `verificar:ativacao`, sair de draft (depois do #275) e acompanhar a CI.

## Bloqueadores

- Revisão independente pendente.
- Nada em produção nesta etapa (suspensão de 06/12/2026).

## Decisões vigentes nesta mudança

- TTL de 60 s por isolate. Nada de sessão ou usuário no cache. Descarte ao falhar a verificação local. Revisão independente obrigatória. Coordenação, 05/12/2026 (`design.md`).
- Revogação pode levar até 15 min (dono, 06/12/2026): a janela limita a aquisição, sem guarda a cada uso.

## Pendente de confirmação do solicitante

- Nenhuma.
