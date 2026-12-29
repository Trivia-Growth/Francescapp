#!/bin/sh
set -eu
test "${FFCM_AGENDA_ADMISSAO:-}" = 1
test "$(/usr/bin/stat -c '%d:%i' -- "$FFCM_AGENDA_SOCKET")" = "$FFCM_AGENDA_SOCKET_ID"
unset DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH
case "$1:${2:-}" in
  create:*|run:*|container:create|container:run|exec:*|cp:*|start:*|stop:*|rm:*|\
  network:create|network:rm|volume:create|volume:rm|container:rm|container:start|container:stop)
    dir=$(CDPATH= cd -- "$(/usr/bin/dirname -- "$(/usr/bin/readlink -f -- "$0")")" && pwd -P)
    exec /usr/bin/flock -x -w 10 -E 75 "$FFCM_AGENDA_REENTREGA_RECIBO/docker-pedidos.lock" \
      "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-docker.mjs" "$@"
    ;;
  ps:*|inspect:*|logs:*|wait:*|version:*|info:*|--version:*|--help:*|\
  network:ls|network:inspect|volume:ls|volume:inspect|container:ls|container:inspect|image:ls|image:inspect)
    exec /usr/bin/timeout --kill-after=2s 12s "$FFCM_AGENDA_DOCKER" \
      --config "$DOCKER_CONFIG" --host "unix://$FFCM_AGENDA_SOCKET" "$@"
    ;;
  *) echo 'agenda: operação Docker fora do ensaio offline' >&2; exit 77 ;;
esac
