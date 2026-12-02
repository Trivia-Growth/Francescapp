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

## Lote 5 · 01/12/2026

- Draft #141 sobre `claude/edge-sessao`. Oito funções e 17 caminhos em Netlify. Código e provas revisáveis em `git diff 87ccded...b736ddc`. A base `17db0935` incorpora a correção de coleta do selo vinda do #134.
- Deno CLI e PostgreSQL direto por TLS com dados fictícios: 180 de 186 casos de paridade passaram. Cifra/AAD em saúde e contexto, audiência com conteúdo em diário e linha do tempo e oito negativas de acesso direto sem assinatura passaram. O Vitest focado passou 78 testes em 14 arquivos, incluindo a reversão de configuração das 17 linhas. Deno com lock congelado passou nas oito funções.
- `scripts/local/verificar-banco.sh` passou 8/8 suítes SQL clínicas em 37 s na repetição sequencial sob a trava, com contêiner descartável sem rede e `TMPDIR` privado em `/var/tmp`. O primeiro ensaio encontrou falta de memória em `ffcm-pg`, e outro ensaio confirmou falta de espaço em `/tmp`. O catálogo da pilha de paridade confirmou que U2 tem um perfil de profissional, um vínculo em P1, nenhum em P2, e que a RPC de histórico exclui execução por `authenticated`, `anon` e `service_role`.
- Bloqueios para corte: D8, autorização do profissional sem vínculo em quatro rotas e histórico de anamnese sem EXECUTE para `authenticated`, conforme seção 7 de `tasks.md`. Também faltam revisão independente, prova publicada de paridade e reversão pela CDN e medição do isolate. Publicação e troca de destino continuam pendentes de autorização.
