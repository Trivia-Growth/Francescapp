# Estado — migrar-rotas-para-edge-functions

**Atualizado em:** 01/12/2026 · **Branch:** `claude/edge-lote2` · **Por:** Claude (worker da coordenação)

## Onde está

Execução retomada por decisão do dono (01/12): a Netlify serve só o frontend. 2.1 redesenhada — encaminhamento por rewrite assinado no `netlify.toml`, sem função no meio — e implementada com testes locais; falta a prova no deploy preview. 2.5 executada no projeto de produção `ndbzhtraromokxjjmoav`. Nenhum caminho de produção encaminhado para Edge Function.

## Última tarefa concluída

- `tasks.md` 0.1 levantada por decisão do dono (01/12/2026).
- 2.1 (parcial) — `pnpm exec vitest run supabase/functions/_shared/edge netlify/functions/_shared/encaminhamento-api.test.ts`: 26 passed; `pnpm run verificar:rapido` e `pnpm run typecheck:deno` limpos.
- 2.5 (parcial) — 34 `FFCM_*` copiadas da Netlify `production` para os segredos do Supabase; `FFCM_PROXY_ASSINATURA` criado nos dois lados e rotacionado após eco em log (valor vazado nunca publicado).
- Lote 1 republicado em `ndbzhtraromokxjjmoav` com `verify_jwt=false` + assinatura: chamada direta sem `x-nf-sign`, e com JWS `alg: none` forjado, responde `404 nao_encontrado`.

## Próximo passo

- 2.1: prova no deploy preview (commit temporário roteando `/api/regras-atendimento`, revertido antes de sair de draft): rewrite vence a função?, assinatura, região, cabeçalhos, recusa sem sessão (401), e efeito de `config.path` vazio.
- Lote da sessão: `/api/sessao` (GET) numa Edge Function `auth` que declara só esse caminho. Avisar a coordenação antes do corte.

## Bloqueadores

- Publicação de Edge Function pela CLI exige `--import-map supabase/functions/deno.json` com `--use-api`; sem isso o bundle falha em `pg`.
- Corte de cada lote em produção depende de aviso prévio à coordenação.

## Decisões vigentes nesta mudança

- Netlify só frontend; funções no Supabase (dono, 01/12/2026; design E9).
- Encaminhamento por `[[redirects]]` gerado da tabela, `signed` + `x-region: sa-east-1`; corte = linha da tabela + retirada do `config.path` (design E9).
- `/api/sessao` (GET) antes; `/api/auth/*` e saídas no fim (coordenação, 01/12/2026; design E9).
- D1, D3–D8 de 17/11 valem; D2 superada pela decisão do dono.

## Pendente de confirmação do solicitante

- Nenhuma.
