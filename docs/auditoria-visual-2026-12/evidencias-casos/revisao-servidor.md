# Casos · revalidação dos servidores de etapas e lista

A árvore local descartável `fac55b6f6845544b0a68d8e8145911e6d1a755ac` combina `d596965` (#179) com `0f57cf1` (#180). Os resultados anteriores de `c5b3217` documentam aquela versão. Esta rodada repete as provas na árvore revisada.

## SQL na árvore revisada

As duas suítes passaram em 25 s, com código 0, 2/2 e nenhuma falha esperada. O executor usou PostgreSQL 17.12.0.002, contêiner exclusivo sem rede, temporários em disco, guarda e trava do banco. A verificação também executou o ensaio do esquema referenciado de produção localmente. [Registro SQL](fac55b6f/sql.txt)

```sh
FFCM_BANCO_SEM_PULO=1 FFCM_BANCO_PARALELO=2 scripts/local/guarda-local.sh \
  pnpm run verificar:banco scripts/testar-lista-casos-rica-local.sh scripts/testar-etapas-e-andamento-local.sh
```

A suíte de etapas cobre permissões de leitura e escrita por vínculo, histórico, andamento, recusa de operador restrito e prazo local de aquisição de locks. Para leituras agregadas permitidas, verifica a quantidade e o digest do conjunto auditado e a ausência de recorte em recusas. A suíte de lista rica mantém o exercício de escopo, atestado, Agenda Workspace e revogação com dados fictícios.

## Comparação de catálogo administrativo

A repetição no build histórico de frontend `0ea7ea63` usou a fixture com `responsavel_nome` já presente para cada linha elegível, inclusive `null` quando sem nome. A entrada fez **9 GETs e 1 POST**, com **1 GET de catálogo**, embora a tabela já tivesse recebido a projeção. Abrir Filtros fez zero pedidos novos nessa versão, porque o catálogo já estava disponível. Essa rodada de interface simulada fornece a comparação para o próximo SHA, sem executar os handlers antigos. [Trilha histórica de catálogo](fac55b6f/catalogo-historico-0ea7ea63.json)

No frontend congelado `720dd072`, a mesma projeção fez **8 GETs e 1 POST** na entrada, com **zero GET de catálogo**. Abrir Filtros fez um GET de catálogo. Com nome omitido em ON, a leitura inicial de fallback continuou. Em OFF, a Carteira compatível também manteve uma leitura de entrada. [Contagens e condições](fechamento-casos.md#catálogo-administrativo)

## Pilha conectada com frontend 720dd072

Frontend `720dd0724eee4a48c02d5037599194f508468c7f`, flag da lista rica ligada em Vite e servidor. O checkout de servidor `fac55b6f6845544b0a68d8e8145911e6d1a755ac` aplicou as 12 migrations da fatia em ordem. A execução HTTP e Chromium compartilhou a mesma pilha fictícia e encerrou com código 0. [Trilha conectada](720dd072/conectada-fac55b6f.txt) · [Ordem das migrations](720dd072/migrations-fac55b6f.txt)

| Superfície | Resultado |
| --- | --- |
| HTTP · sessão | Com cabeçalhos válidos e cookie ausente, POST da lista e GET de distribuição retornaram 401 sem dados. A função Edge local recusou a chamada direta sem assinatura com 404. |
| HTTP · profissional | Cursor devolveu 20 + 7 casos sem duplicação. A busca por nome sem acento encontrou caso autorizado fora da página inicial. O caso alheio retornou página vazia. GET de distribuição e filtro administrativo retornaram 403 sem dados. Nome do responsável e situação ficaram ausentes da projeção. |
| HTTP · administrador | Busca restrita a Ativo devolveu etapa Diagnóstico no primeiro caso. A distribuição integral reconciliou 28 = 26 sem etapa + 1 Diagnóstico + 1 Monitoramento e permaneceu 28 após a revogação de vínculo de outra conta. |
| HTTP · família gerenciada | A rota familiar retornou dois vínculos. Uso direto de cada uma das rotas ricas retornou 403 sem dados. |
| Chromium · administrador | A lista mostrou Responsável com Situação na célula e a distribuição abriu na coluna lateral. O filtro produziu zero linhas e o painel conservou 28. |
| Chromium · profissional | A lista trouxe 20 de 27 pessoas e zero pedidos de distribuição. Digitar manteve a página. Enter localizou o vínculo fora da primeira página por POST, com resumo 27 preservado. |
| Chromium · revogação e sessão | A notificação de visibilidade, com Ficha aberta e cookie intacto, confirmou sessão e vínculo separadamente. O vínculo devolveu 403 e retirou a Ficha. O resumo baixou a 26 e o POST direto ficou vazio. Remover o cookie provocou 401 e ocultou a área protegida. |
| Chromium · família dedicada e gerenciada | Cada sessão abriu sua projeção no navegador e fez zero tentativas dos dois recursos, inclusive durante recarga. |
| SQL conectado · auditoria | O `request_id` de três GETs permitidos identificou recortes com quantidade 28 e hash igual ao conjunto de IDs da semente. Duas recusas ficaram sem registro de recorte. A trilha publicada só inclui o resultado da conferência. |

O primeiro ensaio conectado parou em uma expectativa de cabeçalho autônomo de Situação. O layout congelado passou a agrupar Situação sob Responsável. O roteiro foi ajustado para conferir a presença da célula administrativa e sua ausência profissional. A rodada válida conservou as mesmas árvores de produto e dados.

### Reproduzir a pilha revisada

Compile o [build ON congelado](fechamento-casos.md) no checkout de frontend. Execute o comando abaixo da raiz do checkout privado de servidor `fac55b6f`, com as dependências do lockfile, Node 22 e os caminhos absolutos do build e do diretório de scripts de evidência.

```sh
umask 077
lab=$(mktemp -d "$HOME/.cache/ffcm-fatia1.XXXXXXXX")
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  SUPABASE_TELEMETRY_DISABLED=true FFCM_PROVA_RECORTE_AUDITORIA=1 \
  scripts/local/guarda-local.sh "$roteiros/casos-francescato-conectado.sh" "$build_on" "$lab"
```

A guarda confina a pilha ao laboratório. O navegador fala com `http://localhost:56827`. Auth passa pela Edge Deno local em 56866 e pela assinatura de transporte. Handlers HTTP, Auth, Vault, PostgREST e PostgreSQL processam as respostas de Casos dessa rodada. Google, OAuth e Agenda externa ficaram fora da pilha real, com adaptadores simulados. A suíte SQL contém registros sintéticos de Agenda do Profissional Workspace e verifica conexão e vínculo vigentes, bem como a negativa para Administração. As etapas da prova de leitura foram semeadas diretamente no PostgreSQL local. [Arquitetura do laboratório e limites](pilha-conectada.md#reprodução-local)

## Rodada de 02/12/2026 com revisão do #180

Árvore de servidor local `da2f109bbeb7ada94ccff2ead1bd13cf1776b6ec`, combinação de `fac55b6f` com `cbc23960c076caf314eb1b601ca29c5f3aa9e3bb` (#180). O #179 continua em `d596965f8e6b527b159c0140b05a67b50cb0e36e`. O conteúdo das migrations, dos testes SQL e do contrato de lista corresponde aos commits de cada frente. Frontend ON `171f35846c66241c9ba0060b8a319afd8ebd57e0`, com o schema de lista idêntico a `cbc23960`. Os resultados de latência e layout geral em `720dd072` permanecem como a [rodada anterior](fechamento-casos.md).

- **SQL real.** As duas suítes passaram em 23 s com PostgreSQL 17.12.0.002, clusters em disco, trava e contêiner exclusivo sem rede. O ensaio do esquema de referência restaurado localmente aplicou também as duas migrations. A suíte revisada exercitou os limites de 400 objetivos e tarefas e de 50 eventos futuros elegíveis da Agenda. Com 51 eventos elegíveis, o SQL sinalizou Agenda indisponível. Eventos passados, alheios, vínculos retirados e credencial removida foram examinados separadamente. [Trilha SQL](cbc23960/sql.txt)
- **Handler com portas simuladas.** A suíte focal passou 11 testes. Em um deles, 51 eventos autorizados resultaram em `proxima_acao: null` e `proxima_acao_estado: indisponivel`. [Trilha do handler](cbc23960/handler.txt)
- **Chromium com fixture.** A célula profissional mostrou **Não foi possível confirmar** quando recebeu o marcador e `null` em 390 e 1440 px. O ensaio também conferiu uma ação datada, uma próxima ação nula sem marcador com **Sem ação prevista** e uma fonte ausente com **Indisponível**. O painel administrativo passou na mesma rodada de fixture. A pilha conectada usa logins internos, que ficam fora da audiência de Agenda Workspace. O estado do calendário indisponível foi exercitado em SQL, no handler com portas simuladas e na interface com fixture. [Trilha do navegador](cbc23960/acao-indisponivel.json) · [Célula em 390](cbc23960/acao-indisponivel-390.jpg) · [Célula em 1440](cbc23960/acao-indisponivel-1440.jpg)

### HTTP e Chromium na mesma pilha

A execução conectada passou com código 0 e encerrou a pilha. O HTTP confirmou 401 sem sessão, 403 sem audiência, cursor 20 + 7, busca autorizada e página vazia para o caso alheio. No Chromium, o painel administrativo manteve 28 ao filtrar a lista para zero, e o profissional encontrou a pessoa fora da primeira página após Enter. Revogar o vínculo na Ficha com o mesmo cookie retornou 403 e reduziu o resumo profissional de 27 para 26. A administração conservou 28. Remover o cookie causou 401. Família dedicada e gerenciada fizeram zero tentativas das duas rotas ricas. [Execução e encerramento](cbc23960/conectada.txt) · [12 migrations aplicadas](cbc23960/migrations.txt)

Com a flag real `ffcm.etapas_caso.ativo` fechada no PostgreSQL local, o GET administrativo de distribuição respondeu 404 e o POST de lista respondeu 200 com Situação e sem `etapa`. Esse caso interno confirmou também `proxima_acao: null` sem marcador de indisponibilidade. Reabrir a flag devolveu Diagnóstico ao mesmo caso. As operações com a flag fechada deixaram inalterada a contagem de eventos de Etapas. Na flag aberta, três distribuições permitidas deixaram recorte de 28 pessoas com digest verificado, e as duas recusas ficaram sem recorte.

### D8 do frontend 171f358

O build ON mediu **220,65 KiB iniciais** em JS gzip -9, incluindo preloads, com **+41,55 KiB** sobre 179,1. Casos carregou **13,38 KiB** adicionais no perfil profissional e **14,10 KiB** com distribuição administrativa. Em relação a `720dd072`, a variação foi +0,04 KiB inicial e +0,02 KiB por perfil na rota. A observação dos chunks usou 390 e 1440 px no profissional e 1440 px no administrador. [D8 ON](cbc23960/d8-on.json) · [Matriz anterior](fechamento-casos.md#d8)


### Reproduzir os ensaios da revisão

Siga os comandos de [build local](modo-rico.md#executar-após-integração) no checkout de frontend `171f358`. No checkout de servidor `da2f109`, rode o [launcher da pilha](#reproduzir-a-pilha-revisada) com `FFCM_PROVA_FLAG_RPC_ETAPAS=1` no mesmo `env -i` que habilita a conferência de auditoria. O roteiro alterna a flag no PostgreSQL descartável, restaura o valor e segue o percurso com os logins locais.

No checkout do frontend, com `$TMPDIR/on` já compilado, rode a fixture focal e meça os scripts observados. Use os caminhos absolutos dos roteiros deste commit de evidência.

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types "$roteiros/casos-francescato-rico.mjs" \
  "$TMPDIR/on" "$TMPDIR/acao" --acao-indisponivel
node "$roteiros/casos-francescato-d8.mjs" "$TMPDIR/on" "$TMPDIR/acao/rico.json"
```
