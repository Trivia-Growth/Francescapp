#!/bin/sh
set -eu
test "${FFCM_AGENDA_ADMISSAO:-}" = 1
test "$(/usr/bin/stat -c '%d:%i' -- "$FFCM_AGENDA_SOCKET")" = "$FFCM_AGENDA_SOCKET_ID"
unset DOCKER_CONTEXT DOCKER_TLS DOCKER_TLS_VERIFY DOCKER_CERT_PATH
case "$1:${2:-}" in
  create:*|run:*|container:create|container:run)
    dir=$(CDPATH= cd -- "$(/usr/bin/dirname -- "$(/usr/bin/readlink -f -- "$0")")" && pwd -P)
    exec "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-docker.mjs" "$@"
    ;;
  ps:*|inspect:*|exec:*|cp:*|logs:*|start:*|stop:*|rm:*|wait:*|version:*|info:*|--version:*|--help:*|\
  network:ls|network:inspect|network:create|network:rm|volume:ls|volume:inspect|volume:create|volume:rm|\
  container:ls|container:inspect|container:rm|container:start|container:stop|image:ls|image:inspect)
    exec "$FFCM_AGENDA_DOCKER" --config "$DOCKER_CONFIG" --host "unix://$FFCM_AGENDA_SOCKET" "$@"
    ;;
  *) echo 'agenda: operação Docker fora do ensaio offline' >&2; exit 77 ;;
esac
