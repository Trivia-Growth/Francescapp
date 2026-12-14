#!/bin/sh
# F2 (item 37). Rode na pilha descartável:
# FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- sh scripts/e2e-conectado/cadastro-guiado.sh
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
: "${FFCM_PILHA_PROJETO:?use pilha rodar plano}"
if [ "${FFCM_PROVA_AVISO_VINCULO:-0}" = 1 ]; then
  : "${TMPDIR:?use pilha rodar plano}"
  case "${TMPDIR##*/}:${FFCM_PILHA_DIR:-}" in
    rodar.*:"$TMPDIR/pilha") ;;
    *) echo 'aviso de vínculo: use pilha rodar plano em um slot descartável.' >&2; exit 64 ;;
  esac
fi
local=scripts/local
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
pnpm run -s build:web >/dev/null

log=$(mktemp)
servidor=
drive=
log_drive=$(mktemp)
limpar() {
  status=$?
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
  fi
  if [ "$status" != 0 ]; then
    tail -n 45 "$log" >&2
    tail -n 25 "$log_drive" >&2
    docker logs "supabase_db_$FFCM_PILHA_PROJETO" 2>&1 | grep 'ERROR:' | tail -12 >&2 || :
    for deno in "$FFCM_PILHA_DIR"/deno-*.log; do [ ! -f "$deno" ] || tail -n 30 "$deno" >&2; done
  fi
  if [ -n "$drive" ]; then
    kill "$drive" 2>/dev/null || :
    wait "$drive" 2>/dev/null || :
  fi
  rm -f -- "$log" "$log_drive"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
node scripts/e2e-conectado/cadastro-guiado-drive.mjs >"$log_drive" 2>&1 9>&- &
drive=$!
for _ in $(seq 1 30); do
  grep -q '^http://127.0.0.1:' "$log_drive" && break
  kill -0 "$drive" 2>/dev/null || exit 69
  sleep 1
done
endereco_drive=$(sed -n 's|^\(http://127\.0\.0\.1:[0-9][0-9]*\)$|\1|p' "$log_drive")
[ -n "$endereco_drive" ] || { echo 'cadastro guiado: Drive fictício não subiu.' >&2; exit 69; }
# As rotas Edge usam o Supavisor do slot. A auditoria ainda é Netlify e seu
# cliente usa o banco direto com a CA local exportada por `ambiente`.
desloc=$(( (FFCM_PILHA_SLOT - 1) * 20 ))
FFCM_SERVIDOR_LOCAL_PORTA=$((55427 + desloc))
FFCM_APP_ORIGIN="http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA"
export FFCM_APP_ORIGIN FFCM_SERVIDOR_LOCAL_PORTA
"$local/pilha-edge-local.sh" servir api \
  "FFCM_APP_ORIGIN=$FFCM_APP_ORIGIN" FFCM_VAULT_DB_HOST=127.0.0.1 "FFCM_VAULT_DB_PORT=$((55425 + desloc))" \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= \
  FFCM_AUTH_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_PACIENTES_ATIVADO=true \
  FFCM_CONSULTA_EQUIPE_ATIVA=true FFCM_ACESSOS_ATIVADOS=true FFCM_REDE_CUIDADO_ATIVADA=true \
  FFCM_ANAMNESE_ATIVADA=true FFCM_CONTEXTO_CUIDADO_ATIVADO=true FFCM_SAUDE_ATIVADA=true \
  FFCM_TAREFAS_ATIVADAS=true FFCM_INTEGRACOES_STUB_URL="$endereco_drive" >"$log" 2>&1
FFCM_INTEGRACOES_SIMULADAS=1 "$local/guarda-local.sh" node --experimental-transform-types \
  --no-warnings "$local/servidor-local.ts" >>"$log" 2>&1 9>&- &
servidor=$!
for _ in $(seq 1 60); do
  grep -q 'servidor-local:' "$log" && break
  kill -0 "$servidor" 2>/dev/null || exit 69
  sleep 1
done
grep -q 'servidor-local:' "$log" || { echo 'cadastro guiado: servidor local não subiu.' >&2; exit 69; }
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/cadastro-guiado.mjs
