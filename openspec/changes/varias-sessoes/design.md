## Contexto

Ver `proposal.md` (levantamento de onde a sessão única estava imposta).

## Decisões

**D1 — Navegador: orçamento em bytes, não em contagem de abas.** O risco que a expiração evitava é o cabeçalho `Cookie` passar do limite da plataforma (18.920 bytes derrubaram a origem; ~14 KB com três sessões ainda funcionavam). O orçamento (10 KiB para todas as sessões do navegador, a nova inclusa) mede o risco real: com sessões de ~4,7 KB cabem duas abas; com sessões menores, mais. Ordem de saída: `expires_at` do cookie (a sessão que renovou por último fica). Sessão ilegível sai sempre. O verificador PKCE de outro fluxo continua intocado.

Entradas, renovações e saídas do cliente web usam a mesma trava Web Locks na origem. O retorno Google exibe uma página curta e conclui o fluxo em POST same-origin pela mesma fila. O código fica num cookie transitório HttpOnly restrito ao callback. A troca PKCE e o consumo único continuam no Auth. A saída que passa pela fila expira só os cookies do fluxo cujo JWT encerrou a sessão. Clientes legados conservam a proteção contra respostas tardias e deixam a expiração para a poda.

A entrada e a renovação aplicam o orçamento a todos os cookies de sessão presentes no pedido mais os cookies a gravar. Quando existe disputa pelo orçamento, a poda consulta apenas os tombstones de cada conta autenticada. Descarta os cookies encerrados antes de ordenar e, ao cortar por tamanho, segue descartando as sessões mais antigas. Se a sessão a gravar exceder o teto sozinha, a Edge recusa a gravação e tenta encerrar a sessão. A garantia de concorrência se aplica ao frontend atualizado com Web Locks. Os alvos do build Vite 8 têm suporte à API. O iOS instalado exige 16.4 para avisos. [Vite](https://vite.dev/config/build-options.html#build-target), [WebKit](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/), [Mozilla](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/96).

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
| Sessão encerrada toma ou remove a inscrição antes de o Auth expirar | A RPC de avisos só altera a inscrição com a própria linha de sessão local vigente travada | SQL fase 3c |
| Cookie estourar o cabeçalho e derrubar a origem | Orçamento de bytes na entrada | Vitest `cookie-sessao-acumulada.test.ts` |
| Aba de outra sessão do mesmo navegador usar o cookie errado | Já mitigado: cookie por fluxo e `x-sessao` por aba (sem mudança) | Testes existentes de `x-sessao` |

## Limitações

- Na prática cabem duas abas entradas por navegador (sessões de ~4,7 KB); a terceira derruba a que renovou há mais tempo. Diminuir o cookie fica fora desta fatia.
- O evento `encerrar_sessao_excedente` usa um `request_id` próprio: o gatilho não conhece o pedido da admissão. A admissão que o causou é a `admitir_sessao_*` da mesma conta no mesmo instante.
- A limpeza de cookies descartados acontece após a admissão. O teto pode encerrar a sessão mais antiga antes da limpeza. Cookies sem credencial válida e falhas da chamada deixam a sessão no banco até o encerramento.
- A trava por conta serializa o teto. O e2e envia duas entradas concorrentes por conexões distintas.
- Avisos no aparelho: a inscrição pertence ao navegador e acompanha a sessão vigente que consultou por último. Saída ou descarte bloqueiam o envio para a sessão encerrada e preservam a assinatura física. O banco trava a sessão local vigente durante toda a mutação e conserva a remoção explícita por uma sessão vigente. A varredura e a renovação da inscrição seguem a regra existente.

## Reversão

Restaurar a definição anterior de `api.avisos_aparelho` e remover as funções de trava de avisos e consulta de tombstones apenas ao reverter a migration inteira. Remover o gatilho, a função, as policies e o papel do teto conforme o comentário da migration. Para voltar ao retorno Google por navegação direta, reverter o handler da Edge junto com a remoção da página de retorno do front. Os encerramentos auditados continuam válidos.
