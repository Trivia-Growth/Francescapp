#!/bin/sh
# Uso: scripts/local/pilha.sh subir <lote>      pilha + esquema de produção + fixture (pnpm run pilha subir <lote>)
#      scripts/local/pilha.sh resetar <lote>    volta a fixture ao estado inicial, < 1 s
#      scripts/local/pilha.sh provar <lote>     paridade Netlify × Edge do lote
#      scripts/local/pilha.sh estado            quem é o dono, desde quando, o que está de pé
#      scripts/local/pilha.sh parar
#
# A pilha Supabase local é UMA por projeto na VM (project_id ffcmapp) e persistente. O trabalho
# pesado é de scripts/local/pilha-edge-local.sh; aqui ficam o dono e a trava: quem sobe registra
# worktree, lote e hora em $FFCM_PILHA_DONO, e outro worktree não reseta nem derruba a pilha
# sem FFCM_PILHA_FORCAR=1 (combinado antes com o dono). As operações que mudam a pilha rodam sob
# a trava ffcm-pilha.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
dono_arquivo=${FFCM_PILHA_DONO:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha.dono}
modo=${1:?modo: subir|resetar|provar|estado|parar}
shift

de_pe() { docker ps --format '{{.Names}}' | grep -qx supabase_db_ffcmapp; }

exigir_dono() {
  [ -f "$dono_arquivo" ] && de_pe || return 0
  dono=$(sed -n 's/^worktree=//p' "$dono_arquivo")
  [ "$dono" = "$raiz" ] || [ "${FFCM_PILHA_FORCAR:-}" = 1 ] || {
    echo "pilha: em uso por $dono ($(sed -n 's/^desde=//p' "$dono_arquivo"), lote $(sed -n 's/^lote=//p' "$dono_arquivo"))." >&2
    echo "pilha: combine com o dono; FFCM_PILHA_FORCAR=1 assume a pilha." >&2
    exit 75
  }
}

registrar() {
  printf 'worktree=%s\nlote=%s\ndesde=%s\n' "$raiz" "$1" "$(date -Iseconds)" >"$dono_arquivo"
}

case "$modo" in
  subir)
    lote=${1:?lote}
    exigir_dono
    "$local_dir/com-trava.sh" pilha "$local_dir/guarda-local.sh" "$local_dir/pilha-edge-local.sh" subir "$lote"
    registrar "$lote"
    ;;
  resetar)
    lote=${1:?lote}
    exigir_dono
    "$local_dir/com-trava.sh" pilha "$local_dir/pilha-edge-local.sh" fixture "$lote"
    ;;
  provar)
    lote=${1:?lote}
    eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
    exec "$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings \
      "$raiz/scripts/prova-paridade-edge-local.ts" "$raiz/scripts/paridade-edge/$lote.ts" "${2:-vigente}"
    ;;
  estado)
    if [ -f "$dono_arquivo" ]; then cat "$dono_arquivo"; else echo "pilha: sem dono registrado."; fi
    docker ps --format '{{.Names}}\t{{.Status}}' | grep '_ffcmapp' || echo "pilha: nada de pé."
    ;;
  parar)
    exigir_dono
    "$local_dir/com-trava.sh" pilha "$local_dir/pilha-edge-local.sh" parar
    rm -f -- "$dono_arquivo"
    ;;
  *) echo "pilha: modo inválido: $modo" >&2; exit 64 ;;
esac
