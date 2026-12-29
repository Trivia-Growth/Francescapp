#!/bin/sh
# [TESTE] Executar somente na janela autorizada da 4.2, com o build web do candidato disponível.
set -eu
umask 077
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)
cd "$raiz"
local_dir=scripts/local
prova=scripts/e2e-conectado/cadastro-relato-portal-visual
[ "${FFCM_PILHA_SLOT:-}" = 3 ] || {
  echo 'Informe FFCM_PILHA_SLOT=3 para a janela autorizada.' >&2
  exit 64
}

if [ "${1:-}" != --dentro-do-slot ]; then
  case "$#:${1:-}" in
    0:) modo=completo ;;
    1:--somente-portal) modo=portal ;;
    1:--somente-convite) modo=convite ;;
    *) exit 64 ;;
  esac
  [ -s web/dist/index.html ] || { echo 'Execute pnpm run build:web antes da prova.' >&2; exit 66; }
  [ -z "${DOCKER_HOST:-}" ] && [ -z "${DOCKER_CONTEXT:-}" ] || exit 77
  mkdir -p test-results
  evidencias=$(mktemp -d "$PWD/test-results/portal-146-visual.XXXXXXXX")
  git rev-parse HEAD >"$evidencias/sha.txt"
  git status --porcelain >"$evidencias/checkout.txt"
  printf '%s\n' "$modo" >"$evidencias/modo.txt"
  find web/dist -type f -print0 | sort -z | xargs -0 sha256sum >"$evidencias/build.txt"
  printf 'Evidências em %s\n' "$evidencias"
  # A lista fechada exclui opções de debug/tracing, proxies e overrides da pilha.
  # HOME, PATH e XDG_RUNTIME_DIR permitem Node/Deno e o Docker rootless local.
  exec env -i HOME="$HOME" PATH="$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp}" LANG=C.UTF-8 \
    FFCM_PORTAL_VISUAL_EVIDENCIAS="$evidencias" FFCM_PORTAL_VISUAL_MODO="$modo" \
    FFCM_PILHA_SLOT=3 FFCM_PILHA_FORCAR=0 \
    FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_ES256=0 FFCM_TRAVA_ESPERA=0 \
    FFCM_INTEGRACOES_STUB=0 FFCM_INTEGRACOES_REAIS_LOCAL=0 DENO_NO_UPDATE_CHECK=1 \
    "$local_dir/com-trava.sh" banco sh -c '
    case "$(docker context inspect --format "{{.Endpoints.docker.Host}}")" in
      unix:///*) ;; *) exit 77 ;;
    esac
    # O shell exterior conserva ffcm-banco enquanto pilha.sh usa o descritor de slot.
    scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
      pnpm run pilha rodar sessao --baixa-por-posse -- "$1" --dentro-do-slot || exit $?
  ' sh "$prova.sh"
fi

[ "$#" = 1 ] || exit 64
case "${FFCM_PORTAL_VISUAL_MODO:-}" in completo | portal | convite) ;; *) exit 64 ;; esac
unset DEBUG DEBUG_COLORS DEBUG_DEPTH DEBUG_SHOW_HIDDEN NODE_DEBUG NODE_DEBUG_NATIVE NODE_OPTIONS NODE_PATH PWDEBUG
"$local_dir/guarda-local.sh" true
[ "${FFCM_TRAVA_DETIDA_BANCO:-}" = 1 ] && [ "${FFCM_TRAVA_DETIDA_TESTES:-}" = 1 ] &&
  [ "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1 ] || exit 77
case "${FFCM_PILHA_PROJETO:-}" in ffcmapp-*-s3) ;; *) exit 77 ;; esac
case "${FFCM_PILHA_DIR:-}" in "$HOME"/.cache/ffcm-tmp/*/rodar.*/pilha) ;; *) exit 77 ;; esac
[ "$FFCM_PILHA_DIR" = "${TMPDIR:?TMPDIR exclusivo da rodada}/pilha" ] || exit 77
case "${FFCM_PORTAL_VISUAL_EVIDENCIAS:-}" in "$PWD"/test-results/portal-146-visual.*) ;; *) exit 77 ;; esac
banco="supabase_db_$FFCM_PILHA_PROJETO"
[ "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$banco")" = "$FFCM_PILHA_DIR" ] || exit 77
[ -z "$(ss -Hltn '( sport = :55466 or sport = :55467 or sport = :55469 or sport = :55470 )')" ] || exit 75
sha256sum --check --status "$FFCM_PORTAL_VISUAL_EVIDENCIAS/build.txt" || exit 66
sentinela="$FFCM_PILHA_DIR/portal-146-visual"
[ ! -e "$sentinela" ] || exit 75
: >"$sentinela"

"$local_dir/pilha-edge-local.sh" migrar
eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
[ "$FFCM_SUPABASE_URL" = 'http://127.0.0.1:55461' ] && [ "$FFCM_SERVIDOR_LOCAL_PORTA" = 55467 ] || exit 77
export FFCM_APP_ORIGIN='http://localhost:55467'
export FFCM_AUTH_ATIVADO=true FFCM_TOKEN_LOCAL=false
export FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true
export FFCM_ANAMNESE_ATIVADA=true FFCM_PRE_ANAMNESE_ATIVADA=true FFCM_CADASTRO_RELATO_PORTAL_ATIVADO=true
export FFCM_INTEGRACOES_SIMULADAS=1

processos=
inicio_de() { awk '{print $22}' "/proc/$1/stat" 2>/dev/null; }
encerrar() {
  for processo in $processos; do
    pid=${processo%%:*}
    if [ "$(inicio_de "$pid")" = "${processo#*:}" ]; then
      kill "$pid" 2>/dev/null || :
      wait "$pid" 2>/dev/null || :
    fi
  done
}
trap encerrar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

iniciar() {
  porta=$1
  log=$2
  shift 2
  "$local_dir/guarda-local.sh" "$@" >"$FFCM_PILHA_DIR/$log" 2>&1 8>&- &
  pid=$!
  inicio=$(inicio_de "$pid")
  [ -n "$inicio" ] || exit 69
  processos="$pid:$inicio $processos"
  segundos=0
  until ss -Hltpn "sport = :$porta" | grep -Fq "pid=$pid,"; do
    if ! kill -0 "$pid" 2>/dev/null || [ "$segundos" -ge 45 ]; then
      printf 'Processo do roteiro não abriu a porta %s.\n' "$porta" >&2
      exit 69
    fi
    segundos=$((segundos + 1))
    sleep 1
  done
}

deno=${DENO:-$HOME/.deno/bin/deno}
# Apenas as funções Edge usam o Supavisor local. O servidor Node atende também
# o detalhe familiar da Netlify e herda do clone o cofre com TLS verificado.
iniciar 55466 portal-api.log env \
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55465 FFCM_VAULT_DB_CA= \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev "$deno" run --frozen --cached-only \
  --allow-net=127.0.0.1,localhost --allow-env --allow-read \
  --config supabase/functions/deno.json supabase/functions/api/index.ts --porta-local 55466
iniciar 55469 portal-auth.log env FFCM_AUTH_FAMILIAR_ATIVADO=true \
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55465 FFCM_VAULT_DB_CA= \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev "$deno" run --frozen --cached-only \
  --allow-net=127.0.0.1,localhost --allow-env --allow-read \
  --config supabase/functions/deno.json supabase/functions/auth/index.ts --porta-local 55469
iniciar 55470 portal-encaminhador.log node --experimental-transform-types --no-warnings "$prova-encaminhador.ts"
# ambiente define a base da Edge única. Aqui o proxy aponta para os dois destinos do roteiro.
iniciar 55467 portal-proxy.log env FFCM_PROVA_EDGE_BASE='http://127.0.0.1:55470' \
  FFCM_CONSULTA_PACIENTE_FAMILIAR=true node --experimental-transform-types --no-warnings \
  scripts/local/servidor-local.ts
curl --fail --silent --show-error --max-time 5 --output /dev/null "$FFCM_APP_ORIGIN/"
printf '%s\n' 'MONTAGEM_VISUAL_PRONTA'
resultado=0
"$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings "$prova.ts" \
  >"$FFCM_PORTAL_VISUAL_EVIDENCIAS/etapas.txt" 2>&1 || resultado=$?
cat "$FFCM_PORTAL_VISUAL_EVIDENCIAS/etapas.txt"
exit "$resultado"
