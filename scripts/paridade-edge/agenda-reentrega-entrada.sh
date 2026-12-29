#!/bin/bash
set -euo pipefail
umask 077
runtime=$1 dir=$2 modo=$3 recibo=$4 digest=$5
[[ "$recibo" =~ ^/[a-zA-Z0-9_./-]+$ ]]
uid=$(/usr/bin/id -u)
test -d "$runtime" && test ! -L "$runtime"
test "$(/usr/bin/stat -c %u "$runtime")" = "$uid"
test "$(/usr/bin/realpath -e -- "$recibo")" = "$recibo"
test "$(/usr/bin/stat -c '%a:%u' -- "$recibo")" = "700:$uid"
[[ "$digest" =~ ^[a-f0-9]{64}$ ]]
test -f "$recibo/atestacao.json" && test ! -L "$recibo/atestacao.json"
test "$(/usr/bin/stat -c '%a:%u' -- "$recibo/atestacao.json")" = "600:$uid"
test "$(/usr/bin/sha256sum -- "$recibo/atestacao.json" | /usr/bin/cut -d ' ' -f 1)" = "$digest"
perfil=$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("perfil", "reentrega-isolada"))' "$recibo/atestacao.json")
case "$modo:$perfil" in
  bootstrap:bootstrap-local|retomar-baixa:bootstrap-local)
    socket="$runtime/docker.sock"
    ;;
  executar:reentrega-isolada|retomar-baixa:reentrega-isolada|bootstrap-isolado:bootstrap-isolado|bootstrap-cancelamento:bootstrap-isolado|retomar-baixa:bootstrap-isolado)
    private="$runtime/agenda-isolada"
    test -d "$private" && test ! -L "$private" || exit 77
    test "$(/usr/bin/stat -c '%a:%u' "$private")" = "700:$uid"
    socket="$private/docker.sock"
    ;;
  *) echo 'agenda: perfil do manifesto incompatível com o comando' >&2; exit 77 ;;
esac
if ! { test -S "$socket" && test ! -L "$socket"; }; then
  echo 'agenda: falta o socket rootless do perfil' >&2
  exit 77
fi
test "$(/usr/bin/stat -c %u "$socket")" = "$uid"
export FFCM_AGENDA_PERFIL="$perfil" FFCM_AGENDA_MODO="$modo"
casa=$(/usr/bin/getent passwd "$uid" | /usr/bin/cut -d : -f 6)
case "$casa" in /*) ;; *) exit 77 ;; esac
export XDG_RUNTIME_DIR="$runtime" HOME="$recibo/home" DOCKER_HOST="unix://$socket"
export DOCKER_CONFIG="$recibo/docker-vazio" FFCM_AGENDA_NODE="$casa/.npm/_npx/52027bd8fc0022aa/node_modules/node/bin/node"
export FFCM_AGENDA_DENO="$casa/.deno/bin/deno" FFCM_AGENDA_SUPABASE="$casa/.local/bin/supabase"
export FFCM_AGENDA_DOCKER=/usr/bin/docker FFCM_AGENDA_MANIFESTO_SHA="$digest"
export FFCM_AGENDA_SOCKET="$socket" FFCM_AGENDA_SOCKET_ID
FFCM_AGENDA_SOCKET_ID=$(/usr/bin/stat -c '%d:%i' -- "$socket")
node_esperado=$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["binarios"]["node"])' "$recibo/atestacao.json")
[[ "$node_esperado" =~ ^[0-9a-f]{64}$ ]]
test "$(/usr/bin/sha256sum -- "$FFCM_AGENDA_NODE" | /usr/bin/cut -d ' ' -f 1)" = "$node_esperado"
export FFCM_AGENDA_REENTREGA_RECIBO="$recibo" FFCM_AGENDA_ADMISSAO=1
export XDG_CONFIG_HOME="$HOME/.config" XDG_CACHE_HOME="$HOME/.cache"
for pasta in "$HOME" "$DOCKER_CONFIG" "$recibo/bin"; do
  if [ "$modo" != retomar-baixa ]; then /usr/bin/mkdir -- "$pasta"; fi
  test -d "$pasta" && test ! -L "$pasta"
done
test -z "$(/usr/bin/ls -A -- "$DOCKER_CONFIG")"
for ferramenta in docker supabase; do
  destino="$dir/agenda-reentrega-$ferramenta.sh"
  if [ "$modo" != retomar-baixa ]; then /usr/bin/ln -s -- "$destino" "$recibo/bin/$ferramenta"; fi
  test "$(/usr/bin/readlink -- "$recibo/bin/$ferramenta")" = "$destino"
done
export PATH="$recibo/bin:/usr/bin:/bin"
cd -- "$dir/../.."
exec /bin/bash "$dir/agenda-reentrega-runner.sh" "$modo" "$recibo"
