#!/bin/sh
# Uso: scripts/local/com-trava.sh <recurso> <comando> [argumentos...]
#
# Serializa o uso de um recurso pesado da VM compartilhada entre workers (uma trava por
# recurso, não uma global: ffcm-banco, ffcm-playwright...) e roda o comando com prioridade
# baixa de CPU e disco. Espera até FFCM_TRAVA_ESPERA segundos (padrão 900); se o recurso
# continuar ocupado, sai com 75 (EX_TEMPFAIL) sem rodar nada.
set -eu
if [ "$#" -lt 2 ]; then
  echo "uso: $0 <recurso> <comando> [argumentos...]" >&2
  exit 64
fi
recurso=$1
shift
case "$recurso" in
  *[!a-z0-9-]* | '') echo "com-trava: recurso inválido: $recurso" >&2; exit 64 ;;
esac
command -v flock >/dev/null 2>&1 || { echo "com-trava: flock indisponível" >&2; exit 69; }
trava="${XDG_RUNTIME_DIR:-/tmp}/ffcm-$recurso.lock"
# O descritor 9 fica aberto no comando executado: a trava dura até ele terminar.
exec 9>>"$trava"
if ! flock -w "${FFCM_TRAVA_ESPERA:-900}" 9; then
  echo "com-trava: OCUPADO: outro worker usa ffcm-$recurso ($trava)" >&2
  exit 75
fi
if command -v ionice >/dev/null 2>&1; then
  exec nice -n 10 ionice -c3 "$@"
fi
exec nice -n 10 "$@"
