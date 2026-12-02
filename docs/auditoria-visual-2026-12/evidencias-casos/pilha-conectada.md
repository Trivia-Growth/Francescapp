# Casos · painel integrado e pilha conectada

A aplicação foi compilada do SHA `bfae2c50612278187eb10eff60af39e67c2713d3` com `VITE_FFCM_LISTA_CASOS_RICA=true`. O laboratório de servidor usa `c5b32178ad18f9d8158eae37fdc02aaeae55b5d6`, combinação local dos pais `a1dc809` e `bbade4e`. Renderização em Chromium 159.0.8154.6, Node 22.23.5 e PostgreSQL local 17.12. O processamento dos dados no servidor e a renderização foram conferidos em provas separadas das respostas simuladas.

## Painel e D8 antes da divisão por rota

Os sete roteiros com fixtures passaram no build `bfae2c5`. A lista ficou acionável antes da distribuição e conservou os 20 casos após o 503 do painel. A nova tentativa consultou somente a distribuição. A página 2 mostrou seis casos, e o painel permaneceu com total 26. Também passaram busca por envio explícito, filtros, cursor, 404 para o modo compatível, 503 com tentativa em modo rico e ausência de consultas de lista rica ou distribuição fora das rotas consumidoras. A CSP do build bloqueou a sonda de Trusted Types sem eventos inesperados na jornada. [Trilha e controles CSP](bfae2c50/fixture-on.json)

| JS em gzip -9 | #170 | Painel integrado `bfae2c5` | Variação |
| --- | ---: | ---: | ---: |
| Inicial com preloads | 218,06 KiB | 221,68 KiB | +3,62 KiB |
| Inicial sobre 179,1 KiB | +38,96 KiB | +42,58 KiB | +3,62 KiB |
| Adicional na abertura de Casos profissional | 9,28 KiB | 9,30 KiB | +0,03 KiB |
| Adicional com distribuição administrativa | — | 9,30 KiB | — |

A distribuição está incluída no JS inicial deste build. O chunk extra observado nas duas audiências é `consultas`. Essa medição serve de referência anterior à divisão por rota. [Arquivos, bytes e totais](bfae2c50/d8-antes-divisao.json) · [Painel em espera](bfae2c50/distribuicao-espera-1440.jpg) · [Painel em erro](bfae2c50/distribuicao-erro-1440.jpg)

## Resultados conectados

| Superfície | Prova executada |
| --- | --- |
| Handler HTTP | Sem cookie e com cabeçalhos sintaticamente válidos, ambos os recursos deram 401 `nao_autenticado`, sem dados. Sem `x-sessao`, a lista devolveu 422 de entrada e a distribuição deu 401. A Edge de sessão recusou chamada sem assinatura com 404. |
| Handler HTTP, profissional | Primeira página 20, segunda 7, sem repetição de pessoas. Busca por nome sem acento encontrou um vínculo fora da página 1. O termo do caso alheio deu 200 com página vazia. O filtro administrativo e o GET de distribuição deram 403 sem dados. A projeção do caso procurado omitiu situação e nome do responsável. |
| Handler HTTP, administração | Distribuição 28, com 26 sem etapa, um Diagnóstico e um Monitoramento. Na busca com situação Ativo, o primeiro caso trouxe a etapa Diagnóstico e a situação. A mesma distribuição continuou 28 após essa busca e após a revogação de vínculo de outro profissional. |
| Handler HTTP, família gerenciada | Lista familiar 200 com dois vínculos. Uso direto do POST de lista rica e do GET de distribuição retornou 403 sem dados. |
| Chromium, administração | Painel visível com 28 e coluna de situação presente. Filtro de pendências produziu zero linhas e o painel manteve 28. |
| Chromium, profissional | À entrada, 20 de 27 casos e nenhum painel administrativo. Digitar conservou a página. Enter enviou o termo no corpo do POST e localizou o caso autorizado fora da página inicial, mantendo o resumo em 27. |
| Chromium, revogação e sessão | Revogar apenas o vínculo da fixture enquanto a Ficha estava aberta, depois disparar o evento de visibilidade, ocultou a Ficha durante a conferência. O mesmo cookie confirmou sessão 200, recebeu vínculo 403 e retornou à Carteira com total 26. A busca HTTP direta também perdeu o caso, e o total administrativo permaneceu 28. Retirar o cookie da sessão fez a conferência seguinte devolver 401 e ocultar a área protegida. |
| Chromium, família dedicada e gerenciada | Login e recarga mostraram os dois vínculos em ambas. Zero tentativas de POST de lista rica e de GET de distribuição, inclusive canceladas. |

A execução conectada saiu com código 0 e encerrou os serviços e a rede descartável. O primeiro ensaio parou no protocolo de ausência de `x-sessao`, que retorna 422 no handler da lista. A repetição distinguiu a validação de entrada da falta de autenticação com cabeçalhos válidos. [HTTP e Chromium no mesmo laboratório](c5b32178/conectada.txt) · [Migrations aplicadas](c5b32178/migrations.txt)

## Reprodução local

A partir de worktrees privadas para a aplicação e para o servidor, instale o lockfile em modo offline. No checkout de aplicação `bfae2c5`, compile o build ON em disco. No checkout de servidor `c5b3217`, execute a partir da raiz. O launcher guarda os logs em diretório privado, confere a origem, publica Kong e PostgreSQL em loopback, aplica as migrations do checkout, usa os interruptores locais e encerra a pilha após a execução. O arquivo em `web/dist` é um vínculo temporário ao build de aplicação.

```sh
# checkout de aplicação
umask 077
export TMPDIR=$(mktemp -d "$HOME/.cache/casos-on.XXXXXXXX")
VITE_FFCM_LISTA_CASOS_RICA=true scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$TMPDIR/build-on"
```

```sh
# checkout descartável de servidor, com caminhos absolutos do build e do roteiro
umask 077
lab=$(mktemp -d "$HOME/.cache/ffcm-fatia1.XXXXXXXX")
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  SUPABASE_TELEMETRY_DISABLED=true scripts/local/guarda-local.sh \
  "$roteiros/casos-francescato-conectado.sh" "$build_on" "$lab"
```

O Chromium fala com `http://localhost:56827`. Auth de sessão passa pela função Deno em `127.0.0.1:56866` via rewrite assinado. O login interno e as duas rotas medidas passam pelos handlers Netlify em processo, que consultam Auth, Vault, PostgREST e PostgreSQL na pilha. A API Supabase e o PostgreSQL ficam em `127.0.0.1:56821` e `:56822`. O isolamento de navegador só bloqueia endereços externos. As respostas dos endpoints de Casos vêm dos handlers e do banco.

As duas suítes SQL foram executadas no checkout `c5b3217` por `FFCM_BANCO_SEM_PULO=1 FFCM_BANCO_PARALELO=2 scripts/local/guarda-local.sh pnpm run verificar:banco scripts/testar-lista-casos-rica-local.sh scripts/testar-etapas-e-andamento-local.sh`. O contêiner de ferramentas usou a imagem `17.12.0.002` já disponível localmente, rede desligada e volumes temporários em disco. O resultado foi 2/2, com zero falhas esperadas. As suítes incluem claims, atestados, grants diretos, escopos de caso e recusas por papel e revogação. A suíte de lista verifica com registros sintéticos que Agenda contribui somente para Profissional Workspace com conexão e vínculo vigentes. Admin não herda compromisso ou turno de outro ator. [Resultado SQL](c5b32178/sql.txt)

A origem real do Google, OAuth externo, calendário vivo, publicação e ambiente de produção ficaram fora da prova. O adaptador de integrações desvia Google e Agenda para o ambiente simulado. As duas contas de equipe no Chromium usam login interno. A semente insere as transições de etapa diretamente no banco descartável para testar leituras; a interface de gravação das etapas tem outro aceite.
