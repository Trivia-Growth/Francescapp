#!/bin/busybox sh
# Fronteira estática da ponte profissional. Invocar pelo shebang, com caminho absoluto.
set -eu
recusar() { echo "agenda: $1" >&2; exit 77; }
nl='
'
for prefixo in LD_ DOCKER_ SUPABASE_; do
  case "$(export -p)" in
    "export $prefixo"*|*"$nl""export $prefixo"*) recusar "Ambiente $prefixo herdado recusado." ;;
  esac
done
[ "$#" = 3 ] || exit 64
case "$1" in executar|bootstrap|bootstrap-isolado|bootstrap-cancelamento|retomar-baixa) ;; *) exit 64 ;; esac
case "$0" in /*) ;; *) recusar 'Usar o caminho absoluto do lançador.' ;; esac
dir=$(CDPATH= cd -- "$(/bin/busybox dirname -- "$0")" && pwd -P)
uid=$(/bin/busybox id -u)
runtime=/run/user/$uid
[ "$uid" != 0 ] && [ "${XDG_RUNTIME_DIR-$runtime}" = "$runtime" ] || recusar 'Diretório de travas incompatível.'
exec /bin/busybox env -i PATH=/usr/bin:/bin LC_ALL=C.UTF-8 TZ=UTC NODE_DISABLE_COMPILE_CACHE=1 \
  GIT_NO_REPLACE_OBJECTS=1 GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 \
  /bin/bash "$dir/agenda-reentrega-entrada.sh" "$runtime" "$dir" "$@"
