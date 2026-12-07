#!/bin/sh
# J13: prova conectada em Auth, Deno, PostgREST e Vault locais.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
guarda="$raiz/scripts/local/guarda-local.sh"
mkdir -p "${1:?Diretório das capturas}"
FFCM_TOUR_CAPTURAS=$(CDPATH= cd -- "$1" && pwd)
export FFCM_TOUR_CAPTURAS FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler

"$guarda" pnpm run build:web --logLevel error
scripts/local/pilha.sh rodar plano -- sh -c '
  migrations="$TMPDIR/tour-migrations.log"
  scripts/local/pilha-edge-local.sh migrar >"$migrations" 2>&1 || { tail -n 30 "$migrations"; exit 1; }
  log="$TMPDIR/tour-servidor.log"
  scripts/local/pilha.sh servir api \
    FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
    FFCM_PACIENTES_ATIVADO=true FFCM_CONFIGURACAO_SISTEMA_ATIVO=true \
    FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true \
    FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_PLANO_ATIVADO=true \
    >"$log" 2>&1 &
  servidor=$!
  for tentativa in $(seq 1 60); do
    grep -q "servidor-local:" "$log" && break
    kill -0 "$servidor" 2>/dev/null || break
    sleep 1
  done
  grep -q "servidor-local:" "$log" || { tail -n 30 "$log"; exit 1; }
  scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
    node --experimental-transform-types --no-warnings scripts/prova-celular/tour-conectado.ts
'
