#!/bin/sh
# Prova J9 em Auth, Deno, PostgREST e Vault locais. As capturas vão ao diretório informado.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
guarda="$raiz/scripts/local/guarda-local.sh"
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec scripts/local/com-trava.sh pilha "$guarda" "$0" "$@"
fi
mkdir -p "${1:?Diretório das capturas}"
FFCM_J9_CAPTURAS=$(CDPATH= cd -- "$1" && pwd)
export FFCM_J9_CAPTURAS
log=$(mktemp -d)
servidor=
limpar() {
  resultado=$?
  if [ -n "$servidor" ]; then kill "$servidor" 2>/dev/null || :; wait "$servidor" 2>/dev/null || :; fi
  dono="${FFCM_PILHA_DONO:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha.dono}"
  if grep -Fxq "worktree=$raiz" "$dono" 2>/dev/null; then
    pnpm run pilha parar >>"$log/pilha.log" 2>&1 || resultado=1
  fi
  echo "J9 conectada: logs em $log"
  exit "$resultado"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

pnpm run build:web >"$log/build.log" 2>&1
FFCM_PILHA_SUPAVISOR=1 pnpm run pilha subir plano >"$log/pilha.log" 2>&1
scripts/local/pilha-edge-local.sh migrar >"$log/migrations.log" 2>&1
eval "$(scripts/local/pilha-edge-local.sh ambiente)"

for tentativa in $(seq 1 90); do
  estado=$(curl -s -o /dev/null -w "%{http_code}" -H "apikey: $FFCM_SUPABASE_ANON_KEY" \
    "$FFCM_SUPABASE_URL/rest/v1/" || :)
  case "$estado" in 000 | 503) sleep 1 ;; *) break ;; esac
done

scripts/local/pilha.sh servir api \
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev \
  FFCM_VAULT_DB_CA='' FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
  FFCM_PACIENTES_ATIVADO=true FFCM_PLANO_ATIVADO=true FFCM_CAMPO_EXTRA_PLANO_ATIVO=true \
  FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true >"$log/servidor.log" 2>&1 &
servidor=$!
for tentativa in $(seq 1 60); do
  grep -q 'servidor-local:' "$log/servidor.log" && break
  kill -0 "$servidor"
  sleep 1
done
"$guarda" node --experimental-transform-types --no-warnings scripts/prova-celular/revisao-plano-conectada.ts
