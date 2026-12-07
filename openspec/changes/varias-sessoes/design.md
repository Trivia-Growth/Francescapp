## Contexto

Ver `proposal.md` (levantamento de onde a sessão única estava imposta).

## Decisões

**D1 — Navegador: orçamento em bytes, não em contagem de abas.** O risco que a expiração evitava é o cabeçalho `Cookie` passar do limite da plataforma (18.920 bytes derrubaram a origem; ~14 KB com três sessões ainda funcionavam). O orçamento (10 KiB para todas as sessões do navegador, a nova inclusa) mede o risco real: com sessões de ~4,7 KB cabem duas abas; com sessões menores, mais. Ordem de saída: `expires_at` do cookie (a sessão que renovou por último fica). Sessão ilegível sai sempre. O verificador PKCE de outro fluxo continua intocado.

**D2 — Banco: teto de 5 por conta num gatilho `AFTER INSERT` em `identidade.sessao`.** Um ponto só, que cobre as quatro admissões (Google, técnica, interna, familiar) e qualquer admissão futura, em vez de repetir a regra em cada RPC. A nova sempre fica (excluída da contagem de saída); saem as mais antigas por `admitida_em`. O encerramento usa `encerrada_em`, o mesmo campo da saída: todas as conferências de sessão já o recusam.

**D3 — Dono do gatilho sem privilégio amplo.** `ffcmapp_sessoes_limite_owner` (nologin, noinherit, nobypassrls) lê e encerra só sessões de `auth_privado.uid()` e só grava o evento `encerrar_sessao_excedente` da própria conta. Inserção sem JWT (fixture de superusuário) não encerra nada. Trava consultiva por conta (`hashtextextended('ffcm.limite_sessoes:'||id)`, chave distinta da agenda) serializa admissões simultâneas da mesma conta.

**D4 — Auditoria.** Admissão (`admitir_sessao_*`), consulta por pedido (`consultar_sessao_pedido`), saída (`encerrar_sessao_nativa`) e agora o teto (`encerrar_sessao_excedente`) ficam em `auditoria.evento` com a sessão como objeto: a lista de sessões vigentes de uma conta é reconstituível pela trilha e lida em `identidade.sessao`.

## Ameaças consideradas

| Ameaça | Mitigação | Prova |
| --- | --- | --- |
| Uma sessão encerrar outra da mesma conta (ou de outra conta) | `encerrar_sessao_nativa` compara o alvo com o `session_id` do JWT; o gatilho só alcança `auth_privado.uid()` | SQL fase 2 e 7; e2e passo 2 (cookie de A1 com `x-sessao` de B → 401) |
| Revogação/troca de perfil/vínculo deixar sessão viva | Conferências são da conta (usuário ativo, perfil = concessão, vínculo vigente) | SQL fases 4, 5 e 6; e2e passo 4 |
| Acúmulo ilimitado de sessões (sequestro antigo continua válido) | Teto de 5 por conta, a mais antiga sai | SQL fase 3; e2e passo 3 |
| `authenticated` forjar encerramento, sessão ou evento | Sem grant de UPDATE/INSERT; policy do evento exige o dono do gatilho | SQL fase 7 |
| Cookie estourar o cabeçalho e derrubar a origem | Orçamento de bytes na entrada | Vitest `cookie-sessao-acumulada.test.ts` |
| Aba de outra sessão do mesmo navegador usar o cookie errado | Já mitigado: cookie por fluxo e `x-sessao` por aba (sem mudança) | Testes existentes de `x-sessao` |

## Limitações

- Uma aba cuja sessão sai do navegador pelo orçamento continua com a linha vigente no banco até sair, vencer ou ser encerrada pelo teto.
- Avisos no aparelho: com duas abas no mesmo navegador, a inscrição segue a sessão que consultou por último; se essa aba sair, a outra volta a receber quando consultar a inscrição de novo.

## Reversão

`drop trigger sessao_limite_ativas on identidade.sessao`, drop da função, das policies e do papel (comentário da migration). No servidor, voltar `responderSessaoNova` a expirar todas as outras sessões. Sessões encerradas pelo teto continuam encerradas.
