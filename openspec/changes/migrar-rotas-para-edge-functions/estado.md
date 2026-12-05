# Estado — migrar-rotas-para-edge-functions

**Atualizado em:** 02/12/2026 · **Branch:** `codex/estado-corte-sessao` · **Por:** Codex (worker da coordenação)

## Onde está

Execução retomada por decisão do dono (01/12): a Netlify serve só o frontend. O #134 entrou por squash em `904498b`. A leitura de sessão (#138) entrou por squash em `da73cbc2`. O harness local (#147) entrou em `3f3451c8`. O #166 encaminhou `GET /api/sessao` e, desde então, entraram na Edge os lotes 2, 3, 4, 5, 7 (#195, 04/12/2026) e 8, além dos passos 1 (19 padrões, #204) e 2 (129 caminhos, #211) da `api`. Só o lote 6 (8.4: `agenda-google`, `transcricao`, `exportacoes`) segue na Netlify, à espera da decisão do dono (E2).

## Última tarefa concluída

- S.5 — #166 em `f62fd71e`. A primeira publicação confirmou que a CDN assinava o pedido e foi revertida para `6b0ff30365af3345383730a0` pelo gate inicial de cookies. Com a exceção aprovada abaixo, o deploy `6b0ff780d54e9466eb7b6787` foi republicado em `production` e permaneceu desbloqueado. A rota devolveu `401` anônimo em `sa-east-1` com os mesmos cabeçalhos e `404` no acesso direto sem assinatura. O Chrome :10 mostrou ausência de `__cf_bm` no armazenamento do app e confirmou login Google de Administrador (`200`) e saída (`401`). A primeira sonda anônima após cerca de 20 min sem sondas passou de 2.064 ms para 1.263 ms. A mediana de cinco repetições passou de 319 ms para 61 ms.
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
- 4.1–4.3 — quatro entrypoints Edge e 16 destinos Netlify preparados no #144. A prova original em pilha fictícia via Supavisor registrou 51 comparações sem divergência, quatro 404 sem assinatura, negativa indistinguível para paciente alheio ou inexistente e sete provas SQL de domínio. A atualização sobre `b260d0a` incorpora o harness e a assinatura por regra da `main`.
- A repetição no harness de `main` (`:55425` / `:55426` / `:55427`) confirmou 51 comparações sem divergência, incluindo as quatro negativas depois de revogar a sessão no Auth. As quatro sequências de escrita rodaram primeiro no Edge com chaves distintas das da Netlify. SQL direto confirmou as reservas e recibos das duas épocas, 24 eventos permitidos e as barreiras liberadas. A pilha descartável foi parada e devolvida à coordenação.
- `verificar:ativacao` terminou com 162 cenários Playwright. `verificar:banco --todos` terminou com 146/147 suítes e a falha esperada da cadeia, mais a restauração do esquema. O #144 integra `66ccda1` e reaproveita a assinatura local do #140 no runner.
- O #144 entrou por squash em `17db4291`, após revisão independente. O #155 registra os achados pré-corte. O roteiro versionado executou 75 comparações via Supavisor, incluindo 36 de escrita com Edge primeiro, repetição com resposta idêntica sem `request_id` e recusa quando o corpo muda. O SQL confirmou 48 eventos permitidos sem duplicar reservas ou recibos. A pilha foi devolvida livre.

## Próximo passo

- Lote 6 (8.4) no #186, após a decisão do dono sobre conferir o frontend com o #157. Os demais lotes já estão em produção; esta seção histórica de 02/12 foi atualizada em 04/12/2026.

## Bloqueadores

- Os cortes dos lotes 1–5 exigem paridade HTTP usando o Supavisor em transaction mode sem pool no isolate (D8). A leitura de sessão usa Auth/PostgREST e não passa pelo pool do cofre.
- Publicação de Edge Function pela CLI exige `--import-map supabase/functions/deno.json` com `--use-api`; sem isso o bundle falha em `pg`.
- Corte de cada lote em produção depende de aviso prévio à coordenação.
- O lote 2 depende das provas abertas de 3.2 e dos gates de 3.3–3.4, do corte da sessão e da revisão independente. O gate funcional de pré-autorização familiar segue fechado.
- O segredo antigo do piloto ainda consta no ambiente remoto. Provisionar as novas chaves restritas a `production`, retirar a chave compartilhada e publicar os verificadores novos exigem autorização explícita. As provas históricas do piloto não demonstram o isolamento das chaves novas nem o teto de `exp`.

## Decisões vigentes nesta mudança

- Netlify só frontend; funções no Supabase (dono, 01/12/2026; design E9).
- Encaminhamento por `[[redirects]]` gerado da tabela, `signed` + `x-region: sa-east-1`; corte = linha da tabela + retirada do `config.path` (design E9).
- `/api/sessao` (GET) antes; `/api/auth/*` e saídas no fim (coordenação, 01/12/2026; design E9).
- **Gate de cookies da sessão (dono, 02/12/2026):** a resposta do rewrite pode incluir `__cf_bm` com `Domain=supabase.co`. É um cookie da infraestrutura Cloudflare. O Chrome deve confirmar que o cookie não foi armazenado em `ffcmapp.netlify.app`. Qualquer outro `Set-Cookie` novo, inclusive `__cf_bm` com domínio do app ou sem atributo `Domain`, exige reversão imediata.
- D1, D3–D8 de 17/11 valem; D2 superada pela decisão do dono.

## Pendente de confirmação do solicitante

- As janelas de corte dos próximos lotes seguem pendentes de autorização.

## Lote 7 — identidade

- PR #187, branch `codex/edge-lote7`, base `5c13ec41`. 9.1 concluída em `45d8ed8f` com cookie, CSRF e atestado verificados. Os 11 caminhos novos no inventário continuam na Netlify. Nenhuma migration.
- 9.2 concluída. `sh scripts/paridade-edge/identidade-rodar.sh` saiu 0 com 132 casos e pilha parada. GoTrue confirmou renovação, recusa de refresh ativo após saída e admissão técnica, familiar e OAuth. A autorização Google foi simulada em fixture local.
- 9.3 concluída. Entrada, consumo e saída cruzaram Netlify e Edge nos fluxos técnico e familiar. No OAuth os dois destinos iniciaram o fluxo, trocaram o código e consumiram a sessão da outra plataforma. A revisão independente foi feita e os achados tratados na prova que saiu 0.
- Validação inicial: 8/8 suítes SQL existentes e restauração do esquema passaram. `pnpm run verificar:ativacao` saiu 0, incluindo o Deno check e 191 cenários Playwright. Quatro provas visuais opcionais foram puladas. O selo e a CI são registrados no PR #187.
- **Corte 9.4 ativo:** #195 na `main` em `ea2fa244`, deploy Netlify `6b12cf0696c063afb66627b7`. A revisão independente de `66109f0d...658055ff` aprovou a preparação. O Google real no Chrome, a leitura na `api` v4, as duas saídas em `auth` v8 e as negativas da sessão revogada passaram, com retorno ao app. A CDN confirmou 303 em entrada e callback, 200 na saída e 401 na sessão revogada. A reversão é `6b12c86a700873aadaab6f5f`.
- **Repetição local:** no código de `658055ff`, o simulador aprovou os dois testes. O roteiro `identidade-rodar.sh` saiu com 0 em 132 casos após aplicar a migration `20261203100000` na pilha descartável com Supavisor. Incluiu renovação observada no GoTrue, encerramento, revogação, recusa sem assinatura e transição Netlify ↔ Edge nos dois sentidos. O Google foi simulado e a pilha foi parada.
- **Próximo passo:** 8.4 permanece no #186, à espera da decisão do dono sobre conferir o frontend com o #157. A exceção de ordem está em E2 e 9.4.

## Lote 8 — rotas fora do inventário inicial

- **Onde está:** branch `codex/edge-lote8` sobre `5c13ec41`. L8.1 concluída. A comparação de `git ls-tree` e E3 encontrou 12 nomes exclusivos da Netlify entre 51 funções Netlify, 39 nomes planejados e 28 entradas Edge.
- **Compatibilidade:** o #183 em `96279bb1` preserva os endpoints atuais de `turnos` e `turno-execucao` e acrescenta dois caminhos à Edge `pacientes`. A simulação de integração com esse SHA, sem mudar branches, passou sem conflito.
- **Última tarefa:** L8.2 prepara 12 funções e 59 padrões no #185. A Edge reutiliza a composição da Netlify sobre o Supavisor transacional. O `deno check` inicial detectou a ausência de `pdf-lib` no mapa. O check da entrada de execução passou após registrar a mesma versão já usada pela Netlify.
- **Última revisão:** Sol deu Padrões PASS e OpenSpec PASS para a preparação no diff corretivo `2e63d2d1..baa4c0ef`. Foram corrigidos precedência de escala, guardas do wildcard, inventário final e posse/parada do processo local.
- **Paridade:** o roteiro corrigido saiu com 0 em `c7977c1f`, com 157 verificações em 27 fases. A matriz incluiu 59 padrões com interruptor desligado, 12 recusas sem assinatura, outro caso/perfil e revogação. Os replays de criação de acesso Workspace e realização de compromisso mantiveram um efeito cada. A checagem de RLS/grants das cinco tabelas passou. A pilha foi parada e o temporário próprio foi removido.
- **Verificações:** `pnpm run typecheck:deno`, `openspec validate migrar-rotas-para-edge-functions --strict`, os 11 testes de encaminhamento e a prova SQL existente de vínculo financeiro e aprovador passaram.
- **Ativação local:** `pnpm run verificar:ativacao` saiu com 0 no Node 22, com 2.675 testes Vitest e 191 cenários Playwright aprovados. As provas de autorização do lote executaram separadamente na pilha e no banco restaurado.
- **Próximo passo:** emitir o selo no HEAD do PR e conferir a CI. Para o corte, publicar com autorização, retirar o wildcard legado de `config.path` e confirmar precedência, recusa de caminho desconhecido e reversão na CDN.


## Lote 3 — plano e coordenação

- PR #140, branch `claude/edge-lote3`, base `main` com D8 em `b260d0a`. As nove Edge Functions migradas têm 20 caminhos na tabela, todos com destino `netlify`.
- 5.1 a 5.3 concluídas. As 11 suítes SQL afetadas passaram. Na pilha descartável com assinatura por regra, `scripts/paridade-edge/plano-rodar.sh` saiu com 0 sob `ffcm-pilha`. Foram 220 comparações HTTP, nove recusas sem assinatura, 20 reversões do gerador e a prova SQL de sessão familiar e grants.
- As oito sequências gravaram primeiro no Edge. Seis rotas passaram na repetição idempotente e no conflito de chave. Orientação e encaminhamento passaram na criação, na revisão e no conflito de versão. A falta de idempotência na criação dessas duas entidades está registrada no [roteiro de especificações](../../../docs/projeto/roteiro-especificacoes.md#idempotência-ao-criar-orientações-e-encaminhamentos).
- A revisão independente de `86a9c5a` deu PASS e a prova acima cobre o achado de escrita. 5.4 segue aberta para publicação e corte com autorização explícita, após os gates do PR.

## Lote 5 — conteúdo clínico

- PR #141, branch `claude/edge-lote5`. `origin/main` `4f083862` foi integrada por merge (`76375ad8`), com as regras de vínculo #154/#160/#165 na base. O lote acrescenta oito Edge Functions com D8 e nenhuma migration. Os 17 caminhos continuam com destino `netlify`.
- Em 03/12, `clinico.sh` saiu com 0 em `76375ad8`: 35 etapas e 267 casos, com oito 404 sem assinatura. P2 sem vínculo recebeu 403 nas oito funções e nas escritas. Passaram a matriz de audiência e a cifra/AAD no isolate.
- Também passaram 19/19 suítes SQL de autorização existentes, `verificar:rapido` e `verificar:ativacao` (Deno check e 191 cenários Playwright).
- A revisão independente de `76375ad8` deu PASS nos dois eixos. Os achados médios foram tratados em `262ddb54` ou registrados como limitação em `tasks.md` §7. A reexecução das funções afetadas está em `tasks.md`.
- Próximo passo: CI verde pelo selo e merge com autorização do dono. O corte (7.4) é de outro worker, após a rotação de chaves. Ele inclui publicar as oito funções, trocar os 17 destinos, fazer paridade e reversão pela CDN, medir o isolate e entregar os bytes do Drive.
- O histórico de anamnese segue desativado, com entrega própria.

## Lote 4 — paciente, vínculos e concessões (#139 mergeado em `206dce8`)

- **Onde está:** 6.1–6.3 concluídas; revisão independente com PASS; nada publicado e nenhum caminho cortado.
- **Próximo passo (só com autorização do dono):** repetir `lote4.sh` no SHA do corte, publicar as nove funções e trocar os 20 caminhos da tabela; `/api/familiar/pacientes/*` fica no `config.path` da Netlify.
- **Bloqueadores:** autorização do dono; suporte a `*` na infra para o 21º caminho.

## Lote 6 — integrações externas

- **Onde está:** PR #186, `codex/edge-lote6`, sobre `5c13ec41`. Tarefas 8.1 e 8.3 concluídas. São três entradas Deno e 18 caminhos sem troca de destino. O Deno check passou e o Vitest focado passou em 12 arquivos com 58 testes. A revisão independente de `cfbab9db` deu PASS para o código de migração. Os ajustes pedidos foram incorporados ao roteiro e ao registro do PR.
- **Última prova:** `scripts/paridade-edge/lote6.sh` passou com 67 casos no Supavisor em transação. A Agenda confirmou dois eventos por reconsulta após timeout, nenhum segredo órfão e revogação de vínculo. A transcrição confirmou um POST por pedido com a resposta perdida e nenhum áudio adicional. A exportação confirmou uma criação e uma entrega após replay entre runtimes. Nenhuma migration nova.
- **Sincronização (03/12):** merge normal da `main` (`4f083862`, lote 8) em `6072864d`, sem conflito. A paridade do lote 6 repetiu 67 casos sem divergência; `verificar:rapido` e Deno check passaram.
- **Sincronização (05/12):** `lote6.sh` saiu com 0 em 67 casos e sete fases no merge `63636e48`, com a RPC de sessão `20261203100000` aplicada só à pilha descartável. Confirmou 2 eventos por reconsulta, 0 segredos órfãos, 2 áudios autorizados e 1 exportação com 1 entrega. As três funções recusaram chamada direta sem assinatura e a pilha foi parada. O catálogo E11 passou a carregar as três composições do lote, com `deno check` da `api` aprovado e os 18 destinos ainda na Netlify.
- **Preparação do corte (05/12):** #186 integrado em `277913dd`. O #225 prepara 13 rewrites para `agenda-google` (9), `transcricao` (2) e `exportacoes` (2). A linha de base via CDN fez 54 requisições sem sessão, com 3 respostas 200, 30 respostas 401, 18 respostas 422 e 3 respostas 503 esperadas no callback sem estado OAuth. Mediana de 177,5 ms e p95 de 1.021 ms. O deploy de reversão é `6b137ec4fc04893c2b1f4188`. A consulta de produção confirmou que o login D8 pode assumir `ffcmapp_agenda_google_executor` e que o cofre lê `id` sem acesso à coluna `secret`.
- **Recorte autorizado:** manter na Netlify caminhos síncronos que podem exceder os 26 s do rewrite. O POST de transcrição e as quatro rotas da Agenda que encadeiam renovação e operação no Google mantêm seus `config.path`. A Netlify documenta 60 s para a função síncrona atual, sem configuração de timeout no projeto. A aplicação admite até 75 s na composição da transcrição; a diferença é anterior ao corte e a linha de base sem sessão não mede execução do provedor. As chaves novas usam somente Runtime em `production`.
- **Decisões vigentes:** o #157 foi integrado em `2dd3d8ad`, seguido de #158 (`cf54550c`) e #161 (`4a271a1f`). As cópias do #157 no histórico do #186 foram conciliadas com esse código. As correções do Vault já estão na base pelo #164 e #168. A transcrição preserva o fluxo vigente. A deduplicação do reenvio explícito fica para uma change futura.
- **Pendente (8.2):** a prova OAuth real aguarda uma conta Google de teste autorizada e o Chrome do servidor, que está indisponível. O roteiro local usa Vault e Supavisor reais da pilha e simula o provedor. A publicação e o encaminhamento ficam em 8.4.

## Agregadora `api` (E11) — adotada pelo dono em 03/12/2026; medir em produção antes do corte

- **Onde está:** PR #190 (`claude/edge-api-agregadora`) sobre `4f083862`. A.1–A.5 concluídas. Nada publicado, e a tabela não aponta para `api`.
- **Última tarefa:** A.5. A revisão independente (Opus, troca aprovada pela coordenação com o Sol sem limite) deu PASS/PASS, e os menores foram corrigidos.
- **A.4, paridade contra a `api`:** depois do merge da `main` (lote 3 pelo #198), em `49866cd3`, todos os lotes da `main` passaram: 4 (64), 3 (40), 5 (48 etapas), 2, 8 e lote 7 + sessão + lote 1.
- **Medições (A.3, E11):**
  - Visão a frio: 2.683 → 1.297 ms.
  - Só a sessão a frio: 620 → 1.086 ms.
  - Quente: sem mudança.
  - Concorrência: um worker vivo atende pedidos paralelos. Sem worker vivo, pedidos simultâneos sobem um worker cada.
- **Corte preparado:** branch `claude/edge-api-corte`, fora do PR. O gerador aceita `destino: 'api'`, e o servidor local respeita a precedência da Netlify. Nenhuma linha da tabela foi trocada.
- **Decisão do dono (03/12/2026):** E11 adotada, com medição em produção antes de trocar o tráfego.
- **Bloqueadores do corte (A.6):** decisão do dono; segredos `api` + padrão na Netlify `production` (valor `derivarSegredoDaRegra(mestra, 'api', padrão)`); publicação da `api`; medida na plataforma (3.4). Todos exigem autorização.
- **Catálogo após o merge da `main`:** 48 domínios. O lote 5 entrou com 6 `rota.ts` e 2 `criarRotaX`, e a `auth` passou a `criarRotaAuth`, que inclui as rotas de identidade do lote 7. A `api` só atende o que a tabela encaminhar a ela.

### Passo 1 do corte (A.6)

- **Onde está:** [PR #204](https://github.com/Trivia-Growth/Francescapp/pull/204), com a base `1993e018` integrada por merge, incluindo #199 e #201. O bloco gerado encaminha 19 padrões a `api`. `resumo` e `casos` vêm antes de `/api/pacientes/:paciente_id`. A função de domínio e a agregadora compartilham a composição de pacientes, incluindo as rotas de #183 e #182.
- **Evidência:** o simulador passou os dois testes. Na pilha descartável com Supavisor, `FFCM_PROVA_EDGE_FUNCAO=api` e `clinico.sh` compararam 251 casos no código de `82f0ce0d`, com zero falhas. A situação das demais provas e da ativação local fica registrada no PR.
- **Próximo passo:** após a prova do release do #201 em produção, o responsável pelo corte usa a lista de 19 variáveis no PR para preparar `production`, publica após autorização e confirma paridade, precedência e reversão pela CDN. A.6 continua aberta até a execução do corte.

### Passo 2 do corte (A.6), preparação

- Base `c90a3448`. Mudam 129 padrões dos lotes 2, 3, 4, 5 e 8. O passo 1 e os 11 rewrites de identidade preservam as regras existentes. Agenda Google do lote 6 e a consulta individual familiar, fora do inventário Edge, continuam na Netlify.
- PR #211 aberto em draft. A revisão independente Codex Sol em `c90a3448...ceeceadc` confirmou escopo, precedência e nomes das variáveis. Os dois achados são tratados pela guarda compatível com reversão pontual e pela matriz positiva e negativa dos cinco padrões que saem da Netlify pela primeira vez.
- Os ensaios de barreiras, lote 8 e identidade aplicam o delta da referência local antes das requisições. Isso inclui a RPC de sessão do #201 e usa a mesma pilha descartável protegida pela trava.
- Simulador com zero falhas. Contra `api`, os roteiros dos lotes 2, 3, 4, 5 e 8 saíram com 0 em 75, 224, 117, 251 e 157 casos, respectivamente. Os cinco caminhos que saem da Netlify pela primeira vez tiveram casos autorizados e negativos. A regressão de identidade, sessão e D8 saiu com 0 em 132 casos no roteiro com `auth`; o Google foi simulado. Nenhuma pilha do ensaio ficou ativa.
- O PR #211 contém o inventário das 129 variáveis Runtime de `production`, os resultados locais e o acompanhamento do selo e da CI no HEAD.
- A publicação, a provisão de segredos e a troca de tráfego aguardam autorização e medição do passo 1.
- **Em produção (04/12/2026):** #211 integrado na `main` em `4a2bc138`, deploy Netlify `6b136d38`. Os lotes 2, 3, 4, 5 e 8 estão inteiros na `api` (129 caminhos novos); a identidade segue em `auth` e o lote 6 na Netlify, em preparação por outra frente. Mediana medida de 430 → 65 ms.
