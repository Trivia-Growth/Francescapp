# Estado — migrar-rotas-para-edge-functions

**Atualizado em:** 01/12/2026 · **Branch:** `claude/edge-sessao` · **Por:** Codex (worker da coordenação)

## Onde está

Execução retomada por decisão do dono (01/12): a Netlify serve só o frontend. 2.1 implementada e provada no deploy preview do #134 com rewrite assinado no `netlify.toml`. O commit temporário foi revertido. 2.5 parcialmente executada no projeto de produção `ndbzhtraromokxjjmoav`. Nenhum caminho de produção encaminhado para Edge Function.

## Última tarefa concluída

- `tasks.md` 0.1 levantada por decisão do dono (01/12/2026).
- 2.1 — prova histórica em `tasks.md`: preview com rewrite em `sa-east-1`, paridade sem sessão e reversão por caminho. Ativação do #134 passa pelo selo do HEAD e pela CI do repositório; os checks do site ativo são de `ffcmapp`.
- Revisão do #134 — Edge aceita só `production`, com chave por regra, `site_url` conferido, teto no `exp` e `x-nf-sign` removido antes da composição. Os dois drivers de TLS (Node/Deno) e persistência/revogação passaram com PostgreSQL 18.6 nativo sob `ffcm-banco`, em `TMPDIR` privado em disco. O selo coleta os drivers quando seu código ou suas fixtures mudam.
- 2.5 (parcial) — 34 `FFCM_*` copiadas da Netlify `production` para os segredos do Supabase; `FFCM_PROXY_ASSINATURA` criado nos dois lados e rotacionado após eco em log (valor vazado nunca publicado).
- Lote 1 republicado em `ndbzhtraromokxjjmoav` com `verify_jwt=false` + assinatura: chamada direta sem `x-nf-sign`, e com JWS `alg: none` forjado, responde `404 nao_encontrado`.

- S.2 — paridade local do #138, sob `ffcm-pilha` e guarda anti-produção, em Node 22 e Deno na porta 18538. Status, corpo e cabeçalhos coincidiram em 13 casos vigentes, dois após revogação no Auth e um com o interruptor desligado. A chamada direta sem assinatura devolveu 404.

## Próximo passo

- Lote da sessão (#138): integrar o novo contrato de assinatura à pilha local e repetir a prova de `GET /api/sessao` com conta fictícia. O corte depende do gate de login em preview (E9), da prova com assinatura real do provedor e da autorização explícita da coordenação.
- Conferir selo e CI do #138 na base `main` após o squash do #134. O commit de corte anterior está guardado em uma branch local e precede o contrato novo de assinatura.

## Bloqueadores

- Os cortes dos lotes 1–5 exigem paridade HTTP usando o Supavisor em transaction mode sem pool no isolate (D8). A leitura de sessão usa Auth/PostgREST e não passa pelo pool do cofre.
- Publicação de Edge Function pela CLI exige `--import-map supabase/functions/deno.json` com `--use-api`; sem isso o bundle falha em `pg`.
- Corte de cada lote em produção depende de aviso prévio à coordenação.
- O segredo antigo do piloto ainda consta no ambiente remoto. Provisionar as novas chaves restritas a `production`, retirar a chave compartilhada e publicar os verificadores novos exigem autorização explícita. As provas históricas do piloto não demonstram o isolamento das chaves novas nem o teto de `exp`.

## Decisões vigentes nesta mudança

- Netlify só frontend; funções no Supabase (dono, 01/12/2026; design E9).
- Encaminhamento por `[[redirects]]` gerado da tabela, `signed` + `x-region: sa-east-1`; corte = linha da tabela + retirada do `config.path` (design E9).
- `/api/sessao` (GET) antes; `/api/auth/*` e saídas no fim (coordenação, 01/12/2026; design E9).
- D1, D3–D8 de 17/11 valem; D2 superada pela decisão do dono.

## Pendente de confirmação do solicitante

- Autoridade e janela para a publicação de `auth` e o corte de `GET /api/sessao`, após revisão e gates do repositório.
