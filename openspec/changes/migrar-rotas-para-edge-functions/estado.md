# Estado — migrar-rotas-para-edge-functions

**Atualizado em:** 01/12/2026 · **Branch:** `claude/edge-sessao` · **Por:** Codex (worker da coordenação)

## Onde está

Execução retomada por decisão do dono (01/12): a Netlify serve só o frontend. 2.1 implementada e provada no deploy preview do #134 com rewrite assinado no `netlify.toml`. O commit temporário foi revertido. 2.5 parcialmente executada no projeto de produção `ndbzhtraromokxjjmoav`. Nenhum caminho de produção encaminhado para Edge Function.

## Última tarefa concluída

- `tasks.md` 0.1 levantada por decisão do dono (01/12/2026).
- 2.1 — prova histórica em `tasks.md`: preview com rewrite em `sa-east-1`, paridade sem sessão e reversão por caminho. Ativação do #134 passa pelo selo do HEAD e pela CI do repositório; os checks do site ativo são de `ffcmapp`.
- 2.5 (parcial) — 34 `FFCM_*` copiadas da Netlify `production` para os segredos do Supabase; `FFCM_PROXY_ASSINATURA` criado nos dois lados e rotacionado após eco em log (valor vazado nunca publicado).
- Lote 1 republicado em `ndbzhtraromokxjjmoav` com `verify_jwt=false` + assinatura: chamada direta sem `x-nf-sign`, e com JWS `alg: none` forjado, responde `404 nao_encontrado`.

- S.2 — paridade local do #138, sob `ffcm-pilha` e guarda anti-produção, em Node 22 e Deno na porta 18538. Status, corpo e cabeçalhos coincidiram em 13 casos vigentes, dois após revogação no Auth e um com o interruptor desligado. A chamada direta sem assinatura devolveu 404.

## Próximo passo

- Conferir os gates de ativação e CI do #134 e do #138.
- A publicação de `auth` e o corte de `GET /api/sessao` exigem autorização explícita da coordenação. O commit de corte está guardado em uma branch local.

## Bloqueadores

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

## Lote 4 — paciente, vínculos e concessões (branch `claude/edge-lote4`, PR #139, sobre `claude/edge-sessao`)

- **Onde está:** 6.1–6.4 provados na pilha local, sem corte e sem publicação. Aguarda revisão independente e ok do dono para publicar/cortar.
- **Evidência:** `scripts/local/com-trava.sh pilha sh scripts/paridade-edge/lote4.sh` — 0 falhas (semente `756bc62b`): paridade nas 9 funções, idempotência cruzada Netlify→Edge sem duplicar (cadastro, contato, concessão, revogação), revogação com efeito na primeira leitura, acesso direto sem assinatura → 404. SQL direto: 15/15 suítes. Medição local fria/quente em tasks.md 6.4.
- **Depende de:** `scripts/paridade-edge/sessao-ficticia.ts` do PR do shift-left (N3; usa `jws`, `jwtDaPessoa`, `cookiesDaSessao`); até ele entrar, o roteiro do lote 4 não roda neste branch sozinho.
- **Bloqueadores:** `/api/familiar/pacientes/*` (infra, suporte a `*`); fixture comum `sessao.sql` intermitente (`sessao_encerrada_em_chk`, infra); publicar e cortar exigem ok do dono.
