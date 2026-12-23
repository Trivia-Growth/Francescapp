# Estado — círculo familiar

23/12/2026 · `codex/119-circulo-familiar` · base e origin/main `cfd924820d90fac73c43ded538128f77507c7b38` · host `lucas-trivia-dev`. Item 59, recibo de leitura `ctx_470fcf038595`. Worktree exclusivo em `~/worktrees/119-circulo-familiar`.

## Onde está

Tarefa 1.1 local pronta para revisão. O Portal registra apenas nome e tipo e mostra a contribuição da própria conta. Na Rede, a equipe consulta com autoria pelo identificador da conta, sem resolver nome ou contato da autora. Não altera documento publicado, ecomapa, contatos, convites, concessões ou avisos. O papel novo é técnico, sem login, restrito à RPC e sem ACL sobre o documento da Rede. A sessão da equipe exige o contexto de acesso vigente e o profissional precisa do vínculo. A conta familiar precisa do próprio vínculo ativo.

A versão local aditiva `20261223111900` estava livre no histórico e nos worktrees consultados antes da escrita, acima de `20261222100000`. Conferir de novo na composição. Nenhuma migration aplicada. A entrada depende de `FFCM_CIRCULO_FAMILIAR_ATIVADO=true` na Edge e dos interruptores existentes de Rede e, para família, Portal.

## Evidências locais

Node 22.23.5, pnpm 9.15.9 e Deno 2.9.8. Dependências offline com lock congelado. Com guarda local e semáforo JS para Vitest e Deno:

- `pnpm exec openspec validate circulo-familiar --strict`, `git diff --cached --check` e `pnpm run verificar:rapido` passaram. O verificador encontrou 355 migrations com versões únicas e ordenadas.
- `deno check --cached-only --config supabase/functions/deno.json --frozen supabase/functions/api/dominios.ts` passou.
- Vitest em `supabase/functions/api/circulo-familiar.test.ts`, `web/circulo-familiar.test.tsx`, `web/abertura-antecipada-familia.test.ts`, `web/contexto-rede-cuidado.test.ts` e `netlify/functions/_shared/rota-rede-familia.test.ts` passou em 33 testes. Cifra local efêmera real e respostas de persistência simuladas. Inclui três tipos, autoria, troca de conta no caso, caso alheio, vínculo ausente, recusa na escrita e consulta, perfil e corpo inválidos.
- Depois de incluir os arquivos novos no índice, `verificar:ambiente` apontou a ausência da variável da Edge no inventário e no exemplo. As duas declarações foram adicionadas sem valor e a verificação passou. Biome conferiu os 15 arquivos TS e TSX alterados.
- Encaminhamento e paridade de autenticação em `netlify/functions/_shared` passaram em 25 testes com atualização do retrato. O diff do retrato acrescenta apenas os três métodos/caminhos e o contador. TOML gerado com dois caminhos sob assinaturas existentes.

## Próximo passo e limitações

Tarefa 1.2 após repasse. Revisão independente de padrões e especificação sobre o diff completo desde a base acima. Banco integrado, prova SQL direta de privilégios e RLS, build, Chromium e selo não executados nesta rodada. Sem push, PR, merge ou deploy. O ensaio local não confirma sessão conectada, grants, aplicação da migration nem revogação no PostgreSQL. A lista não tem paginação e o Portal orienta a conferir a lista após resposta incerta, sem reenvio automático.

## Como testar após autorização da etapa conectada

1. Em pilha local descartável com migration e interruptores acima, vincular contas fictícias Ana e Bia ao caso Ipê, Caio ao caso Sol e profissional Davi ao Ipê. Manter outro profissional sem vínculo.
2. Como Ana, registrar Escola Ipê (escola), Lia (familiar) e Rui (amigo). Reabrir o Portal e conferir os três. Nome vazio, tipo fora da lista ou corpo com autor ou contato devem ser recusados.
3. Como Bia, conferir lista vazia e incluir uma relação própria. Ana continua vendo apenas as três dela. Caio não lê nem escreve no Ipê, inclusive pela URL direta.
4. Como Davi e depois como administradora, conferir os quatro registros e as duas autorias na Rede. O profissional sem vínculo não consulta. A publicação e o ecomapa permanecem iguais.
5. Revogar o vínculo de Ana mantendo a sessão aberta. Repetir GET e POST e verificar recusa sem dados e sem nova linha. Repetir a consulta após revogar Davi. Provar também acesso direto à tabela e RPC sem atestado negados e conferir auditoria sem conteúdo.
