# Estado — avisos-no-aparelho

**Atualizado em:** 06/12/2026 · **Branch:** `claude/notificacoes-push` · **Por:** Claude (worker Orca, item 36)

## Onde está

Fatia completa no código, base `68b1d217` de `origin/main`: banco (inscrição, fila, triggers, varredura, resumo, reserva), Edge (VAPID + `aes128gcm` com WebCrypto, função de envio, rota `/api/avisos/aparelho`), web (convite, saída que desliga, service worker) e guia do iPhone. Nada aplicado em produção.

## Última tarefa concluída

- `tasks.md` 1.1–3.4.
- Evidência:
  - `scripts/local/pg.sh sh scripts/testar-avisos-aparelho-local.sh` → `avisos_aparelho_local: ok`, código 0. Cobre ACL (nada direto a `authenticated`/`anon`/`service_role`, executor só reserva e limpa, owner sem colunas de conteúdo), interruptor desligado, endereços recusados (fora da lista, http, sufixo forjado), sessão alheia, RLS da API (consultar/remover aparelho alheio), destino por perfil de cada tipo, retificação sem reaviso, varredura sem repetição, alcance da Central preservado, vínculo revogado antes do envio, campos da reserva, 410, troca de conta no aparelho, remoção, conta desativada, auditoria.
  - `pnpm run verificar:banco` com a suíte nova, as duas cadeias e a Central → 3/4 ok + 1 falha esperada já registrada (cadeia sem superusuário, `divida-cadeia-migrations.md`); `base-producao` (esquema de produção + migrations novas + provas `*_producao`) código 0.
  - Vitest: `supabase/functions/_shared/push/web-push.test.ts` 7/7 (assinatura VAPID verificada com chave de teste e recusada com outra; cifra decifrada pelo aparelho fictício e não por outro; 410/404; nada fora dos serviços de push; despacho e chave de despacho). Com `rota-avisos-aparelho.test.ts`, encaminhamento, agregadora e casca offline: 48/48.
  - `pnpm run verificar:rapido`: typecheck e lint limpos depois das correções (rodado antes da última rodada; repetir no fechamento).

## Próximo passo

- 4.1 Revisão independente de privacidade (subagente, sem a conclusão do autor).
- Playwright `scripts/prova-celular/avisos-aparelho.pw.ts` e capturas 390/1440 (aguardando vaga na fila `ffcm-testes`).

## Bloqueadores

- Web Push real (FCM/Apple/Mozilla) não foi exercitado: só VAPID e cifra contra aparelho fictício e push simulado no service worker. Prova real exige o release (secrets, Vault, pg_net) — fora deste PR.
- iPhone e Android físicos não testados.
- `tarefa_atribuida` depende do PR #300 (`cadastro.tarefa_atribuicao`). Sem ele, o trigger não é criado. Se o #300 for aplicado depois desta migration, o trigger precisa ser criado na dele.

## Decisões vigentes

- Decisões do dono de 06/12/2026 em `proposal.md`.
- Rota em `/api/avisos/aparelho` para reaproveitar a chave de assinatura do prefixo `/api/avisos` (sem variável nova na Netlify).
- Interruptor `ffcm.avisos_aparelho.ativo` nasce desligado.
- Entrega no máximo uma vez (reserva marca antes do envio).

## Pendências de confirmação

- "Turno aberto há muito tempo" = duração padrão + tolerância de atraso da Configuração.
- "Passou a pedir atenção" = transição na regra única da Central, observada a cada 15 min; primeira observação de cada caso não avisa.
- Texto de cada tipo em `web/public/avisos-aparelho-sw.js` (ex.: "A família registrou um relato no Diário.").
