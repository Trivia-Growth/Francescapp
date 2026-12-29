#!/bin/sh
set -eu
if [ "$#" = 1 ] && [ "$1" = --version ]; then exec "$FFCM_AGENDA_SUPABASE" "$@"; fi
test "${FFCM_AGENDA_ADMISSAO:-}" = 1
test "$FFCM_PILHA_DIR" = "$TMPDIR/pilha"
case "$FFCM_PILHA_PROJETO" in ffcmapp-*-s3) ;; *) exit 77 ;; esac
case "$1" in start|status) ;; *) exit 77 ;; esac
export SUPABASE_WORKDIR="$FFCM_PILHA_DIR" SUPABASE_PROJECT_ID="$FFCM_PILHA_PROJETO"
export SUPABASE_NETWORK_ID="supabase_network_$FFCM_PILHA_PROJETO"
exec "$FFCM_AGENDA_SUPABASE" --workdir "$FFCM_PILHA_DIR" "$@"
