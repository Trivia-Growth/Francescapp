# Estado — cache-chaves-vault-isolate

**Atualizado em:** 05/12/2026 · **Branch:** `claude/cache-chaves-vault` · **Por:** Claude (worker Orca)

## Onde está

Janela de 60 s das chaves do cofre implementada. A revisão independente foi feita e os achados 1, 2, 3, 5 e 6 foram corrigidos. Falta o revisor conferir a correção e a CI ficar verde.

## Última tarefa concluída

- `tasks.md` 1.3a: correções da revisão do #258.
  - Vigência conferida em cada uso de chave.
  - Janela contada a partir da leitura do Vault.
  - Desvínculo por temporizador e limite de 8 combinações.
  - Destino do banco na chave do cache.
  - Documentação de `key_id` e do `ROLLBACK`.
- Evidência:
  - `pnpm exec vitest run netlify supabase/functions --maxWorkers=2`: 1.279 testes passaram, 22 pulados (os que exigem pilha local).
  - `cofre-nativo.test.ts`: 25 testes passaram, 4 deles novos para as fronteiras da revisão.
  - `pnpm run verificar:rapido`: lint e typecheck passaram.

## Próximo passo

- 1.3b: pedir ao revisor a conferência do diff da correção e acompanhar a CI do #258.

## Bloqueadores

- Conferência da correção pelo revisor independente.
- Medição em produção (1.4) depende de merge e release autorizados.

## Decisões vigentes nesta mudança

- TTL de 60 s por isolate. Nada de sessão ou usuário no cache. Descarte ao falhar a verificação local. Revisão independente obrigatória. Coordenação, 05/12/2026 (`design.md`).

## Pendente de confirmação do solicitante

- Nenhuma.
