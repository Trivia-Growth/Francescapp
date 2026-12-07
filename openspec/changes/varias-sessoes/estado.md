# Estado — varias-sessoes

**Atualizado em:** 07/12/2026 · **Branch:** `claude/varias-sessoes` · **Por:** Codex (worker Orca)

## Onde está

PR #329 em draft, na mesma branch aberta a partir da `origin/main` em `1444acd2`. O teto de cinco sessões por conta e a limpeza de cookies foram validados em bancada. A limpeza reutiliza a RPC de saída com o JWT da sessão descartada, sem abrir uma operação para que uma sessão encerre outra.

## Última tarefa concluída

- **1.4–1.5** — O navegador preserva sessões dentro do orçamento de 10 KiB. Ao descartar um cookie da mesma conta, a Edge tenta encerrar a sessão com a credencial daquele cookie. O Vitest de cookies, callback, callback concorrente, entrada interna, técnica e serialização passou (6 arquivos, 55 testes). Cobertura nova de credencial da sessão descartada, cookie duplicado da mesma sessão, cookie de outra conta e falha da limpeza.
- **Bancada conectada (ES256)** — `FFCM_PILHA_ES256=1 FFCM_PILHA_JWT_EXPIRY=175 FFCM_TOKEN_LOCAL=true FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/varias-sessoes.sh` passou em Supabase local, Deno e Chromium. B renovou o próprio token e recebeu 401 ao tentar renovar ou encerrar o alvo de outra sessão. A1 e sua duplicata caíram juntas na saída, e A2 e B seguiram. O descarte de C ficou auditado, duas admissões concorrentes respeitaram o teto e a revogação recusou B e D no pedido seguinte, inclusive a renovação de B. Trilha da conta fictícia: 8 admissões, 2 saídas e 1 encerramento pelo teto.
- **Bancada conectada (modo padrão)** — `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/varias-sessoes.sh` passou com os mesmos cenários de convivência, saída, descarte, teto e revogação e a mesma trilha de auditoria.
- **Banco (1.3)** — `scripts/local/verificar-banco.sh scripts/testar-varias-sessoes-producao-local.sh` registrou 1/1 suíte aprovada, restauração do esquema de referência e marcas `VS_FASE_1_CONVIVEM_OK` a `VS_FASE_7_ACESSO_DIRETO_OK`, incluindo `VS_FASE_3B_TECNICA_OK`. A fase de vínculo prova que o caso deixa de aparecer em todas as sessões. A revogação da conta e a troca de perfil já derrubam as sessões na barreira de autorização.
- **Checagens locais** — `pnpm run verificar:rapido` passou em migrations, ambiente, lint e typecheck. `pnpm exec openspec validate varias-sessoes --strict` passou. A VM usou Node 24 e o projeto declara Node 22.

## Próximo passo

1.6 revisão independente do diff do PR nos eixos padrões e especificação. Após aprovação, 1.7 roda `verificar:ativacao`, `verificar:banco --todos`, o roteiro “Como testar” e o selo `verificar:pr` antes de `scripts/pr-pronto.sh`.

## Bloqueadores

- Tarefa 2.1. A configuração de sessão única do Supabase Auth de produção ainda precisa ser conferida em operação autorizada.

## Decisões vigentes

- Decisão do dono de 07/12/2026. Até cinco sessões por conta, encerramento auditado da mais antiga e autorização por pedido em todas as sessões. A lista de admissões vigentes fica em `identidade.sessao`, com trilha em `auditoria.evento`.
- O orçamento de cookies preserva normalmente duas sessões no mesmo navegador. A limpeza opcional é limitada à própria credencial e à mesma conta. O limite de banco continua aplicável se a limpeza falhar.
