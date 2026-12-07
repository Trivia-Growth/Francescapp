# Tasks

## 1. Banco
- [x] 1.1 Migration `20261215300000_avisos_aparelho.sql`: inscrição, fila, estado de atenção, triggers, varredura, resumo, reserva, RPC; núcleo da regra de atenção.
- [x] 1.2 Migration `20261215300100_avisos_aparelho_cron.sql`: pg_cron e disparo por pg_net.
- [x] 1.3 Prova SQL `supabase/tests/avisos_aparelho_local.sql` (`scripts/testar-avisos-aparelho-local.sh`).

## 2. Edge
- [x] 2.1 VAPID e `aes128gcm` com WebCrypto; despacho da fila; função `avisos-aparelho-envio`.
- [x] 2.2 Rota `/api/avisos-aparelho` na agregadora; contrato em `packages/contracts`.
- [x] 2.3 Vitest `supabase/functions/_shared/push/web-push.test.ts`.

## 3. Web
- [x] 3.1 Convite discreto, recusa lembrada, saída que desliga.
- [x] 3.2 Service worker: mostrar e abrir, sem tocar no cache.
- [x] 3.3 Guia de instalação: iPhone só com app instalado (iOS 16.4+).
- [x] 3.4 Playwright `scripts/prova-celular/avisos-aparelho.pw.ts` com push simulado; capturas 390/1440.

## 4. Fechamento
- [x] 4.1 Revisão independente de privacidade (achados e tratamento em `estado.md`).
- [x] 4.2 `verificar:ativacao`, `verificar:pr` e `verificar:banco --todos` na ativação (roteiro com push real fica para o release).
- [x] 4.3 Main integrada depois do #299; `sw.js` construído sobre o worker dele.
- [x] 4.4 #300 na main: tabela da prova local com as colunas idênticas às da migration dele; trigger provado sobre o esquema de produção (`avisos_aparelho_tarefa_producao.sql`).
