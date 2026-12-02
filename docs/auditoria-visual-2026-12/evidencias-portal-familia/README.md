# Portal da família · fatia 2.3

A rodada visual e os focais da revisão Spec no produto `46fbf178` estão nas [pranchas R6/R7 e nos comparativos antes/depois](pranchas.md). A prova conectada de `20f492df` com o #184 permanece registrada separadamente.

Linha de base do frontend `a8cf62dba4df623cd2861257800279a219f2003b` e laboratório de servidor `d6b41199430147e7367d3247e405a151a038d0c5`, em 02/12/2026. Node 22.23.5, Chromium 159.0.8154.6, guarda/travas do repositório e temporários em disco. Nenhum atendimento ou ambiente externo participa da prova. [Tarefas e critérios](../../../openspec/changes/redesign-experiencia-francescato/tasks.md#backlog-c--4-portal-da-família) · [Inventário familiar R6/R7](../../../openspec/changes/redesign-experiencia-francescato/inventario-de-informacoes.md#portal-da-família) · [ADR do feed e da marca](../../../openspec/changes/redesign-experiencia-francescato/adr-portal-da-familia.md)

[Rodada final do #182 com servidor #184, consumo e demonstração](final.md)

## Linha de base

Build com `VITE_FFCM_LISTA_CASOS_RICA=false`. Seis contextos novos na sessão familiar dedicada fictícia, três por largura. A fixture aplicou 300 ms a cada resposta de API, incluindo a sessão. A entrada parte de Início com um vínculo autorizado. A primeira ação observada é a aba do Plano. Depois de abrir o Plano e ver seu objetivo publicado, a volta usa a aba da seção inicial. Os tempos abaixo são mediana em ms (mín–máx).

| Largura | Título e ação do Plano a frio | Volta à seção inicial | GETs no frio |
| --- | ---: | ---: | ---: |
| 390 | 980 (949–1.070) | 3 (1–10) | 3 |
| 1440 | 988 (961–993) | 9 (2–14) | 3 |

O frio pediu sessão familiar, lista de vínculos e dados da pessoa. A ida ao Plano fez um GET do Plano e a volta fez um GET dos dados da pessoa. Na família gerenciada, dois GETs resolveram sessão e lista, mesmo com zero ou vários vínculos. A tela de vários vínculos ficou neutra até escolher e só então fez o GET da pessoa. A base usou zero POSTs do Portal, zero GETs por caso antes da escolha quando havia vários vínculos e zero pedidos de equipe e Diário nas jornadas. [Trilha de medições e escolhas](a8cf62db/medidas.json)

| JS gzip -9 | Base `a8cf62db` |
| --- | ---: |
| Inicial com preloads | 224,91 KiB |
| Chunks adicionais na entrada familiar | 10,17 KiB |
| Total adicional até voltar do Plano | 17,13 KiB |

A varredura oficial da base passou em 19 seções da Ficha e 13 áreas administrativas, com Trusted Types ativo. O launcher da demonstração também abriu a escolha e o Plano fictício da família gerenciada. [CSP](a8cf62db/csp.txt) · [Demonstração conferida](a8cf62db/manual.txt)

## Servidor real antes do ajuste do Plano

- **SQL oficial #178.** A suíte do Portal passou em PostgreSQL descartável, com saída 0. Exercita a leitura de metadados em RLS, versão pública mais recente, ocultação de conteúdos e audiências privadas, corte/cursor, leitura sem auditoria de Diário, avanço idempotente e rollback atômico da marca quando falha a própria auditoria. O executor também aplicou as migrations sobre o esquema versionado restaurado localmente. [Trilha SQL](a8cf62db/sql.txt)
- **HTTP e banco conectados.** Auth dedicado e gerenciado resolveram zero, um e dois vínculos. O familiar dedicado leu 20 + 3 itens autorizados, sem arquivos internos e sem Diário privado. O cursor de uma família ou de um caso retornou 422 quando reapresentado em outro escopo. Marca explícita repetida com o mesmo corte gerou uma única escrita auditada. Outra família conservou seus próprios novos, e a marca de uma pessoa não alterou o outro vínculo. Revogar preservou a sessão e fez leitura e marca retornarem 403 no caso revogado. A consulta auditada de leitura do Diário permaneceu inalterada. [Trilha HTTP](a8cf62db/http.txt)
- **Falha material de Plano no servidor de base.** Com a mesma fixture, origem local e flag de Plano habilitada, o familiar gerenciado recebeu o objetivo público em 200. Na sessão dedicada, a mesma rota retornou 401 apesar do vínculo familiar confirmado. O handler do Plano consultava apenas a RPC geral de sessão. A prova registra a diferença observada e não atribui autorização à resposta fictícia da demonstração. [Contraste de HTTP](a8cf62db/http.txt)
- **Handler com transporte simulado.** Os seis testes focais preservaram precisão do corte, cursor e recusa de SID incorreto. [Resumo do Vitest](a8cf62db/handler.txt)

## Fontes independentes na primeira montagem

No frontend `3c76af8655f5e2cc286979c4637fb52d831c7cbb`, o Chromium com fixture deixou os objetivos visíveis enquanto o feed estava retido e deixou a primeira publicação acionável enquanto a resposta do Plano estava retida. Os dois estados, o vazio, o erro local e o caminho compatível com 404 passaram a 390 e 1440 px. Essa rodada verifica a interface com as respostas simuladas. [Trilha das fontes](3c76af86/fontes-fixture.json)

## Roteiro clicável

Compile o frontend da rodada em checkout próprio. Use Node 22 e passe o caminho absoluto do build. A demonstração roda apenas no endereço de loopback impresso pelo launcher.

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/portal-familia-manual.mjs \
  "$build" gerenciado normal
```

1. Com `sem-vinculo normal`, confira a orientação para procurar a equipe. Com `gerenciado normal`, a entrada aguarda a escolha entre duas pessoas. Abra a primeira. Com `dedicado normal`, a confirmação da carteira abre a única pessoa.
2. No build do Portal, confira as publicações iniciais, abra a próxima página e use a marca de visto. Em outra sessão fictícia a marca é independente. O servidor da demonstração guarda a marca em memória durante a visita.
3. Compare a aba do Plano com seu objetivo público fictício. Reinicie com `dedicado portal-fechado` para testar a experiência compatível. Use `portal-vazio` ou `portal-erro` para estados locais do feed.
4. Use `alheio normal` ou o link sem vínculo impresso no terminal. Com a Ficha aberta, `revogar-vinculo` no terminal retira o primeiro vínculo da amostra na próxima conferência. `expirar-sessao` simula o 401. Ctrl+C encerra a sessão fictícia.

### Reprodução da linha de base

```sh
umask 077
export TMPDIR=$(mktemp -d "$HOME/.cache/portal-familia-prova.XXXXXXXX")
VITE_FFCM_LISTA_CASOS_RICA=false scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$TMPDIR/base"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/portal-familia-chromium.mjs \
  "$TMPDIR/base" "$TMPDIR/medir" a8cf62dba4df623cd2861257800279a219f2003b base
```

No checkout privado de servidor, passe o caminho absoluto de `scripts/prova-celular` da worktree de evidência em `roteiros`. O launcher confere portas em loopback, aplica as migrations do checkout, usa Auth/Edge e PostgreSQL locais e encerra a pilha. Google e Agenda externos são simulados.

```sh
umask 077
lab=$(mktemp -d "$HOME/.cache/ffcm-fatia1.XXXXXXXX")
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  SUPABASE_TELEMETRY_DISABLED=true scripts/local/guarda-local.sh \
  "$roteiros/portal-familia-conectado.sh" "$build_base" "$lab"
```
