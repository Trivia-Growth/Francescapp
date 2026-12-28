#!/bin/sh
# Delegação exclusiva para este ensaio. A baixa não procura nem sinaliza quem escuta a porta.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
case "$1" in
  subir|ambiente) exec "$raiz/scripts/local/pilha-edge-local.sh" "$@" ;;
  parar)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    test "${FFCM_PILHA_SLOT:-}" = 3
    test "${FFCM_PILHA_FORCAR:-}" = 0
    case "${FFCM_PILHA_PROJETO:-}" in ffcmapp-*-s3) ;; *) exit 75 ;; esac
    test "$FFCM_PILHA_DIR" = "$TMPDIR/pilha"
    config="$FFCM_PILHA_DIR/supabase/config.toml"
    test -f "$config"
    grep -Fxq "project_id = \"$FFCM_PILHA_PROJETO\"" "$config"
    cd "$FFCM_PILHA_DIR"
    exec "$raiz/scripts/local/guarda-local.sh" supabase stop --project-id "$FFCM_PILHA_PROJETO" --no-backup
    ;;
  *) exit 64 ;;
esac
