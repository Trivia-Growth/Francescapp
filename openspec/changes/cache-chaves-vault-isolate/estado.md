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

- **Retomar depois do caderno de domingo**, por decisão da coordenação de 05/12/2026.
- **Bloqueante restante** (3ª revisão, sobre `a958e7a1`): as chaves de idempotência são conferidas só no acesso à cópia. `calcularCandidatosConcessao` (`idempotencia-concessao-equipe.ts`) faz `importKey` e dois `sign` depois do acesso, então uma assinatura pode começar com a chave vencida ou descartada.
- **Caminho sugerido:** mover o cálculo dos candidatos para dentro do cofre, como método guardado. A vigência seria conferida imediatamente antes de cada `sign`, e as chaves brutas deixariam de sair do cofre. Testar pausando `importKey` ou o primeiro `sign` até vencer.
- **Observação do revisor:** a guarda dos métodos (cifra, cursor, atestado) fica na entrada da chamada. Se a garantia tiver de valer por chamada ao Web Crypto, métodos com pausa interna, como `atestarEntrada` (digest antes do `sign`), precisam de guarda mais próxima da operação.

## Bloqueadores

- Bloqueante de idempotência acima.
- Medição em produção (1.4) depende de merge e release autorizados.

## Decisões vigentes nesta mudança

- TTL de 60 s por isolate. Nada de sessão ou usuário no cache. Descarte ao falhar a verificação local. Revisão independente obrigatória. Coordenação, 05/12/2026 (`design.md`).

## Pendente de confirmação do solicitante

- Nenhuma.
