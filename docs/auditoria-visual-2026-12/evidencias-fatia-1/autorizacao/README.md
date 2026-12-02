# Prova independente de autorização da fatia 1

Base ensaiada: `b9dc7a63fe9cd57866be7722c5175ace0e90c0e2`, descendente de `407d64181753a08b9a4be00efe07520beda66fca` (#146). O diff entre os dois commits em `netlify/` e `supabase/` é vazio.

**Resultado.** Foram verificadas 32 respostas do transporte HTTP local e sete suítes oficiais de PostgreSQL. A sessão, os handlers, o atestado, o Vault, o PostgREST e as RPCs executaram com dados sintéticos. A prova cobre as leituras existentes da fatia 1. O resumo agregado de 1.6 foi adiado.

## HTTP local com handlers reais

A prova de leitura [prova-http.mjs](prova-http.mjs) usa o mesmo padrão de carregamento de handlers do [roteiro oficial integrado](../../../../scripts/prova-celular/vinculo-caso-integrado.mjs). Um adaptador HTTP de loopback encaminhou requisições aos handlers Netlify de Auth, Carteira e Anamnese via Vite SSR. O login interno criou uma sessão de Auth local e o cliente reapresentou o cookie e os cabeçalhos esperados pela aplicação. O laboratório usou o snapshot **somente de esquema** do repositório, versão `20261128270000`, o complemento, os privilégios externos e o Vault fictício da pilha oficial. O ensaio preservou as funções, grants, RLS, migrations e encaminhamento versionados. A revogação nessa matriz foi feita no vínculo da fixture por SQL, com os mesmos cookies antes e depois.

| Escopo | HTTP observado |
| --- | --- |
| Login interno | `200` para seis contas. Case Manager retornou função `case_manager` e perfil `profissional`. |
| Administrador | Carteira `200` com os três casos. As chaves administrativas de situação e responsável vieram na projeção. |
| Case Manager e Profissional | Carteira `200` somente com o caso vinculado e sem chaves administrativas. Anamnese desse caso `200`. Anamnese de outro caso `403 sem_permissao`. |
| Família com zero vínculos | Carteira familiar `200` vazia. Ficha de outro caso e Carteira da equipe `403 sem_permissao`. |
| Família com um vínculo | Carteira familiar `200` com um caso. Ficha vinculada `200`. Ficha de outro caso e Carteira da equipe `403 sem_permissao`. |
| Família com vários vínculos | Carteira familiar `200` com dois casos e sem chaves administrativas. Segunda ficha vinculada `200`. Ficha de outro caso e Carteira da equipe `403 sem_permissao`. |
| Revogação do caso consultado | Case Manager e Profissional receberam Carteira `200` vazia e Anamnese `403 sem_permissao`. Família com um vínculo passou a lista vazia. Família com vários vínculos conservou apenas o outro caso. Ambas receberam `403 sem_permissao` na ficha revogada. |

O [registro sanitizado](http-resultados.txt) conserva as 32 respostas. O processo encerrou com código `0` e nenhuma divergência. A auditoria no banco descartável, filtrada pelos atores sintéticos da prova, registrou cinco permissões e três negativas da Carteira de equipe, cinco permissões da Carteira familiar, duas permissões e cinco negativas da ficha familiar e duas permissões e quatro negativas de Anamnese. As recusas HTTP não traziam `dados`.

## PostgreSQL e RLS

Cada suíte usou seu próprio cluster descartável em socket privado, PostgreSQL `17.12.0.002`, contêiner sem rede e `TMPDIR` em disco ext4. As verificações SQL exercitaram RPCs, grants e RLS com claims, usuários e atestados de fixture. Os resultados abaixo se limitam às asserções versionadas nessas suítes.

| Suíte oficial em `scripts/` | Execução e escopo observado |
| --- | --- |
| `testar-carteira-filtros-local.sh` | Passou, 8 s. Projeção administrativa, recorte do profissional, filtros anteriores ao limite, privilégio do owner e recusa após encerramento da sessão. |
| `testar-acessos-gerenciados-local.sh` | Passou, 18 s. Quatro funções × dois métodos. Case Manager e profissional no caso vinculado e recusados no outro caso e após revogação, pela RPC de Turno. Família gerenciada sem vínculo retorna lista vazia, com leituras vinculadas e recusa de outro caso ou após revogação. |
| `testar-acesso-paciente-autorizacao-local.sh` | Passou, 5 s. Carteira do profissional antes e depois da revogação, acesso direto à Anamnese dos casos e restrições da RPC de concessão/revogação. |
| `testar-jornada-familiar-local.sh` | Passou, 5 s. Um vínculo, sessão familiar, leitura direta e cursor indevidos, sessão encerrada e vínculo revogado. |
| `testar-consulta-familiar-atestada-local.sh` | Passou, 5 s. Autorização atestada e negativas da consulta familiar. |
| `testar-carteira-nativa-autorizacao-local.sh` | Passou, 5 s. Autorizador com atestado fictício e negativa após encerramento da sessão. |
| `testar-carteira-privada-local.sh` | Passou, 5 s. Execução privada, vínculo revogado e sessão encerrada. |

A primeira tentativa de banco parou em permissões do diretório temporário e na ausência do caminho fixo exigido por dois scripts legados. A recuperação deu ao grupo do processo PostgreSQL travessia apenas no diretório do laboratório e mapeou `/tmp` do contêiner para ext4. Um wrapper de `mktemp` fora da worktree preservou o caminho `/tmp/ffcm-admissao.*` esperado pela guarda legada, com os bytes armazenados no diretório em disco. Depois do ajuste de permissões, a rodada conjunta reportou `5/7` porque as duas legadas ainda exigiam o caminho fixo. Com o caminho montado em disco elas passaram, `2/2`. A guarda permaneceu ativa nas duas rodadas.

## Comandos e limites

- Worktree criada em `/home/lucas/worktrees/francescato-prova-autorizacao`, branch `codex/francescato-prova-autorizacao`. `TMPDIR=/home/lucas/.cache/ffcm-autorizacao.w26ceMTe` apontou para ext4. Instalação de dependências com `pnpm install --offline --frozen-lockfile --ignore-scripts` sob `scripts/local/com-trava.sh`.
- SQL com `FFCM_BANCO_PARALELO=2 FFCM_BANCO_SEM_PULO=1 bash scripts/local/verificar-banco.sh <os scripts da tabela>`. O runner usa `com-trava.sh banco`, `pg.sh` e `guarda-local.sh`. O contêiner de ferramentas exclusivo usou a imagem local, `--pull=never --network none`, a home somente leitura, o temporário dedicado gravável e seu subdiretório `aliases` montado em `/tmp`.
- Para HTTP, uma cópia temporária de `scripts/local/pilha-edge-local.sh` substituiu somente id de projeto, nome do contêiner, caminhos locais e portas para evitar a pilha padrão compartilhada. O comando `subir sessao` inicializou `ffcmprobeauthw26ce` com API na porta `56821` e banco na `56822`, e restaurou o esquema versionado. Depois, `scripts/local/com-trava.sh http-autorizacao scripts/local/guarda-local.sh <wrapper-local>` iniciou o runner sob ambiente limpo. O wrapper importou `ambiente` apenas da pilha isolada, definiu a origem `http://127.0.0.1:56830` e habilitou os interruptores de laboratório de Auth interno, sessão familiar, pacientes, consulta familiar e Anamnese. Executou `node --experimental-strip-types "$TMPDIR/prova-http.mjs"` da raiz da worktree, em Node `24.22.3`, a versão disponível, com pnpm `9.15.9`. O runner gera a senha sintética na memória e publica apenas perfil, status, códigos de recusa e ordinais dos casos. Somente resultados sanitizados foram incluídos na evidência.
- As leituras HTTP usaram os caminhos normais de aplicação. OAuth Google externo, Chromium ponta a ponta, runtime publicado e a mutação de revogação pelo HTTP ficaram fora desta execução. A mutação de revogação foi exercitada pela suíte SQL de acesso a paciente. As rotas de navegação da interface e a reautorização durante uma resposta atrasada têm provas de fixture separadas.
- Foram executados 16 testes em quatro arquivos de fixture, com saída `0` e sem testes pulados. `scripts/local/com-trava.sh testes scripts/local/guarda-local.sh pnpm exec vitest run --reporter=minimal --silent=passed-only web/navegacao-casca.test.tsx web/home-sessao-familia.test.ts web/revalidacao-leitura-familiar.test.ts netlify/functions/_shared/carteira-handler-nativo.test.ts`. A primeira tentativa atingiu o limite da trava (`75`) sem executar. A segunda passou e cobre os estados zero/um/vários da casca e o descarte de conteúdo após perda de acesso, por respostas simuladas.

## Rodada completa do seletor oficial

Em `ceca06d`, `pnpm run verificar:banco --todos` encerrou com código 0. O runner selecionou 147 de 150 suítes e as executou em 610 s, com duas por vez, guarda local e clusters descartáveis em disco. Foram 146 aprovações e uma falha esperada na cadeia sem superusuário, registrada em `scripts/local/esperado-falhar.txt`. A migration 20261124160000 referencia um papel criado depois, na 20261125020000. O ensaio local adicional restaurou o snapshot de esquema 20261128270000 com zero migrations novas.

O seletor excluiu as provas de conexão Supavisor, conexão Supavisor em modo pooler e regras de atendimento na stack Supabase. Essas três não foram executadas nesta rodada. Comando de reprodução no laboratório descrito acima: `FFCM_BANCO_PARALELO=2 FFCM_BANCO_SEM_PULO=1 scripts/local/guarda-local.sh pnpm run verificar:banco --todos`.
