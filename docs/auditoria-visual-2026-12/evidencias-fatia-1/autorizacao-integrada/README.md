# Autorização da fatia 1 com Chromium e backend local

O build exercitado foi `d7ba4eef0677215a3537298096b1968c98a19546` do #150. Ele inclui o servidor do #162 em `d781cef` e a migration `20261202170000`. O ensaio complementa a matriz Chromium de respostas interceptadas e a [prova HTTP anterior](../autorizacao/README.md). [PR #150](https://github.com/Trivia-Growth/Francescapp/pull/150) · [PR #162](https://github.com/Trivia-Growth/Francescapp/pull/162)

## Resultados

| Prova | Resultado |
| --- | --- |
| SQL focal do #162 | `verificar:banco scripts/testar-leituras-carteira-redesign-local.sh` saiu com código 0 em `204906f`. Uma suíte aprovada em 17 s, nenhuma falha esperada e seis migrations de 02/12 aplicadas no ensaio do esquema. O diff de `netlify/` e `supabase/` até o build exercitado é vazio. A suíte usa claims, Auth e atestados de fixture e verifica RPCs, RLS, grants, perfis, paginação e revogação no PostgreSQL. |
| HTTP com login interno | Profissional: a lista com limite 1 tinha cursor e o filtro de pendências abertas retornou zero linhas. O resumo retornou 27, com os campos administrativos nulos. Vínculo fora da página respondeu 200 e vínculo alheio respondeu 403. Após revogar o vínculo no banco, o mesmo cookie e a mesma sessão receberam sessão 200, resumo 26 e vínculo 403 `sem_permissao` sem `dados`. Família gerenciada: carteira familiar 200 com dois casos e negativas 403 na lista, no resumo e no vínculo da equipe. |
| Chromium, Profissional | O formulário interno abriu uma sessão local. Seu dia e Casos mostraram 27, com 25 linhas na primeira página e zero depois de filtrar pendências abertas. A ficha abriu pela segunda página. A revalidação positiva chamou a rota mínima e recebeu 200. Após revogar um único vínculo por SQL, a revalidação enviou o mesmo cookie e a sessão respondeu 200 com o mesmo identificador. O vínculo respondeu 403, a ficha foi ocultada, o aviso exibiu “Não foi possível confirmar acesso à ficha. Confira a lista.” e Casos passou a 26. A consulta direta a partir do mesmo contexto Chromium voltou a responder 403 sem dados. |
| Chromium 159.0.8154.6, Família de acesso dedicado | O formulário familiar foi exposto no DOM somente durante o teste. O login familiar real e a recarga mostraram os dois casos vinculados. Só houve chamadas a `/api/auth/familiar`, `/api/familiar/sessao` e `/api/familiar/pacientes`. Nenhum indicador de equipe foi exibido. |
| Chromium 159.0.8154.6, Família gerenciada | O formulário interno abriu sessão e a carteira familiar exibiu apenas seus dois casos. Na primeira entrada consumiu apenas autenticação, sessão e a carteira familiar. Na recarga, o Chromium iniciou dois `GET /api/pacientes` antes de reconhecer o perfil. Ambos foram registrados como falha ou cancelamento pelo navegador, sem resposta observada. A carteira familiar voltou com 200 e nenhum indicador de equipe apareceu. O runner encerrou com código 1 pela asserção de zero rotas de equipe. |

O caminho de recarga em `web/main.ts` antecipa a lista geral e a filtrada enquanto a sessão ainda é presumida. Para uma família gerenciada, o modo salvo é `interno`. O perfil familiar só fica conhecido após a confirmação da sessão. O #162 recusou os acessos diretos em HTTP. As duas tentativas antecipadas são um achado de consumo do cliente.

## Escopo

Chromium executa o build real. O processo `scripts/local/servidor-local.ts` serve esse build e despacha para os handlers reais de Auth e pacientes da Netlify. GoTrue, PostgREST, Vault e PostgreSQL estão em Docker na mesma máquina. Login, cookies, parâmetros, auditoria e autorização exercitados por esses handlers são reais no laboratório. A revogação altera uma única linha da fixture por SQL, operação distinta da ação de revogar na interface administrativa. A prova dispara `visibilitychange` em uma página visível para acionar deterministicamente a lógica real de retorno à aba. O estado neutro durante a verificação foi conferido antes da resposta HTTP. O Chromium local manteve ambas as páginas visíveis no ensaio de troca de janela automatizada.

O esquema vem do snapshot versionado sem dados. Os nomes, endereços `example.test`, casos e vínculos são sintéticos. Senhas e chaves de cifra são geradas localmente. A guarda, os endereços de loopback, o bloqueio de navegação externa no Chromium e os interceptadores locais de integrações do repositório impedem chamadas a serviços reais. O servidor em processo substitui a infraestrutura publicada da Netlify. OAuth Google, o transporte Edge, provedores externos e a matriz completa de ativação ficam fora deste ensaio.

## Reprodução

Use um checkout separado do SHA indicado com esta pasta de evidência, a versão de pnpm do lockfile, Chromium do Playwright e as imagens Supabase em cache. A execução registrada usou Node 24.22.3 e pnpm 9.15.9, com o aviso de versão do Node esperado pelo projeto. Execute da raiz do checkout. O diretório temporário fica em disco (ext4 no ensaio), com acesso privado.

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
    scripts/local/guarda-local.sh docker exec -i supabase_db_ffcmfatia1lab \
      psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
      < "$migration" >> "$TMPDIR/migrations.log" 2>&1
  done
  scripts/local/guarda-local.sh docker exec supabase_db_ffcmfatia1lab \
    psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload schema'"
)
```

Verifique que as seis migrations passaram antes de carregar a fixture. Use uma casca limpa para importar somente o ambiente dessa pilha. A execução HTTP e a de Chromium criam contas e vínculos sintéticos próprios dentro da mesma pilha. Os arquivos temporários ficam no disco e o runner imprime somente marcos, status e contagens.

```bash
prova=docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/prova-conectada.mjs
env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" \
  TMPDIR="$TMPDIR" FFCM_PILHA_DIR="$FFCM_PILHA_DIR" \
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
