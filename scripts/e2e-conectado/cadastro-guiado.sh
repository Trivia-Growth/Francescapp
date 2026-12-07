#!/bin/sh
# F2 (item 37). Rode na pilha descartável:
# FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- sh scripts/e2e-conectado/cadastro-guiado.sh
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
: "${FFCM_PILHA_PROJETO:?use pilha rodar plano}"
local=scripts/local
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
pnpm run -s build:web >/dev/null

log=$(mktemp)
servidor=
limpar() {
  status=$?
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
  fi
  if [ "$status" != 0 ]; then
    tail -n 45 "$log" >&2
    for deno in "$FFCM_PILHA_DIR"/deno-*.log; do [ ! -f "$deno" ] || tail -n 30 "$deno" >&2; done
  fi
  rm -f -- "$log"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
FFCM_PROVA_EDGE_FUNCAO=api FFCM_PILHA_COFRE=pooler "$local/pilha.sh" servir api \
  FFCM_AUTH_ATIVADO=true FFCM_PACIENTES_ATIVADO=true FFCM_REDE_CUIDADO_ATIVADA=true \
  FFCM_ANAMNESE_ATIVADA=true FFCM_CONTEXTO_CUIDADO_ATIVADO=true FFCM_SAUDE_ATIVADA=true \
  FFCM_TAREFAS_ATIVADAS=true >"$log" 2>&1 9>&- &
servidor=$!
for _ in $(seq 1 60); do
  grep -q 'servidor-local:' "$log" && break
  kill -0 "$servidor" 2>/dev/null || exit 69
  sleep 1
done
grep -q 'servidor-local:' "$log" || { echo 'cadastro guiado: servidor local não subiu.' >&2; exit 69; }
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/cadastro-guiado.mjs
