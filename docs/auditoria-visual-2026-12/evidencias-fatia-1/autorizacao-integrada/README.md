# Autorização da fatia 1 com Chromium e backend local

## Repetição conectada em `2631bd1`

A prova reutilizou o runner e o laboratório isolado no build de `2631bd19eab1cc3e1643ce200224d33f1b025732`. A sessão de equipe passou pelo rewrite assinado para Auth em Deno local. Os demais handlers rodaram na composição Netlify em processo.

- **HTTP, 2026-12-02 11:07:44 UTC, código 0.** A sessão permaneceu em 200 com o mesmo cookie após a revogação. O resumo caiu de 27 para 26 e a consulta de vínculo retornou 403 sem dados. A carteira familiar e as negativas de lista, resumo e vínculo de equipe passaram. A Edge local sem assinatura devolveu 404.
- **Chromium 159.0.8154.6, 2026-12-02 11:12:18 UTC, código 0.** Após a revogação, o navegador apresentou o mesmo cookie, recebeu a mesma sessão em 200, ocultou a ficha e exibiu o aviso neutro. O total caiu de 27 para 26 e a consulta direta ao vínculo retornou 403 sem dados. As duas entradas familiares exibiram apenas os casos vinculados no login e na recarga, com zero tentativas de consultar rotas de equipe, inclusive chamadas canceladas. A execução aguardou a trava `playwright` compartilhada com a medição. A pilha e os processos locais foram encerrados ao fim.

As duas suítes SQL da rodada de `d686d0e` continuam sendo a evidência de banco. O diff de `netlify/`, `supabase/`, `packages/contracts/` e `scripts/local/` entre os dois SHAs é vazio, assim como o diff dos dois roteiros SQL selecionados. Nesta repetição, a pilha aplicou as sete migrations para servir HTTP e Chromium, com `20261202160000` antes de `20261202170000`.

O ajuste posterior de fallback do resumo na virada semanal sem cabeçalho `Date`, em `5a8a616`, chegou depois do build local. Os resultados conectados desta seção descrevem `2631bd1`. A medição de relógio e retorno de navegação tem roteiro próprio.

## Revalidação em `d686d0e`

A rodada de 02/12 executou o build de `d686d0eafa712c9998a000dadb8f09a6b9691f53` com a confirmação de perfil na recarga e o descarte de leituras recusadas. A base incorpora `f62fd71` da main, que encaminha a leitura de sessão à Edge Function. Os handlers de Carteira continuam no servidor revisado do #162, em `d781cef`.

| Prova | Resultado nesta integração |
| --- | --- |
| PostgreSQL | `verificar:banco` saiu com código 0 com `testar-leituras-carteira-redesign-local.sh` e `testar-financeiro-aprovacao-vinculo-producao-local.sh`. Foram 2/2 suítes aprovadas em 55 s, sem pulos e sem falhas esperadas. O ensaio do esquema e a pilha HTTP aplicaram as sete migrations de 02/12 em ordem, com a `20261202160000` antes da `20261202170000`. Passaram também as verificações de Vault selecionadas pelo runner. |
| HTTP | Código 0. Login interno 200. Limite de uma linha e filtro vazio mantiveram o total de 27. Depois da revogação, o mesmo cookie confirmou a mesma sessão por `GET /api/sessao` (200), o total caiu para 26 e a consulta de vínculo ficou em 403 `sem_permissao` sem `dados`. Na conta familiar, a carteira familiar retornou 200 e as chamadas diretas à lista, resumo e vínculo de equipe retornaram 403. A chamada direta à Edge de sessão sem assinatura recebeu 404. |
| Chromium 159.0.8154.6, Profissional | Seu dia e Casos mostraram 27 com 25 linhas na primeira página e zero no filtro de pendências abertas. A ficha abriu pela página 2 e confirmou vínculo em 200. Com o mesmo cookie após revogar a fixture, a sessão permaneceu 200 com o mesmo identificador. A ficha ficou oculta enquanto o acesso era verificado, o aviso neutro apareceu e o total passou a 26. A consulta direta do mesmo navegador persistiu em 403 sem dados. |
| Chromium, Família de acesso dedicado | Login e recarga exibiram os dois casos vinculados. Foram observados apenas `/api/auth/familiar`, `/api/familiar/sessao` e `/api/familiar/pacientes` desde a abertura da página. |
| Chromium, Família gerenciada | Login e recarga exibiram os dois casos vinculados. Foram observados apenas `/api/auth/interno`, `/api/sessao` e `/api/familiar/pacientes` desde a abertura da página. A captura da emissão de requisições encontrou zero tentativas de lista, resumo ou vínculo de equipe, incluindo as que poderiam ter sido canceladas. |

O modo Chromium encerrou com código 0. A pilha descartável e os processos do ensaio foram encerrados.

## Passagem anterior em `d7ba4ee`

O build exercitado foi `d7ba4eef0677215a3537298096b1968c98a19546` do #150. Ele inclui o servidor do #162 em `d781cef` e a migration `20261202170000`. O ensaio complementa a matriz Chromium de respostas interceptadas e a [prova HTTP anterior](../autorizacao/README.md). [PR #150](https://github.com/Trivia-Growth/Francescapp/pull/150) · [PR #162](https://github.com/Trivia-Growth/Francescapp/pull/162)

| Prova | Resultado |
| --- | --- |
| SQL focal do #162 | `verificar:banco scripts/testar-leituras-carteira-redesign-local.sh` saiu com código 0 em `204906f`. Uma suíte aprovada em 17 s, nenhuma falha esperada e seis migrations de 02/12 aplicadas no ensaio do esquema. O diff de `netlify/` e `supabase/` até o build exercitado é vazio. A suíte usa claims, Auth e atestados de fixture e verifica RPCs, RLS, grants, perfis, paginação e revogação no PostgreSQL. |
| HTTP com login interno | Profissional: a lista com limite 1 tinha cursor e o filtro de pendências abertas retornou zero linhas. O resumo retornou 27, com os campos administrativos nulos. Vínculo fora da página respondeu 200 e vínculo alheio respondeu 403. Após revogar o vínculo no banco, o mesmo cookie e a mesma sessão receberam sessão 200, resumo 26 e vínculo 403 `sem_permissao` sem `dados`. Família gerenciada: carteira familiar 200 com dois casos e negativas 403 na lista, no resumo e no vínculo da equipe. |
| Chromium, Profissional | O formulário interno abriu uma sessão local. Seu dia e Casos mostraram 27, com 25 linhas na primeira página e zero depois de filtrar pendências abertas. A ficha abriu pela segunda página. A revalidação positiva chamou a rota mínima e recebeu 200. Após revogar um único vínculo por SQL, a revalidação enviou o mesmo cookie e a sessão respondeu 200 com o mesmo identificador. O vínculo respondeu 403, a ficha foi ocultada, o aviso exibiu “Não foi possível confirmar acesso à ficha. Confira a lista.” e Casos passou a 26. A consulta direta a partir do mesmo contexto Chromium voltou a responder 403 sem dados. |
| Chromium 159.0.8154.6, Família de acesso dedicado | O formulário familiar foi exposto no DOM somente durante o teste. O login familiar real e a recarga mostraram os dois casos vinculados. Só houve chamadas a `/api/auth/familiar`, `/api/familiar/sessao` e `/api/familiar/pacientes`. Nenhum indicador de equipe foi exibido. |
| Chromium 159.0.8154.6, Família gerenciada | O formulário interno abriu sessão e a carteira familiar exibiu apenas seus dois casos. Na primeira entrada consumiu apenas autenticação, sessão e a carteira familiar. Na recarga, o Chromium iniciou dois `GET /api/pacientes` antes de reconhecer o perfil. Ambos foram registrados como falha ou cancelamento pelo navegador, sem resposta observada. A carteira familiar voltou com 200 e nenhum indicador de equipe apareceu. O runner encerrou com código 1 pela asserção de zero rotas de equipe. |

Na passagem anterior, o caminho de recarga em `web/main.ts` antecipava a lista geral e a filtrada enquanto a sessão ainda era presumida. Para uma família gerenciada, o modo salvo é `interno`. O perfil familiar só fica conhecido após a confirmação da sessão. O #162 recusou os acessos diretos em HTTP. As duas tentativas antecipadas são um achado de consumo do cliente.

## Escopo do laboratório

Chromium executa o build real, servido por `scripts/local/servidor-local.ts`. Na rodada em `d686d0e`, o servidor usa a tabela do checkout para encaminhar `GET /api/sessao`, com a assinatura local do rewrite, à função real de Auth servida por Deno no loopback. Os logins, a sessão familiar dedicada e as leituras de pacientes usam os handlers Netlify em processo. Em `d7ba4ee` a leitura de sessão também passava pelo handler Netlify. GoTrue, PostgREST, Vault e PostgreSQL estão em Docker na mesma máquina. Login, cookies, parâmetros, auditoria e autorização exercitados por esses handlers são reais no laboratório. A revogação altera uma única linha da fixture por SQL, operação distinta da ação de revogar na interface administrativa. A prova dispara `visibilitychange` em uma página visível para acionar deterministicamente a lógica real de retorno à aba. O estado neutro durante a verificação foi conferido antes da resposta HTTP. O Chromium local manteve ambas as páginas visíveis no ensaio de troca de janela automatizada.

O esquema vem do snapshot versionado sem dados. Os nomes, endereços `example.test`, casos e vínculos são sintéticos. Senhas e chaves de cifra são geradas localmente. A guarda, os endereços de loopback, o bloqueio de navegação externa no Chromium e os interceptadores locais de integrações do repositório impedem chamadas a serviços reais. O servidor em processo reproduz o despacho e a assinatura do rewrite. A função de sessão usa Deno CLI 2.9.8 com dependências em cache e rede restrita aos endereços de loopback do laboratório. CDN e Edge Runtime publicados, OAuth Google, provedores externos e o gate completo de ativação ficam fora do ensaio.

## Reprodução

Use um checkout separado do SHA da rodada com esta pasta de evidência, a versão de pnpm do lockfile, Chromium do Playwright, Deno com as dependências da função de sessão em cache e as imagens Supabase em cache. A execução registrada usou Node 24.22.3 e pnpm 9.15.9, com o aviso de versão do Node esperado pelo projeto. Execute da raiz do checkout. O diretório temporário fica em disco (ext4 no ensaio), com acesso privado.

```bash
umask 077
export TMPDIR=$(mktemp -d "$HOME/.cache/ffcm-fatia1.XXXXXXXX")
export FFCM_PILHA_DIR="$TMPDIR/pilha"
export FFCM_EDGE_PORTA=56866
scripts/local/com-trava.sh deps scripts/local/guarda-local.sh \
  pnpm install --offline --frozen-lockfile --ignore-scripts
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh pnpm run build:web

# Crie a rede exclusiva. Um nome existente indica que ela precisa ser liberada pelo dono.
docker network create \
  --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 ffcm-fatia1-lab
mkdir -p "$TMPDIR/harness/scripts/local"
cp scripts/local/com-trava.sh "$TMPDIR/harness/scripts/local/"
python3 -c '
import pathlib, shlex, sys

origem = pathlib.Path("scripts/local/pilha-edge-local.sh").read_text()
origem = origem.replace(
    "raiz=$(CDPATH= cd -- \"$local_dir/../..\" && pwd)",
    "raiz=" + shlex.quote(str(pathlib.Path.cwd())),
)
origem = origem.replace("banco=supabase_db_ffcmapp", "banco=supabase_db_ffcmfatia1lab")
origem = origem.replace("554", "568").replace(
    "> \"$trabalho/supabase/config.toml\"",
    "| sed \"s/ffcmapp/ffcmfatia1lab/; s/554/568/g\" > \"$trabalho/supabase/config.toml\"",
)
origem = origem.replace(
    "supabase start --ignore-health-check",
    "supabase start --network-id ffcm-fatia1-lab --ignore-health-check",
)
pathlib.Path(sys.argv[1]).write_text(origem)
' "$TMPDIR/harness/scripts/local/pilha-edge-local.sh"
pilha="$TMPDIR/harness/scripts/local/pilha-edge-local.sh"
chmod 700 "$pilha"
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  TMPDIR="$TMPDIR" FFCM_PILHA_DIR="$FFCM_PILHA_DIR" \
  FFCM_EDGE_PORTA="$FFCM_EDGE_PORTA" scripts/local/com-trava.sh pilha \
  scripts/local/guarda-local.sh "$pilha" subir sessao

# Confira no Docker que as duas portas publicadas usam 127.0.0.1.
docker ps --filter name=ffcmfatia1lab --format '{{.Names}} {{.Ports}}'
ss -Hltn '( sport = :56821 or sport = :56822 )'
(
  set -e
  for migration in supabase/migrations/20261202*.sql; do
    printf '%s\n' "$migration"
    scripts/local/guarda-local.sh docker exec -i supabase_db_ffcmfatia1lab \
      psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
      < "$migration" >> "$TMPDIR/migrations.log" 2>&1
  done
  scripts/local/guarda-local.sh docker exec supabase_db_ffcmfatia1lab \
    psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload schema'"
)
```

Verifique que as sete migrations passaram antes de carregar a fixture. Use uma casca limpa para importar somente o ambiente dessa pilha. A execução HTTP e a de Chromium criam contas e vínculos sintéticos próprios dentro da mesma pilha. Cada modo sobe e encerra o servidor e a função Edge em loopback. O runner usa Deno em `$HOME/.deno/bin/deno` e imprime somente marcos, status e contagens.

```bash
prova=docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/prova-conectada.mjs
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  TMPDIR="$TMPDIR" FFCM_PILHA_DIR="$FFCM_PILHA_DIR" FFCM_EDGE_PORTA=56866 \
  bash -c '
  set -eu
  eval "$("$TMPDIR/harness/scripts/local/pilha-edge-local.sh" ambiente)"
  export FFCM_APP_ORIGIN=http://localhost:56827 FFCM_INTEGRACOES_SIMULADAS=1
  export FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true
  export FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true
  export FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_ANAMNESE_ATIVADA=true
  scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
    node --experimental-transform-types "$1" http
  scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
    node --experimental-transform-types "$1" chromium
' bash "$prova"
```

Ao final, execute `supabase stop --no-backup` a partir de `$FFCM_PILHA_DIR` sob a guarda e a trava `pilha`. Remova a rede `ffcm-fatia1-lab` e retire o diretório temporário do ensaio. O runner valida o diretório gravado na etiqueta do contêiner antes de inserir ou revogar qualquer vínculo.

A verificação SQL desta rodada usou `FFCM_BANCO_SEM_PULO=1 FFCM_BANCO_PARALELO=1` e um contêiner de ferramentas exclusivo sem rede, com temporários em disco, como na [prova de autorização anterior](../autorizacao/README.md).

```bash
scripts/local/guarda-local.sh pnpm run verificar:banco \
  scripts/testar-leituras-carteira-redesign-local.sh \
  scripts/testar-financeiro-aprovacao-vinculo-producao-local.sh
```
