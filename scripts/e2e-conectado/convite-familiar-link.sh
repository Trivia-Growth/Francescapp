#!/bin/sh
# Prova conectada do convite da família por link copiável (sem e-mail): HTTP e tela.
# FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar convite-link -- scripts/e2e-conectado/convite-familiar-link.sh
# Qualquer slot. Não sobe caixa de e-mail: o link é a única entrega.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
[ -n "${FFCM_PILHA_SLOT:-}" ] && [ -n "${FFCM_PILHA_PROJETO:-}" ] && [ -n "${FFCM_PILHA_DIR:-}" ] || {
  echo 'Esta prova exige uma pilha descartável (pnpm run pilha rodar).' >&2
  exit 64
}
desloc=$(( (FFCM_PILHA_SLOT - 1) * 20 ))
local=scripts/local
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
export FFCM_SUPABASE_AUTH_SECRET_KEY="${FFCM_PROVA_SERVICE_ROLE_KEY:?chave local ausente}"
export FFCM_E2E_AUTH_PORTA=$((55429 + desloc))
export FFCM_APP_ORIGIN="http://localhost:${FFCM_SERVIDOR_LOCAL_PORTA:?porta do servidor local}"
pnpm run -s build:web
log=$(mktemp)
log_auth=$(mktemp)
servidor=
auth_subiu=
limpar() {
  status=$?
  [ -z "$servidor" ] || kill "$servidor" 2>/dev/null || :
  if [ "$status" != 0 ]; then
    tail -n 25 "$log" >&2
    tail -n 15 "$log_auth" >&2
  fi
  [ -z "$auth_subiu" ] || FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" parar >/dev/null 2>&1 || :
  rm -f -- "$log" "$log_auth"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true
export FFCM_CONVITE_FAMILIAR_ATIVO=true FFCM_CONVITE_FAMILIAR_LINK_ATIVO=true
export FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_EQUIPE_ATIVA=true FFCM_ACESSOS_ATIVADOS=true
FFCM_PILHA_COFRE=pooler "$local/pilha.sh" servir api >"$log" 2>&1 9>&- &
servidor=$!
auth_subiu=sim
FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" servir auth \
  "FFCM_APP_ORIGIN=$FFCM_APP_ORIGIN" FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=$((55425 + desloc)) \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= >"$log_auth" 2>&1
for _ in $(seq 1 60); do
  grep -q 'servidor-local:' "$log" && break
  kill -0 "$servidor" 2>/dev/null || exit 1
  sleep 1
done
grep -q 'servidor-local:' "$log"
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/convite-familiar-link.mjs
