#!/bin/sh
# Apenas pilha descartável, Auth/Deno/PostgREST/Vault locais e contas fictícias.
set -eu
cd "$(dirname "$0")/../.."
local_dir=scripts/local
if [ -z "${FFCM_PILHA_PROJETO:-}" ]; then
  export FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler
  exec "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
    "$local_dir/pilha.sh" rodar plano -- "$0"
fi
"$local_dir/guarda-local.sh" true
"$local_dir/pilha-edge-local.sh" migrar
pnpm run build:web
eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
log=$(mktemp "${TMPDIR:-/tmp}/primeiro-plano-local.XXXXXXXX")
servidor=
limpar() {
  estado=$?
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
  fi
  if [ "$estado" != 0 ]; then tail -35 "$log" >&2; fi
  rm -- "$log"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"$local_dir/pilha.sh" servir api FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
  FFCM_PLANO_ATIVADO=true FFCM_APROVAR_OBJETIVO_PLANO_ATIVO=true \
  FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true \
  FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_PACIENTES_ATIVADO=true >"$log" 2>&1 9>&- &
servidor=$!
for tentativa in $(seq 1 90); do
  kill -0 "$servidor"
  grep -q 'servidor-local:' "$log" && break
  sleep 1
done
grep -q 'servidor-local:' "$log"
"$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings \
  scripts/e2e-conectado/primeiro-compartilhamento-plano.ts
