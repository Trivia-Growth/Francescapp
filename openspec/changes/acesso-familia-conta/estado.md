# Estado — acesso-familia-conta

**Atualizado em:** 05/12/2026 · **Branch:** `claude/acesso-familia-conta` · **Por:** Claude (worker Orca 27)

## Onde está

Tarefas 1 a 5 implementadas: conta interna nasce confirmada no Auth com o código como prova de posse; `api.vinculo_familia` (migration `20261211500000`), domínio `vinculo-familia` na agregadora e a seção "Acesso da família" da Ficha dão, listam e encerram acesso de conta Família. Prova conectada em execução.

## Última tarefa concluída

- `tasks.md` 5 — tela do Acesso da família.
- Evidência: `scripts/local/verificar-banco.sh scripts/testar-vinculo-familia-local.sh` → 1/1 ok (positivos e negativos de autorização, revogação, senha antes do código); `verificar-banco.sh` também aplicou a migration sobre o esquema de produção (`base-producao`, OK). Vitest: `vinculo-familia.test.ts` 5/5, `acesso-familia.test.tsx` 4/4, `acessos-nativo.test.ts` + `compor-acessos-nativo.test.ts` 16/16, encaminhamento/agregadora 23/23. `pnpm run verificar:rapido` (lint, typecheck, migrations, ambiente) ok.

## Próximo passo

- Tarefa 6: `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/acesso-familia-conta.sh`.
- Tarefa 7: revisão independente de segurança, `verificar:ativacao`, `scripts/pr-pronto.sh`.

## Bloqueadores

- Publicação (fora desta fatia, exige autorização): migrations remotas `20261211500000` e `20261211500100`, publicação da agregadora `api` e as variáveis `NETLIFY_ASSINATURA_ROTA_B283FEA1EDAA30690D6DE4E3` (`/api/vinculo-familia/revogacao`) e `NETLIFY_ASSINATURA_ROTA_6064A00724D3C9301A79665C` (`/api/vinculo-familia`) no contexto production da Netlify.
- Contas internas já criadas em produção sem senha não são reparadas por esta fatia.
- Fora desta fatia (pedido da coordenação em 05/12/2026): revogar e reativar conta interna em Configuração › Acessos, com auditoria e queda da sessão ativa. Não há RPC nem estado para isso hoje (`identidade.acesso_gerenciado` não tem estado revogado); precisa de fatia própria.

## Decisões vigentes nesta mudança

- 05/12/2026 — Conta interna criada com `email_confirm: true`; o código continua obrigatório antes da senha (design.md).
- 05/12/2026 — Conta Família encontrada pelo HMAC do e-mail; só conta ativa; Administradora e CM responsável (`cadastro.gere_caso`) (design.md).
- Recusas no envelope público existente, sem código de erro novo (design.md).

## Pendente de confirmação do solicitante

- Nenhuma.
