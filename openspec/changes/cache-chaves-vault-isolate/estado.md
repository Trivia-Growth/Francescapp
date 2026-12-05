# Estado — cache-chaves-vault-isolate

**Atualizado em:** 05/12/2026 · **Branch:** `claude/cache-chaves-vault` · **Por:** Claude (worker Orca)

## Onde está

Janela de 60 s contada do início da leitura do Vault e conferida em cada uso, inclusive no acesso às chaves de idempotência. Cargas em voo não são expulsas, o temporizador é cancelado na remoção e a releitura respeita o sinal do pedido. Falta a nova conferência.

## Última tarefa concluída

- `tasks.md` 1.3b: correções da reconferência.
- Evidência:
  - `pnpm exec vitest run netlify/functions/_shared/cofre-nativo.test.ts`: 31 testes passaram.
  - Novos casos: atraso entre leituras, carga vencida, idempotência fora da janela, cancelamento na releitura, rajada de 9 combinações e cancelamento do temporizador.

## Próximo passo

- 1.3c: suíte afetada e `verificar:rapido`; depois, nova conferência pelo revisor.

## Bloqueadores

- Nova conferência pendente.
- A coordenação pediu para manter em draft até depois do caderno de domingo se não convergir até as 22h.
- Medição em produção (1.4) depende de merge e release autorizados.

## Decisões vigentes nesta mudança

- TTL de 60 s por isolate. Nada de sessão ou usuário no cache. Descarte ao falhar a verificação local. Revisão independente obrigatória. Coordenação, 05/12/2026 (`design.md`).

## Pendente de confirmação do solicitante

- Nenhuma.
