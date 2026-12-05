#!/bin/sh
# Prova B6 em Auth, Deno, PostgREST e Vault locais. As capturas vão ao diretório informado.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
if [ "${FFCM_TRAVA_DETIDA_TESTES:-}" != 1 ]; then
  exec scripts/local/com-trava.sh testes "$raiz/scripts/prova-celular/modelos-plano-conectado.sh" "$@"
fi
guarda="$raiz/scripts/local/guarda-local.sh"
mkdir -p "${1:?Diretório das capturas}"
FFCM_B6_CAPTURAS=$(CDPATH= cd -- "$1" && pwd)
export FFCM_B6_CAPTURAS FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler
log=$(mktemp -d)
echo "B6 conectada: logs em $log"
"$guarda" pnpm run build:web >"$log/build.log" 2>&1

# shellcheck disable=SC2016
exec scripts/local/pilha.sh rodar plano -- sh -c '
  set -eu
  log=$1
  scripts/local/pilha-edge-local.sh migrar >"$log/migrations.log" 2>&1
  scripts/local/pilha.sh servir api \
    FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
    FFCM_PACIENTES_ATIVADO=true FFCM_PLANO_ATIVADO=true FFCM_CAMPO_EXTRA_PLANO_ATIVO=true \
    FFCM_TAREFAS_ATIVADAS=true FFCM_TAREFAS_ESCRITA_ATIVADA=true FFCM_BARREIRA_TAREFA_ATIVADA=true \
    FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true \
    >"$log/servidor.log" 2>&1 &
  servidor=$!
  for tentativa in $(seq 1 60); do
    grep -q "servidor-local:" "$log/servidor.log" && break
    kill -0 "$servidor"
    sleep 1
  done
  grep -q "servidor-local:" "$log/servidor.log"
  scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
    node --experimental-transform-types --no-warnings scripts/prova-celular/modelos-plano-conectado.ts
' prova-b6 "$log"
