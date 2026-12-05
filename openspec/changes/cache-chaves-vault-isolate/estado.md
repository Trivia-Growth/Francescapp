# Estado — cache-chaves-vault-isolate

**Atualizado em:** 05/12/2026 · **Branch:** `claude/cache-chaves-vault` · **Por:** Claude (worker Orca)

## Onde está

Janela de 60 s das chaves do cofre implementada em `carregarCofreNativo`, com testes. Falta a revisão independente e a CI.

## Última tarefa concluída

- `tasks.md` 1.2: testes da janela.
- Evidência:
  - `pnpm exec vitest run netlify/functions/_shared/cofre-nativo.test.ts netlify/functions/_shared/compor-pacientes-nativo.test.ts`: 45 passaram.
  - A primeira rodada de `vitest run netlify supabase/functions` acusou 1 falha, o cancelamento com conexão atrasada em `compor-pacientes-nativo.test.ts`. O teste foi corrigido com o aborto por último interessado e voltou a passar.

## Próximo passo

- 1.3: PR draft aberto; pedir a revisão independente e acompanhar a CI.

## Bloqueadores

- Revisão independente pendente (obrigatória, coordenação, 05/12/2026).
- Medição em produção (1.4) depende de merge e release autorizados.

## Decisões vigentes nesta mudança

- TTL de 60 s por isolate. Nada de sessão ou usuário no cache. Descarte ao falhar a verificação local. Revisão independente obrigatória. Coordenação, 05/12/2026 (`design.md`).

## Pendente de confirmação do solicitante

- Nenhuma.
