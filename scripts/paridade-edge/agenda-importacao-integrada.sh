#!/bin/sh
set -eu
[ -n "${FFCM_PILHA_PROJETO:-}" ] && [ -n "${FFCM_PILHA_DIR:-}" ] || {
  echo 'Use a pilha local descartável para esta prova.' >&2
  exit 75
}
scripts/local/pilha-edge-local.sh migrar >/dev/null
scripts/local/pilha-edge-local.sh cofre >/dev/null
exec node --experimental-transform-types --no-warnings scripts/paridade-edge/agenda-importacao-integrada.ts
