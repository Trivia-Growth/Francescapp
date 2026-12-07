## Contexto

Ver `proposal.md` (levantamento de onde a sessão única estava imposta).

## Decisões

**D1 — Navegador: orçamento em bytes, não em contagem de abas.** O risco que a expiração evitava é o cabeçalho `Cookie` passar do limite da plataforma (18.920 bytes derrubaram a origem; ~14 KB com três sessões ainda funcionavam). O orçamento (10 KiB para todas as sessões do navegador, a nova inclusa) mede o risco real: com sessões de ~4,7 KB cabem duas abas; com sessões menores, mais. Ordem de saída: `expires_at` do cookie (a sessão que renovou por último fica). Sessão ilegível sai sempre. O verificador PKCE de outro fluxo continua intocado.

**D2 — Banco: teto de 5 por conta num gatilho `AFTER INSERT` em `identidade.sessao`.** Um ponto só, que cobre as quatro admissões (Google, técnica, interna, familiar) e qualquer admissão futura, em vez de repetir a regra em cada RPC. A nova sempre fica (excluída da contagem de saída); saem as mais antigas por `admitida_em`. O encerramento usa `encerrada_em`, o mesmo campo da saída: todas as conferências de sessão já o recusam.

O [Supabase Auth documenta sessão única por conta e limites de duração](https://supabase.com/docs/guides/auth/sessions#limiting-session-lifetime-and-number-of-allowed-sessions-per-user). O teto de cinco com encerramento auditado usa a tabela de admissões existente e não requer recursos pagos adicionais.

**D3 — Dono do gatilho sem privilégio amplo.** `ffcmapp_sessoes_limite_owner` (nologin, noinherit, nobypassrls) lê e encerra só sessões de `auth_privado.uid()` e só grava o evento `encerrar_sessao_excedente` da própria conta. Inserção sem JWT (fixture de superusuário) não encerra nada. Trava consultiva por conta (`hashtextextended('ffcm.limite_sessoes:'||id)`, chave distinta da agenda) serializa admissões simultâneas da mesma conta.

**D4 — Auditoria.** Admissão (`admitir_sessao_*`), consulta por pedido (`consultar_sessao_pedido`), saída (`encerrar_sessao_nativa`) e teto (`encerrar_sessao_excedente`) gravam a sessão como objeto em `auditoria.evento`. O encerramento por descarte no navegador usa o evento da saída com o `request_id` da entrada. A lista de sessões vigentes de uma conta fica em `identidade.sessao`.

**D5 — Encerrar as sessões descartadas pelo orçamento.** A aba perde a capacidade de renovar ao perder o cookie, mas a linha continuaria ocupando o teto. A Edge seleciona somente cookies descartados da conta recém-admitida e exclui a sessão nova e as que ainda têm outro cookie preservado. Para encerrar uma sessão descartada, usa o JWT daquele cookie em `api.encerrar_sessao_nativa`. O gateway valida o JWT e a RPC exige que o alvo seja a sessão do token. A limpeza tem prazo curto. Se o JWT tiver vencido ou a chamada falhar, a entrada prossegue e o teto ainda limita a conta.

## Ameaças consideradas

| Ameaça | Mitigação | Prova |
| --- | --- | --- |
| Uma sessão encerrar outra da mesma conta (ou de outra conta) | `encerrar_sessao_nativa` compara o alvo com o `session_id` do JWT; o gatilho só alcança `auth_privado.uid()` | SQL fase 2 e 7; e2e passo 2 (cookie de A1 com `x-sessao` de B → 401) |
| Revogação/troca de perfil/vínculo deixar sessão viva | Conferências são da conta (usuário ativo, perfil = concessão, vínculo vigente) | SQL fases 4, 5 e 6; e2e passo 4 |
| Acúmulo ilimitado de sessões | Teto de 5 por conta, a mais antiga sai. A Edge tenta encerrar sessões que perderam o cookie | SQL fases 3 e 3b, e2e passo 3 e Vitest |
| `session_id` forjado no cookie para encerrar sessão alheia | Gateway exige o JWT da sessão descartada e o banco exige o alvo igual ao `session_id` do JWT | SQL fase 2, e2e passos 2 e 3 e Vitest |
| `authenticated` forjar encerramento, sessão ou evento | Sem grant de UPDATE/INSERT; policy do evento exige o dono do gatilho | SQL fase 7 |
| Cookie estourar o cabeçalho e derrubar a origem | Orçamento de bytes na entrada | Vitest `cookie-sessao-acumulada.test.ts` |
| Aba de outra sessão do mesmo navegador usar o cookie errado | Já mitigado: cookie por fluxo e `x-sessao` por aba (sem mudança) | Testes existentes de `x-sessao` |

## Limitações

- Na prática cabem duas abas entradas por navegador (sessões de ~4,7 KB); a terceira derruba a que renovou há mais tempo. Diminuir o cookie fica fora desta fatia.
- O evento `encerrar_sessao_excedente` usa um `request_id` próprio: o gatilho não conhece o pedido da admissão. A admissão que o causou é a `admitir_sessao_*` da mesma conta no mesmo instante.
- A limpeza de cookies descartados acontece após a admissão. O teto pode encerrar a sessão mais antiga antes da limpeza. Cookies sem credencial válida e falhas da chamada deixam a sessão no banco até o encerramento.
- A trava por conta serializa o teto. O e2e envia duas entradas concorrentes por conexões distintas.
- Avisos no aparelho: a inscrição pertence ao navegador, acompanha a sessão que consultou por último e a saída desliga os avisos naquele aparelho, conforme o comportamento existente.

## Reversão

`drop trigger sessao_limite_ativas on identidade.sessao`, drop da função, das policies e do papel (comentário da migration). No servidor, voltar `responderSessaoNova` a expirar todas as outras sessões. Sessões encerradas pelo teto continuam encerradas.
