# Estado — círculo familiar

23/12/2026 · `codex/119-circulo-familiar` · base e origin/main `cfd924820d90fac73c43ded538128f77507c7b38` · host `lucas-trivia-dev`. Item 59, recibo de leitura `ctx_470fcf038595`. Worktree exclusivo em `~/worktrees/119-circulo-familiar`.

## Onde está

Tarefa 1.1a corrigida sobre `9ed24092` para nova revisão de `ctx_af5dea76a5e6`. O Portal registra apenas nome e tipo e mostra a contribuição da própria conta. Na Rede, a equipe consulta com autoria pelo identificador da conta, sem resolver nome ou contato da autora. Não altera documento publicado, ecomapa, contatos, convites, concessões ou avisos. O papel novo é técnico, sem login, restrito à RPC e sem ACL sobre o documento da Rede. A sessão da equipe exige o contexto de acesso vigente e o profissional precisa do vínculo. A conta familiar precisa do próprio vínculo ativo.

A versão local aditiva `20261223111900` estava livre no histórico e nos worktrees consultados antes da escrita, acima de `20261222100000`. Conferir de novo na composição. Nenhuma migration aplicada. A entrada depende de `FFCM_CIRCULO_FAMILIAR_ATIVADO=true` na Edge e dos interruptores existentes de Rede e, para família, Portal.

## Correção local após a revisão

A inclusão antecipa a trava da FK do paciente antes da sessão que pode travar outro vínculo. O auxiliar privado requer a migration de cadastro da família, sem novos grants de tabela nem mudança de RLS. Conferir na prova a filiação temporária, restauração de CREATE e EXECUTE negado a clientes. A listagem das duas audiências usa cursor por UUID e limite de 25, com ordenação por instante e UUID decrescentes.

Com Node 22.23.5, Deno 2.9.8, guarda local e semáforo JS, os dois novos cenários de paginação da Edge falharam sobre a implementação anterior e passaram após a correção. Vitest focal em `supabase/functions/api/circulo-familiar.test.ts` passou 12/12 e em `web/circulo-familiar.test.tsx` passou 5/5. As provas exercitam a Edge com retorno simulado, incluindo a recusa de 26 itens antes da decifragem, e a interface em jsdom, inclusive recuperação por GET sem novo POST. A ordem das travas foi verificada por leitura do SQL, sem execução de PostgreSQL.

Passaram também `pnpm run verificar:rapido` (355 migrations, ambiente, lint e typecheck), `deno check --config supabase/functions/deno.json --cached-only --frozen supabase/functions/api/circulo-familiar.ts`, `pnpm exec openspec validate circulo-familiar --strict` e `git diff --check`.

## Evidências locais da primeira versão (9ed24092)

Node 22.23.5, pnpm 9.15.9 e Deno 2.9.8. Dependências offline com lock congelado. Com guarda local e semáforo JS para Vitest e Deno:

- `pnpm exec openspec validate circulo-familiar --strict`, `git diff --cached --check` e `pnpm run verificar:rapido` passaram. O verificador encontrou 355 migrations com versões únicas e ordenadas.
- `deno check --cached-only --config supabase/functions/deno.json --frozen supabase/functions/api/dominios.ts` passou.
- Vitest em `supabase/functions/api/circulo-familiar.test.ts`, `web/circulo-familiar.test.tsx`, `web/abertura-antecipada-familia.test.ts`, `web/contexto-rede-cuidado.test.ts` e `netlify/functions/_shared/rota-rede-familia.test.ts` passou em 33 testes. Cifra local efêmera real e respostas de persistência simuladas. Inclui três tipos, autoria, troca de conta no caso, caso alheio, vínculo ausente, recusa na escrita e consulta, perfil e corpo inválidos.
- Depois de incluir os arquivos novos no índice, `verificar:ambiente` apontou a ausência da variável da Edge no inventário e no exemplo. As duas declarações foram adicionadas sem valor e a verificação passou. Biome conferiu os 15 arquivos TS e TSX alterados.
- Encaminhamento e paridade de autenticação em `netlify/functions/_shared` passaram em 25 testes com atualização do retrato. O diff do retrato acrescenta apenas os três métodos/caminhos e o contador. TOML gerado com dois caminhos sob assinaturas existentes.

## Próximo passo e limitações

Tarefa 1.2 após repasse. Revisão independente de padrões e especificação sobre o diff completo desde a base acima. Banco integrado, prova SQL direta de privilégios e RLS, build, Chromium e selo não executados nesta rodada. Sem push, PR, merge ou deploy. O ensaio local não confirma sessão conectada, grants, aplicação da migration nem revogação no PostgreSQL. A lista usa páginas de 25 e o Portal orienta a conferir a lista após resposta incerta, sem reenvio automático.

## Como testar após autorização da etapa conectada

1. Em pilha local descartável com migration e interruptores acima, vincular contas fictícias Ana e Bia ao caso Ipê, Caio ao caso Sol e profissional Davi ao Ipê. Manter outro profissional sem vínculo.
2. Como Ana, registrar Escola Ipê (escola), Lia (familiar) e Rui (amigo). Reabrir o Portal e conferir os três. Nome vazio, tipo fora da lista ou corpo com autor ou contato devem ser recusados.
3. Como Bia, conferir lista vazia e incluir uma relação própria. Ana continua vendo apenas as três dela. Caio não lê nem escreve no Ipê, inclusive pela URL direta.
4. Como Davi e depois como administradora, conferir os quatro registros e as duas autorias na Rede. O profissional sem vínculo não consulta. A publicação e o ecomapa permanecem iguais.
5. Revogar o vínculo de Ana mantendo a sessão aberta. Repetir GET e POST e verificar recusa sem dados e sem nova linha. Repetir a consulta após revogar Davi. Provar também acesso direto à tabela e RPC sem atestado negados e conferir auditoria sem conteúdo.

## Roteiro defensivo de concorrência e paginação (pendente)

1. Em banco descartável sob as guardas do projeto, usar transações independentes em READ COMMITTED, contas fictícias, pedidos atestados novos e relógio válido. A é a família e B é a administradora ou CM autorizado a revogar. Usar o caso Ipê como primeiro vínculo da sessão dedicada e repetir com conta gerenciada e com um segundo vínculo vigente. Registrar apenas IDs fictícios, contagens e resultados. Preparar uma conexão observadora para confirmar esperas com `pg_blocking_pids` e liberar as barreiras antes de 5 s. Não confundir timeout ou deadlock com recusa autorizativa.
2. **Revogação primeiro.** Na transação B, reproduzir a barreira do caminho normal segurando a linha de Ipê em `FOR UPDATE` antes da etapa do vínculo. Iniciar em A a RPC atestada de inclusão. Confirmar que A espera B no paciente. Ainda em B, executar a revogação normal via `api.vinculo_familia` com o ator autorizado e confirmar a transação. A deve terminar sem inclusão, por perda de vínculo ou sessão. Repetir com a revogação normal inteira já executada em B antes de iniciar A, mantendo o commit pendente.
3. **Inclusão primeiro.** Em fixture limpa, executar a inclusão na transação A sem commit. B inicia a revogação normal e aguarda A. Confirmar A, depois B. Só o registro anterior à revogação pode estar presente. Repetir as duas ordens com a revogação legada aplicável e suas credenciais autorizadas, sem alterar permissões.
4. **Dupla conferência após cada commit de revogação.** Em transação nova confirmar vínculo revogado, conjunto exato de IDs do círculo e ausência de novo evento permitido para a tentativa recusada. Depois tentar GET, continuação e novo POST com atestado fresco da família. Confirmar recusa e, em outra conexão, comparar novamente IDs e contagem com o conjunto esperado, verificar ausência dos IDs recusados e conferir pela Rede autorizada. Recusar também chamada direta ao auxiliar pelo cliente. Qualquer gravação tardia, espera circular ou erro de trava bloqueia a etapa.
5. **Páginas.** Conferir 25 e 26 registros da mesma autora, outros de Bia no mesmo caso e um caso alheio. Incluir empates de instante na fixture. Percorrer todas as páginas das duas audiências e comparar a sequência de IDs à ordenação esperada, sem perda nem repetição. Inserir uma relação mais nova entre consultas e confirmar que as anteriores continuam alcançáveis. Cursor de outra conta no Portal ou de outro caso deve ser recusado. Repetir depois de revogar o vínculo entre páginas.

## 29/12 · Publicação autorizada

Na composição para apresentação, autorização explícita do solicitante para migração aditiva, publicação da API e chave exclusiva do Círculo. Provas locais de RLS e audiência, paginação, revogação e 18 combinações de concorrência, incluindo o caminho legado. O ensaio remoto em transação revertida passou e a aplicação de 20261223111900 registrou o histórico preservando os demais serviços. Verificados RLS forçado, proprietário sem login, sem SET residual, clientes sem leitura direta e função privada restrita. A primeira publicação ainda retornava 404 por ausência das duas entradas na tabela da agregadora. Corrigidas as entradas na API v70, 509 módulos conferidos sem divergência. O Portal gravou uma relação fictícia, releu em nova sessão e recebeu 401 na rota da equipe. Administradora, CM e profissional vinculado consultaram o item. Familiar e profissional sem vínculo no outro caso receberam 403 sem registros. Nenhum convite ou publicação de mapa automático. Verificar novamente na entrega do site. PR permanece em rascunho.
