#!/bin/sh
# Item 32 (R3-1) · prova conectada da renovação na sessão familiar DEDICADA (/api/auth/familiar),
# contra a Edge `auth` real e o GoTrue real, na pilha DESCARTÁVEL com ES256:
#   FFCM_PILHA_ES256=1 FFCM_PILHA_JWT_EXPIRY=175 FFCM_PILHA_SUPAVISOR=1 \
#     pnpm run pilha rodar sessao -- scripts/e2e-conectado/renovacao-familiar.sh
# Conta fictícia da fixture do lote 7 (familia-lote7@example.test). Nada remoto.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
: "${FFCM_PILHA_PROJETO:?rode dentro de pnpm run pilha rodar sessao -- ...}"
local=scripts/local
"$local/pilha-edge-local.sh" migrar
docker exec -i "supabase_db_$FFCM_PILHA_PROJETO" psql -X -q -U supabase_admin -d postgres \
  -v ON_ERROR_STOP=1 < scripts/paridade-edge/identidade.sql
eval "$("$local/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN=https://localhost:5173
porta=${FFCM_PROVA_EDGE_BASE##*:}
trap 'pid=$(ss -Hltpn "sport = :$porta" | grep -o "pid=[0-9]*" | cut -d= -f2); [ -z "$pid" ] || kill $pid' EXIT
"$local/pilha-edge-local.sh" servir auth FFCM_APP_ORIGIN="$FFCM_APP_ORIGIN" FFCM_AUTH_ATIVADO=true \
  FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_TOKEN_LOCAL=true >/dev/null
node --experimental-transform-types --no-warnings scripts/e2e-conectado/renovacao-familiar.mjs
