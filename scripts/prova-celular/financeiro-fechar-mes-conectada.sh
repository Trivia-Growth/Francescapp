#!/bin/sh
# FR-126 · prova conectada do roteiro "Fechar o mês" com a conta Financeiro, na pilha local
# DESCARTÁVEL (Supabase/Edge/Auth/Vault locais, dados fictícios). Nada remoto.
#   scripts/prova-celular/financeiro-fechar-mes-conectada.sh <diretório de capturas>
set -eu
cd "$(dirname "$0")/../.."
mkdir -p "${1:?diretório de capturas}"
FFCM_FECHAR_MES_CAPTURAS=$(CDPATH= cd -- "$1" && pwd)
export FFCM_FECHAR_MES_CAPTURAS FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler
log=$(mktemp -d)
echo "Fechar o mês conectada: logs em $log"
scripts/local/com-vez-js.sh scripts/local/guarda-local.sh pnpm run build:web >"$log/build.log" 2>&1
# shellcheck disable=SC2016
exec scripts/local/pilha.sh rodar plano -- sh -c '
  set -eu
  log=$1
  scripts/local/pilha-edge-local.sh migrar >"$log/migrations.log" 2>&1
  scripts/local/pilha.sh servir api FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
    FFCM_PACIENTES_ATIVADO=true FFCM_FINANCEIRO_ATIVO=true FFCM_AUTH_FAMILIAR_ATIVADO=true \
    FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true >"$log/servidor.log" 2>&1 &
  servidor=$!
  for i in $(seq 1 60); do
    grep -q "servidor-local:" "$log/servidor.log" && break
    kill -0 "$servidor" || { tail -n 15 "$log/servidor.log"; exit 1; }
    sleep 1
  done
  grep -q "servidor-local:" "$log/servidor.log"
  scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
    node --experimental-transform-types --no-warnings scripts/prova-celular/financeiro-fechar-mes-conectada.ts
' provar-fechar-mes "$log"
