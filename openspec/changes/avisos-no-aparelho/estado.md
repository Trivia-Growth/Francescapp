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

## Revisão independente (4.1) e o que foi feito

Revisor: subagente sem a conclusão do autor, sobre `git diff 68b1d217..HEAD`.

- **Alto, corrigido:** a saída esperava `serviceWorker.ready`, que nunca resolve sem worker ativo, e `api.sair()` não era chamado. Agora `sairDoAparelho` usa `getRegistration()` e tem prazo total de 3 s.
- **Médio, corrigido:** inscrição não ligada à sessão. Agora guarda `sessao_id`; a reserva só entrega com a sessão vigente no Auth e não encerrada/revogada no app, e a varredura remove inscrições de sessão morta. Provado no SQL (sessão vencida não recebe; encerrada sai).
- **Médio, registrado (não corrigido):** "plano vencido" não entra na varredura. A J9 (`operacao.proximas_revisoes_plano`) só enxerga casos pelo usuário autenticado, e abrir caminho de sistema nela mexe no modelo de segurança de outra fatia. Os outros motivos da Central (pendência vencida, família sem retorno, sem registro) valem.
- **Médio, registrado:** `tarefa_atribuida` depende do PR #300 (ver Bloqueadores).
- **Baixos, corrigidos:** religar o interruptor não dispara o acumulado (estado de atenção zera ao desligar); a varredura usa só casos ativos, em lotes de 2000; par VAPID trocado faz o navegador reinscrever; lote da Edge de 20 avisos com 5 s por envio.
- **Teste de cifra:** acrescentado o exemplo publicado da RFC 8291 (seção 5); a saída confere byte a byte. Vitest 8/8.
- **Suspeitas aceitas:** a chave de despacho fica na fila interna do pg_net até o envio (só serve para esvaziar a fila já decidida); corrida de duas contas no mesmo endpoint vira erro sem efeito em dados.

- Playwright `scripts/prova-celular/avisos-aparelho.pw.ts` → 6/6 (convite e axe a 390 e 1440 px, "Agora não" e recusa no navegador sem retorno, Financeiro sem convite, push simulado no service worker real com texto por tipo e conteúdo forjado virando genérico/`#home`, clique abrindo a rota, sair removendo e cancelando). O Chromium sem interface recusa `showNotification` mesmo com permissão: a prova registra a chamada no worker, sem exibir notificação de verdade. Capturas em `test-results/avisos-aparelho/convite-avisos-{390,1440}.png` (fora do git).
- Depois das correções: prova SQL ok, `verificar:banco` + `base-producao` código 0, Vitest push 8/8, `deno check` da função de envio e da agregadora limpo, pre-push (lint, typecheck, ambiente) verde.

## Reconferência das correções (06/12/2026)

Segundo revisor independente, sobre `git diff 52641c2f..HEAD`: itens 1, 2, 3, 6 e 7 confirmados; 4 e 5 parciais. Defeitos novos, todos funcionais ou de prova, nenhum de privacidade, corrigidos:
- Sessão nova no mesmo aparelho: `consultar` com o endpoint da própria conta passa a inscrição para a sessão atual (antes a tela dizia "ligado" e nada chegava).
- Primeira observação de atenção grava `mudou_em = -infinity`: nem a CM nem o resumo diário recebem o acumulado ao implantar ou religar.
- Troca do par VAPID também detectada na consulta, para quem já estava inscrito.
- Prova SQL: sessão encerrada em `identidade.sessao`, consulta com sessão nova, desligar/religar sem rajada, tarefa da Administradora-CM. Ela pegou um grant faltante (DELETE no estado de atenção), corrigido.



- 4.2 Na ativação: `pnpm run verificar:ativacao` e o roteiro "Como testar" do PR #301.

## Ativação (07/12/2026)

- Main integrada depois do #299 (65166b47): `sw.js` mantém a mensagem de atualização do #299 e só acrescenta `push` e `notificationclick`; `main.ts` usa o registro do #299 e acrescenta a escuta de abertura de aviso; cabeçalhos `no-cache` dos dois lados preservados no `netlify.toml`.
- Snapshot de paridade de autenticação atualizado com `POST /api/avisos/aparelho` (mesmo contrato do tour).
- `pnpm run verificar:pr` em `e42ebed7`: Vitest related 1483, Playwright completo 297, Deno e provas de banco afetadas; selo gravado.
- `pnpm run verificar:ativacao` em `e42ebed7`: código 0 (Vitest; Playwright 297; os `*-postgres-local` pulados são cobertos pelo banco).
- `pnpm run verificar:banco --todos`: 180/181 ok + 1 falha esperada já registrada; `base-producao` código 0. Provas positivas e negativas de autorização/RLS executadas.
- `scripts/pr-pronto.sh`: PR #301 fora de draft.

## Próximo passo

- CI do GitHub no HEAD e teste do solicitante. O roteiro "Como testar" com push real depende dos secrets do release (bloqueador abaixo).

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

- "Plano vencido" fora da varredura (acima).
- Decididas pelo dono em 06/12/2026 e aplicadas: turno pela regra do turno não encerrado, textos por tipo, Administradora-CM recebe os avisos de CM do caso.

- "Passou a pedir atenção" = transição na regra única da Central, observada a cada 15 min; primeira observação de cada caso não avisa.
