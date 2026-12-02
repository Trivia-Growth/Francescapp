# Estado — migrar-rotas-para-edge-functions

**Atualizado em:** 02/12/2026 · **Branch:** `codex/edge-d8` · **Por:** Codex (worker da coordenação)

## Onde está

Execução retomada por decisão do dono (01/12): a Netlify serve só o frontend. O #134 entrou por squash em `904498b`. A leitura de sessão (#138) entrou por squash em `da73cbc2`. O harness local (#147) entrou em `3f3451c8`. A tarefa 2.5 segue parcial no projeto de produção `ndbzhtraromokxjjmoav`. Nenhum caminho de produção encaminhado para Edge Function.

## Última tarefa concluída

- `tasks.md` 0.1 levantada por decisão do dono (01/12/2026).
- 2.1 — prova histórica em `tasks.md`: preview com rewrite em `sa-east-1`, paridade sem sessão e reversão por caminho. O #134 passou pelo selo, pela CI e pelo preview ativo `ffcmapp` antes do squash na `main`.
- Revisão do #134 — Edge aceita só `production`, com chave por regra, `site_url` conferido, teto no `exp` e `x-nf-sign` removido antes da composição. Os dois drivers de TLS (Node/Deno) e persistência/revogação passaram com PostgreSQL 18.6 nativo sob `ffcm-banco`, em `TMPDIR` privado em disco. O selo coleta os drivers quando seu código ou suas fixtures mudam.
- 2.5 (parcial) — 34 `FFCM_*` copiadas da Netlify `production` para os segredos do Supabase; `FFCM_PROXY_ASSINATURA` criado nos dois lados e rotacionado após eco em log (valor vazado nunca publicado).
- Lote 1 republicado em `ndbzhtraromokxjjmoav` com `verify_jwt=false` + assinatura: chamada direta sem `x-nf-sign`, e com JWS `alg: none` forjado, responde `404 nao_encontrado`.

- S.2 — paridade local repetida com a base `904498b` e assinatura por regra, sob `ffcm-pilha` e guarda anti-produção, em Node 22 e Deno na porta 55428. API local na 55441 em projeto descartável e `TMPDIR` privado em disco. Status, corpo e cabeçalhos coincidiram em 13 casos vigentes, dois após revogação no Auth e um com o interruptor desligado. A chamada direta sem assinatura devolveu 404. A pilha exclusiva foi parada.

- 1.3 (D8) — `GET /api/regras-atendimento` passa em cinco casos de paridade HTTP pela pilha fictícia com Supavisor transaction `:55425` e em um caso adicional com papel Vault retirado (503). Chamada direta sem assinatura: 404. Prova SQL confirmou papel restrito, `SET LOCAL ROLE` e retorno ao login após o commit. Não restou conexão cliente Deno ociosa.
- A composição Edge seleciona uma conexão `pg.Client` por transação. A composição Netlify continua criando o seu `pg.Pool`. O cofre passou a verificar cancelamento diretamente antes de consultar para aceitar a conexão imutável do adaptador.

- Revisão do #142: o cliente Supavisor agora contém o evento de erro e fecha uma conexão quebrada sem enviar rollback. O teste com fechamento simulado do socket falhou antes da correção e passou depois dela. A suíte isolada de 23 testes passou e inclui as guardas da conexão Edge sem rede. `pnpm run verificar:rapido` também passou.
- O roteiro `scripts/paridade-edge/regras-atendimento-d8.sh` prepara a prova da borda e da revogação temporária do papel do cofre. A fixture estável da sessão veio do #147 e garante uma admissão anterior ao encerramento.

## Próximo passo

- Integrar o #142 à base principal após o novo selo e a confirmação da CI. A revisão independente da correção em `54ff179` deu PASS.
- Atualizar os lotes dependentes e repetir suas provas pela pilha local com Supavisor em modo transação.
- A publicação de `auth` e o corte de `GET /api/sessao` dependem de autorização, do login em preview (E9) e da prova de assinatura real.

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

## Lote 3 — plano e coordenação

- PR #140, branch `claude/edge-lote3`, base `main` com D8 em `b260d0a`. As nove Edge Functions migradas têm 20 caminhos na tabela, todos com destino `netlify`.
- 5.1 a 5.3 concluídas. As 11 suítes SQL afetadas passaram. Na pilha descartável com assinatura por regra, `scripts/paridade-edge/plano-rodar.sh` saiu com 0 sob `ffcm-pilha`. Foram 220 comparações HTTP, nove recusas sem assinatura, 20 reversões do gerador e a prova SQL de sessão familiar e grants.
- As oito sequências gravaram primeiro no Edge. Seis rotas passaram na repetição idempotente e no conflito de chave. Orientação e encaminhamento passaram na criação, na revisão e no conflito de versão. A falta de idempotência na criação dessas duas entidades está registrada no [roteiro de especificações](../../../docs/projeto/roteiro-especificacoes.md#idempotência-ao-criar-orientações-e-encaminhamentos).
- A revisão independente de `86a9c5a` deu PASS e a prova acima cobre o achado de escrita. 5.4 segue aberta para publicação e corte com autorização explícita, após os gates do PR.

## Lote 5 — conteúdo clínico

- Draft #141 sobre `claude/edge-sessao`. Oito funções e 17 caminhos em Netlify. Código e provas revisáveis em `git diff 87ccded...b736ddc`. A base `17db0935` incorpora a correção de coleta do selo vinda do #134.
- Deno CLI e PostgreSQL direto por TLS com dados fictícios: 180 de 186 casos de paridade passaram. Cifra/AAD em saúde e contexto, audiência com conteúdo em diário e linha do tempo e oito negativas de acesso direto sem assinatura passaram. O Vitest focado passou 78 testes em 14 arquivos, incluindo a reversão de configuração das 17 linhas. Deno com lock congelado passou nas oito funções.
- `scripts/local/verificar-banco.sh` passou 8/8 suítes SQL clínicas em 37 s na repetição sequencial sob a trava, com contêiner descartável sem rede e `TMPDIR` privado em `/var/tmp`. O primeiro ensaio encontrou falta de memória em `ffcm-pg`, e outro ensaio confirmou falta de espaço em `/tmp`. O catálogo da pilha de paridade confirmou que U2 tem um perfil de profissional, um vínculo em P1, nenhum em P2, e que a RPC de histórico exclui execução por `authenticated`, `anon` e `service_role`.
- Bloqueios para corte: D8, autorização do profissional sem vínculo em quatro rotas e histórico de anamnese sem EXECUTE para `authenticated`, conforme seção 7 de `tasks.md`. Também faltam revisão independente, prova publicada de paridade e reversão pela CDN e medição do isolate. Publicação e troca de destino continuam pendentes de autorização.
