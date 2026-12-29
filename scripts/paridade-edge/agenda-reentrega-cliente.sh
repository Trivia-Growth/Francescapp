#!/bin/bash
# O exec conserva o PID, o início e o cgroup atestados antes de entregar o argv ao Docker.
set -euo pipefail
umask 077
recibo=$1 pedido=$2
shift 2
[[ "$pedido" =~ ^[a-f0-9-]{36}$ ]]
arquivo="$recibo/docker-$pedido.cliente"
test -f "$recibo/docker-$pedido.pendente"
inicio=$(/usr/bin/awk '{ sub(/^.*\) /, ""); print $20 }' "/proc/$$/stat")
cgroup=$(/usr/bin/sed -n 's/^0:://p' "/proc/$$/cgroup")
[[ "$inicio" =~ ^[0-9]+$ ]] && [[ "$cgroup" = /* ]]
(set -C; printf 'pedido=%s\npid=%s\ninicio=%s\ncgroup=%s\n' "$pedido" "$$" "$inicio" "$cgroup" > "$arquivo.tmp")
/usr/bin/mv -T -- "$arquivo.tmp" "$arquivo"
exec "$@"
