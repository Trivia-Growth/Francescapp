#!/bin/sh
# FR-112 com Auth, Vault, PostgREST, Edge e Chromium na pilha descartável.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
mkdir -p "${1:?Diretório das capturas}"
FFCM_J14_CAPTURAS=$(CDPATH= cd -- "$1" && pwd)
export FFCM_J14_CAPTURAS FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler
log=$(mktemp -d)
echo "J14 conectada: logs em $log"
scripts/local/com-vez-js.sh scripts/local/guarda-local.sh pnpm run build:web >"$log/build.log" 2>&1

exec scripts/local/pilha.sh rodar plano -- sh -c '
  set -eu
  log=$1
  scripts/local/pilha-edge-local.sh migrar >"$log/migrations.log" 2>&1
  scripts/local/pilha.sh servir api \
    FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
    FFCM_PACIENTES_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true \
    FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true \
    >"$log/servidor.log" 2>&1 &
  servidor=$!
  for tentativa in $(seq 1 60); do
    grep -q "servidor-local:" "$log/servidor.log" && break
    kill -0 "$servidor"
    sleep 1
  done
  grep -q "servidor-local:" "$log/servidor.log"
  scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
    node --experimental-transform-types --no-warnings scripts/prova-celular/busca-global-conectada.ts
' prova-j14 "$log"
