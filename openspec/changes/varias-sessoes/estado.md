# Estado — varias-sessoes

**Atualizado em:** 07/12/2026 · **Branch:** `claude/varias-sessoes` · **Por:** Codex (worker Orca)

## Onde está

PR #329 pronto para revisão do solicitante. Os pareceres independentes aprovaram o código em `39e81fce`, com merge-base `1444acd2`. O teto de cinco sessões por conta e a limpeza de cookies foram validados em bancada. A limpeza reutiliza a RPC de saída com o JWT da sessão descartada. A RPC exige o alvo da própria sessão.

## Revisão e ativação local de `39e81fce`

- **1.6** — Padrões e aderência aprovaram o SHA público. Conferiram o cálculo de HMAC compartilhado entre login e reserva, o grant restrito e a recusa de entrega para domínio, verificação ou endereço divergente.
- **1.7** — `pnpm run verificar:pr` registrou o selo com 1.640 testes Vitest aprovados e dois pulados. `pnpm run verificar:ativacao` passou, incluindo build, PWA e 300 cenários Chromium automatizados, também aprovados em `verificar:pr`. Os 14 cenários visuais opcionais ficaram pulados. A prova de aviso com service worker ativo passou nas duas rodadas com push fictício.
- `FFCM_BANCO_SEM_PULO=1 pnpm run verificar:banco --todos` aprovou 185 de 186 suítes, com a falha esperada da cadeia legada, e ensaiou as migrations sobre o esquema de referência. As três provas fora do seletor passaram separadamente em bancada: conexão Deno direta, Supavisor e regras de atendimento com fixture pública fictícia.
- O roteiro conectado Chromium ES256 do PR passou no mesmo SHA. Exercitou abas no mesmo navegador e em contextos separados, logout da sessão compartilhada na revalidação, renovação, retorno Google com PKCE e provedor fictício, limite de cookies, teto auditado e revogação em aparelhos diferentes. O SQL confirmou as fases 1–7, incluindo admissão atômica e FR-125.
- `scripts/pr-pronto.sh 329` retirou o draft com o SHA publicado e selado. A confirmação da integração com a base atual depende da CI de Qualidade. O preview `ffcmapp-old` falhou, e o caminho hospedado segue pendente. Safari, iOS e Firefox têm evidência documental.

## Ordem da migration na main após #333

- A migration de sessões foi renumerada para `20261217500000_varias_sessoes.sql` após a entrada de #333 na main `aa64f47c`, cuja última versão era `20261217100200`. A comparação byte a byte confirmou que o SQL da migration permaneceu igual ao de `39e81fce`.
- O ensaio local sobre a referência restaurada aplicou as migrations da main, incluindo as três da Agenda, e depois a de sessões, como `postgres` em PostgreSQL descartável sem rede. A prova de sessões passou as fases 1–7, incluindo admissão atômica, FR-125, revogação e acesso direto. O snapshot para o ensaio veio de `git archive`, sem alteração em outro checkout.

## Correção da revisão de `995b24a2`

- A aderência aprovou `995b24a2`. O eixo de padrões pediu o bloqueio de entrega quando uma conta Google gerenciada passa a apresentar outro e-mail verificado no mesmo domínio. Login e reserva agora usam o mesmo cálculo sobre o endereço normalizado. A reserva recebe só o resultado da comparação com o cadastro, e a chave continua com o papel privado de HMAC.
- O SQL passou as fases 1–7 sobre a referência restaurada. `VS_FASE_4B_GOOGLE_WORKSPACE_OK` confirmou a entrega válida e três recusas independentes, por domínio, verificação e endereço divergentes. `VS_FASE_7_ACESSO_DIRETO_OK` confirmou que os auxiliares continuam sem EXECUTE direto pelos papéis da API e de avisos. A paridade focal de identidade e sessão passou novamente os 121 casos Node/Deno, incluindo 10 de Google. A validação hospedada e a contraprova geral do Vault seguem pendentes.

## Correções da revisão de `1e720836`

- Nessa revisão, a migration passou a `20261216510000_varias_sessoes.sql`, acima de `20261216500000_cadastro_guiado_repasse.sql`, que entrou em `origin/main` durante a validação. O ensaio local reaplicou as duas nessa ordem sobre a referência restaurada e passou as provas de sessões e cadastro guiado.
- `api.admitir_sessao_com_poda` reúne a admissão e a leitura dos cookies encerrados da própria conta na mesma transação. As RPCs de admissão existentes conservam autorização, auditoria e assinaturas. A Edge aplica o resultado transacional ao orçamento sem uma segunda consulta depois de admitir. A migration precisa anteceder a Edge que usa a RPC nova.
- A reserva de avisos Google Workspace confere a unicidade da identidade, o subject, o domínio autorizado e o e-mail verificado. O SQL da referência restaurada passou `VS_FASE_3B_ADMISSAO_ATOMICA_OK`, com falha injetada depois do gatilho e cinco sessões e auditoria preservadas, e `VS_FASE_4B_GOOGLE_WORKSPACE_OK`, com entrega positiva e recusa separada para domínio e e-mail inválidos. Também passaram as demais fases 1–7.
- Os Vitest focais cobriram 103 casos após a correção das fixtures de OTP e callback, com 25 testes na repetição dos arquivos afetados. O caso da sexta admissão continua com sucesso quando qualquer consulta de poda após o retorno da admissão falharia. A bancada conectada Chromium ES256 passou os nove passos com a RPC nova. A paridade focal Node/Deno passou 121 casos, incluindo 10 do Google com código fictício, e a prova Chromium com service worker passou (1/1). O roteiro geral continua com a divergência de Vault registrada abaixo. Safari e Firefox seguem documentais, e a rota hospedada ainda não foi exercitada.

## Correções da revisão de `80c4b099`

- Avisos gerenciados usam a versão compartilhada da trava de revogação antes de resolver conta, concessão e sessão local. A reserva exige admissão, concessão compatível com o perfil e audiência vigente. A inscrição legada sem admissão pode ser reassociada ao mesmo endpoint por uma sessão elegível e fica fora da reserva até então.
- A Edge recupera cookies órfãos de outra conta apenas sob disputa pelo orçamento e com JWT vencido. A consulta de leitura usa a configuração de servidor do Auth já existente e só confirma a ausência da sessão Auth vigente ou o encerramento local no conjunto de IDs do jar. As sessões possivelmente vigentes desse grupo conservam os cookies. A sexta admissão reconsulta o encerramento da própria conta antes da poda final. O callback Google devolve 503 quando o orçamento recusa a sessão.
- O proposal e o design de avisos registram a remoção explícita pelo navegador ou pela RPC e a proposta de um comando equivalente na interface em outra fatia.
- `scripts/local/verificar-banco.sh scripts/testar-varias-sessoes-producao-local.sh` passou com as fases 1–7 na referência restaurada. `VS_FASE_3D_LEGADO_SEM_ADMISSAO_OK`, `VS_FASE_4_PERFIL_OK` e `VS_FASE_5_REVOGACAO_OK` confirmam a reserva e os negativos de legado, troca de perfil e revogação. `VS_FASE_3C_AVISOS_E_PODA_OK` e `VS_FASE_7_ACESSO_DIRETO_OK` confirmam a ponte limitada à sessão órfã e o grant EXECUTE restrito a essa função no schema `api` para `service_role`.
- A bancada Chromium ES256 passou os passos 1–9. As duas operações de avisos e revogação ficaram simultaneamente em espera e a sessão permaneceu livre para a revogação, que concluiu. O jar de duas contas retirou só a órfã e manteve intacto o cookie vigente. A sexta admissão manteve a segunda sessão do jar após encerrar a mais antiga. O retorno Google pela página estática usou provedor fictício e a troca PKCE real do GoTrue local.
- Os 66 testes Vitest focais passaram. O arquivo afetado pela checagem defensiva final passou com 18 testes. A prova Chromium de avisos com service worker passou novamente (1/1). O roteiro completo de paridade parou em `regras-atendimento/sem_papel` antes da identidade (Node 503, Deno 200). O lote focal de identidade e sessão passou os 121 casos Node/Deno, incluindo 10 de Google com consumo único do código fictício. O ensaio focal usou `pilha-edge-local.sh cofre` no lugar da contraprova de regras do roteiro geral, com a mesma pilha descartável e a mesma trava. A compatibilidade com Safari e Firefox foi verificada documentalmente. A topologia hospedada continua sem prova.

## Correções da revisão de `a86fba12`

- O retorno Google redireciona para `retorno-google.html` no frontend. A Edge responde 303, preserva o cookie transitório HttpOnly e finaliza a troca PKCE em POST same-origin coordenado. O redirect só carrega o identificador opaco do fluxo.
- A entrada decide o orçamento antes da admissão. Cookie grande demais ou estado incerto de outros fluxos resulta em 503 sem alteração dos cookies. A renovação mantém os fluxos existentes em caso de incerteza e pode reutilizar o refresh pai no próximo pedido.
- A RPC direta de avisos trava a sessão local e resolve o mesmo contexto de conta, perfil e vínculo da consulta por pedido. A assinatura registra as sessões da conta que apresentaram o endpoint e sobrevive à saída da última que consultou quando outra associada segue vigente. Varredura e reserva SQL passaram com `VS_FASE_3C_AVISOS_E_PODA_OK`. A troca de perfil negou também a RPC direta em `VS_FASE_4_PERFIL_OK`.
- A prova focal Chromium com service worker ativo passou. Após o logout de uma aba, a outra revalidou, consultou o mesmo endpoint e o worker mostrou novo push fictício. A remoção explícita segue disponível na RPC e nos controles do navegador. A interface do app ainda não tem um botão equivalente. Uma fatia separada pode oferecer “Desligar avisos neste aparelho” com o endpoint do navegador.
- A bancada conectada ES256 passou os passos 1 a 7 em Chromium, GoTrue e Deno locais. A entrada recusada preservou exatamente os cinco IDs vigentes. Três logins no mesmo jar e duas renovações pela interface mantiveram os cookies de sessão em até 10 KiB. A entrada seguinte aguardou a saída e permaneceu vigente. A Edge respondeu ao retorno Google com 303 e o frontend executou o POST coordenado. O Auth consumiu via PKCE o código da fixture do provedor.
- Vitest focais em sete arquivos de autenticação passaram, com 88 testes. A repetição dos dois arquivos afetados passou com 38 testes, incluindo uma prova de contagem dos separadores de cookies fragmentados junto ao limite.

## Correções da revisão de `5e6e3dba`

- A Edge aplica a ordem D1 em entradas e renovações. Quando o cabeçalho disputa o orçamento, a consulta restrita remove tombstones da própria conta da seleção. A sessão que sozinha não cabe recebe 503 e seus cookies ficam expirados. A saída coordenada apaga só o alvo validado no servidor.
- Web Locks serializa as mutações na origem, incluindo o POST same-origin do retorno Google. Continuam valendo a tentativa PKCE, o consumo de código pelo Auth e a revalidação ao retornar à aba. A sincronização de saída entre abas que compartilham a sessão aparece na próxima revalidação, incluindo a primeira consulta após recarregar.
- A RPC de avisos exige a própria sessão local vigente e a trava durante a mutação. O logout preserva a assinatura física compartilhada. A prova SQL sobre a referência restaurada passou com `VS_FASE_3C_AVISOS_E_PODA_OK`: sessão encerrada não consulta, inscreve nem remove, outra sessão vigente reassume e a remoção explícita funciona.
- Foram aprovados 69 testes focais, incluindo paridade de autenticação, e a repetição dos quatro arquivos afetados pelo ajuste de orçamento e callback, com 66 testes.
- O Chromium conectado passou os passos 1 a 7 tanto no modo padrão quanto em ES256. Três entradas pela interface compartilharam o mesmo pote de cookies e a fila preservou as duas recentes dentro de 10 KiB. No modo ES256, duas renovações concorrentes mantiveram o orçamento. Um novo login ficou na fila durante a resposta da saída. A página real de retorno Google aguardou a fila para o POST com provedor simulado.
- A prova conectada bloqueia service workers. A prova focal `pnpm run verificar:celular --grep 'push simulado' avisos-aparelho.pw.ts` passou com service worker ativo e um provedor de push fictício. O logout foi confirmado e não pediu remoção nem cancelou a assinatura no navegador. A entrega externa de push e um login com o Google real não fazem parte desta bancada.
- Web Locks está disponível nos alvos padrão do Vite 8 e no iOS 16.4+ que o projeto usa para avisos em PWA. A verificação de compatibilidade foi documental para Safari, iOS e Firefox. Sem a API, a entrada legada e as barreiras do servidor continuam disponíveis, com orçamento por resposta. A garantia de concorrência do jar exige o cliente atualizado com a API.

## Última tarefa concluída

- **1.4–1.5** — O navegador preserva sessões dentro do orçamento de 10 KiB. Ao descartar um cookie da mesma conta, a Edge tenta encerrar a sessão com a credencial daquele cookie. O Vitest de cookies, callback, callback concorrente, entrada interna, técnica e serialização passou (6 arquivos, 55 testes). Cobertura nova de credencial da sessão descartada, cookie duplicado da mesma sessão, cookie de outra conta e falha da limpeza.
- **Bancada conectada (ES256)** — `FFCM_PILHA_ES256=1 FFCM_PILHA_JWT_EXPIRY=175 FFCM_TOKEN_LOCAL=true FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/varias-sessoes.sh` passou em Supabase local, Deno e Chromium. B renovou o próprio token e recebeu 401 ao tentar renovar ou encerrar o alvo de outra sessão. A1 e sua duplicata caíram juntas na saída, e A2 e B seguiram. O descarte de C ficou auditado, duas admissões concorrentes respeitaram o teto e a revogação recusou B e D no pedido seguinte, inclusive a renovação de B. Trilha da conta fictícia: 8 admissões, 2 saídas e 1 encerramento pelo teto.
- **Bancada conectada (modo padrão)** — `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/varias-sessoes.sh` passou com os mesmos cenários de convivência, saída, descarte, teto e revogação e a mesma trilha de auditoria.
- **Banco (1.3)** — `scripts/local/verificar-banco.sh scripts/testar-varias-sessoes-producao-local.sh` registrou 1/1 suíte aprovada, restauração do esquema de referência e marcas `VS_FASE_1_CONVIVEM_OK` a `VS_FASE_7_ACESSO_DIRETO_OK`, incluindo `VS_FASE_3B_TECNICA_OK`. A fase de vínculo prova que o caso deixa de aparecer em todas as sessões. A revogação da conta e a troca de perfil já derrubam as sessões na barreira de autorização.
- **Checagens locais** — `pnpm run verificar:rapido` passou em migrations, ambiente, lint e typecheck. `pnpm exec openspec validate varias-sessoes --strict` passou. A VM usou Node 24 e o projeto declara Node 22.

## Próximo passo

Acompanhar a CI do PR #329 e o aceite do solicitante. A prova hospedada e a configuração do Auth de produção ficam nas etapas autorizadas de publicação.

## Bloqueadores

- Tarefa 2.1. A configuração de sessão única do Supabase Auth de produção ainda precisa ser conferida em operação autorizada.

## Decisões vigentes

- Decisão do dono de 07/12/2026. Até cinco sessões por conta, encerramento auditado da mais antiga e autorização por pedido em todas as sessões. A lista de admissões vigentes fica em `identidade.sessao`, com trilha em `auditoria.evento`.
- O orçamento de cookies preserva normalmente duas sessões no mesmo navegador. A limpeza opcional é limitada à própria credencial e à mesma conta. O limite de banco continua aplicável se a limpeza falhar.
