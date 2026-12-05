#!/bin/sh
# Uso: scripts/local/prova-cofre-slot.sh [slot]   (padrão: o slot 2)
#
# Prova que o slot sobe com o mesmo cofre do slot 1: pilha descartável no slot (com o pooler),
# migrations acima da referência, agregadora `api` na Edge e servidor local com o cofre pelo pooler
# do slot (`pnpm run pilha servir` com FFCM_PILHA_COFRE=pooler), e GET /api/agenda como a pessoa 1
# da fixture `sessao`. Sai com 0 só se a rota responder 200. Tudo é parado e limpo no fim.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
[ -d "$HOME/.deno/bin" ] && PATH="$HOME/.deno/bin:$PATH"
export FFCM_PILHA_SLOT="${1:-2}" FFCM_PILHA_SUPAVISOR=1 FFCM_PROVA_EDGE_FUNCAO=api
# shellcheck disable=SC2016
exec scripts/local/pilha.sh rodar sessao -- sh -c '
  set -eu
  scripts/local/pilha-edge-local.sh migrar
  FFCM_PILHA_COFRE=pooler scripts/local/pilha.sh servir api FFCM_AUTH_ATIVADO=true >"$TMPDIR/servir.log" 2>&1 &
  for _ in $(seq 1 60); do
    grep -q "servidor-local:" "$TMPDIR/servir.log" && break
    sleep 1
  done
  grep -q "servidor-local:" "$TMPDIR/servir.log" || { tail -20 "$TMPDIR/servir.log"; exit 1; }
  eval "$(scripts/local/pilha-edge-local.sh ambiente)"
  node --experimental-transform-types --no-warnings scripts/local/prova-cofre-slot.ts
'
