#!/bin/sh
set -eu
[ -n "${FFCM_PILHA_PROJETO:-}" ] && [ -n "${FFCM_PILHA_DIR:-}" ] || {
  echo 'Use a pilha local descartável para esta prova.' >&2
  exit 75
}
case "${1:-edge}" in
  edge) unset FFCM_PROVA_EDGE_FUNCAO ;;
  chromium)
    test "${FFCM_TRAVA_DETIDA_TESTES:-}" = 1 || {
      echo 'Reserve uma vaga de testes antes da prova Chromium.' >&2
      exit 75
    }
    test -f web/dist/index.html || { echo 'Falta o build web do candidato.' >&2; exit 69; }
    export FFCM_PROVA_EDGE_FUNCAO=api
    ;;
  *) echo 'Use edge ou chromium.' >&2; exit 64 ;;
esac
scripts/local/pilha-edge-local.sh migrar >/dev/null
scripts/local/pilha-edge-local.sh cofre >/dev/null
eval "$(scripts/local/pilha-edge-local.sh ambiente)"
exec node --experimental-transform-types --no-warnings scripts/paridade-edge/agenda-importacao-integrada.ts "${1:-edge}"
