# Estado — migrar-rotas-para-edge-functions

**Atualizado em:** 01/12/2026 · **Branch:** `codex/edge-barreiras` · **Por:** Codex (worker da coordenação)

## Onde está

Execução retomada por decisão do dono (01/12): a Netlify serve só o frontend. 2.1 implementada e provada no deploy preview do #134 com rewrite assinado no `netlify.toml`. O commit temporário foi revertido. 2.5 parcialmente executada no projeto de produção `ndbzhtraromokxjjmoav`. Nenhum caminho de produção encaminhado para Edge Function.

## Última tarefa concluída

- `tasks.md` 0.1 levantada por decisão do dono (01/12/2026).
- 2.1 — prova histórica em `tasks.md`: preview com rewrite em `sa-east-1`, paridade sem sessão e reversão por caminho. Ativação do #134 passa pelo selo do HEAD e pela CI do repositório; os checks do site ativo são de `ffcmapp`.
- 2.5 (parcial) — 34 `FFCM_*` copiadas da Netlify `production` para os segredos do Supabase; `FFCM_PROXY_ASSINATURA` criado nos dois lados e rotacionado após eco em log (valor vazado nunca publicado).
- Lote 1 republicado em `ndbzhtraromokxjjmoav` com `verify_jwt=false` + assinatura: chamada direta sem `x-nf-sign`, e com JWS `alg: none` forjado, responde `404 nao_encontrado`.

- S.2 — paridade local do #138, sob `ffcm-pilha` e guarda anti-produção, em Node 22 e Deno na porta 18538. Status, corpo e cabeçalhos coincidiram em 13 casos vigentes, dois após revogação no Auth e um com o interruptor desligado. A chamada direta sem assinatura devolveu 404.


- 1.3 (D8) — `GET /api/regras-atendimento` passa em cinco casos de paridade HTTP pela pilha fictícia com Supavisor transaction `:55425` e em um caso adicional com papel Vault retirado (503). Chamada direta sem assinatura: 404. Prova SQL confirmou papel restrito, `SET LOCAL ROLE` e retorno ao login após o commit. Não restou conexão cliente Deno ociosa.
- A composição Edge seleciona uma conexão `pg.Client` por transação. A composição Netlify continua criando o seu `pg.Pool`. O cofre passou a verificar cancelamento diretamente antes de consultar para aceitar a conexão imutável do adaptador.

- 4.1–4.3 — lote 2 preparado nos quatro entrypoints Edge com os 16 destinos Netlify. Pilha fictícia sob trava e em disco: Deno pelo Supavisor `:55425` e Node pelo banco TLS, 51 comparações sem divergência e quatro 404 sem assinatura. SQL direto confirmou os perfis, o atestado, os grants e os 12 comandos autorizados com trilha nos dois runtimes. Sete provas SQL de domínio passaram.

## Próximo passo

- Revisar de forma independente as quatro barreiras do lote 2 no fluxo da Home e resolver os gates de 3.2–3.4 e S.5 antes de encaminhar caminhos.
- Revisar de forma independente o diff D8 e reexecutar as demais matrizes via `:55425`.
- Aguardar a revisão do #134 e conferir os gates do #138.
- A publicação de `auth` e o corte de `GET /api/sessao` exigem autorização explícita da coordenação. O commit de corte está guardado em uma branch local.

## Bloqueadores

- Lote 2 permanece em draft: 3.2 aberta, 3.3 ainda sem corte e medição de 3.4 anterior ao acesso ao banco. S.5, revisão independente, autorização do corte e prova no runtime publicado pendentes.
- Os cortes dos lotes 1–5 exigem paridade HTTP usando o Supavisor em transaction mode sem pool no isolate (D8). A leitura de sessão usa Auth/PostgREST e não passa pelo pool do cofre.
- Publicação de Edge Function pela CLI exige `--import-map supabase/functions/deno.json` com `--use-api`; sem isso o bundle falha em `pg`.
- Corte de cada lote em produção depende de aviso prévio à coordenação.

## Decisões vigentes nesta mudança

- Netlify só frontend; funções no Supabase (dono, 01/12/2026; design E9).
- Encaminhamento por `[[redirects]]` gerado da tabela, `signed` + `x-region: sa-east-1`; corte = linha da tabela + retirada do `config.path` (design E9).
- `/api/sessao` (GET) antes; `/api/auth/*` e saídas no fim (coordenação, 01/12/2026; design E9).
- D1, D3–D8 de 17/11 valem; D2 superada pela decisão do dono.

## Pendente de confirmação do solicitante

- Autoridade e janela para a publicação de `auth` e o corte de `GET /api/sessao`, após revisão e gates do repositório.
