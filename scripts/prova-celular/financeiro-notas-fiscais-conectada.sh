#!/bin/sh
# J12b: Supabase/Edge/Auth/Vault reais no slot descartável, Drive simulado no loopback.
set -eu
cd "$(dirname "$0")/../.."
mkdir -p "${1:?diretório de capturas}"
FFCM_J12B_CAPTURAS=$(CDPATH= cd -- "$1" && pwd)
export FFCM_J12B_CAPTURAS FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler
log=$(mktemp -d)
echo "J12b conectada: logs em $log"
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh pnpm run build:web >"$log/build.log" 2>&1
# shellcheck disable=SC2016
exec scripts/local/pilha.sh rodar plano -- sh -c '
  set -eu
  log=$1
  scripts/local/pilha-edge-local.sh migrar >"$log/migrations.log" 2>&1
  node --experimental-transform-types --no-warnings scripts/prova-celular/financeiro-notas-fiscais-conectada.ts --drive >"$log/drive.log" 2>&1 &
  stub=$!
  for i in $(seq 1 30); do
    [ ! -s "$log/drive.log" ] || break
    kill -0 "$stub"
    sleep 1
  done
  drive=$(head -n 1 "$log/drive.log")
  case "$drive" in http://127.0.0.1:*) ;; *) echo "Drive local indisponível" >&2; exit 1 ;; esac
  export FFCM_PROVA_DRIVE="$drive"
  # A agregadora Deno recebe o override final. O servidor web mantém o stub
  # geral dele no slot para as demais rotas e apenas encaminha o Financeiro.
  scripts/local/pilha.sh servir api FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true     FFCM_PACIENTES_ATIVADO=true FFCM_FINANCEIRO_ATIVO=true FFCM_AUTH_FAMILIAR_ATIVADO=true     FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true     FFCM_INTEGRACOES_STUB_URL="$drive" >"$log/servidor.log" 2>&1 &
  servidor=$!
  for i in $(seq 1 60); do
    grep -q "servidor-local:" "$log/servidor.log" && break
    kill -0 "$servidor" || { tail -n 15 "$log/servidor.log"; exit 1; }
    sleep 1
  done
  grep -q "servidor-local:" "$log/servidor.log"
  scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
    node --experimental-transform-types --no-warnings scripts/prova-celular/financeiro-notas-fiscais-conectada.ts
' provar-j12b "$log"
