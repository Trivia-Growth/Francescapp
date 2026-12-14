#!/bin/sh
# Prova HTTP da foto com Edge, Auth, PostgreSQL e Vault da pilha descartável.
set -eu
cd "$(dirname "$0")/../.."
local_dir=scripts/local
if [ -z "${FFCM_PILHA_PROJETO:-}" ]; then
  export FFCM_PILHA_SUPAVISOR=1
  exec "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
    pnpm run pilha rodar plano -- "$0"
fi
"$local_dir/guarda-local.sh" true
"$local_dir/pilha-edge-local.sh" migrar
pnpm run build:web
eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN="http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA"
log=$(mktemp "${TMPDIR:-/tmp}/fotos-perfis-servidor.XXXXXXXX")
servidor=
limpar() {
  estado=$?
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
  fi
  if [ "$estado" != 0 ]; then tail -20 "$log" >&2; fi
  rm -- "$log"
  exit "$estado"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
FFCM_PILHA_COFRE=pooler "$local_dir/pilha.sh" servir api \
  FFCM_EDICAO_PACIENTE_ATIVADA=true FFCM_PACIENTES_ATIVADO=true FFCM_AUTH_ATIVADO=true \
  >"$log" 2>&1 9>&- &
servidor=$!
for tentativa in $(seq 1 90); do
  kill -0 "$servidor"
  if grep -q 'servidor-local:' "$log" && curl -fsS -o /dev/null "$FFCM_APP_ORIGIN/"; then break; fi
  sleep 1
done
grep -q 'servidor-local:' "$log"
"$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings scripts/e2e-conectado/fotos-perfis.mjs
