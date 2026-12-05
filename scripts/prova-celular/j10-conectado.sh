#!/bin/sh
# Prova de J10 na pilha descartável do servidor, com os domínios reunidos em api.
# Uso: scripts/prova-celular/j10-conectado.sh DIRETORIO_DE_EVIDENCIAS
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"

if [ "${1:-}" != --dentro-da-pilha ]; then
  saida=${1:?Informe a pasta de evidências}
  mkdir -p "$saida"
  FFCM_J10_CAPTURAS=$(CDPATH= cd -- "$saida" && pwd)
  export FFCM_J10_CAPTURAS
  export FFCM_PROVA_EDGE_FUNCAO=api
  # O adapter da Edge aceita o Supavisor local na porta fixa do slot 1.
  export FFCM_PILHA_SLOT=1 FFCM_PILHA_SUPAVISOR=1
  # A pilha usa o descritor 9 para a trava do slot. O shell pai conserva
  # nesse mesmo descritor a trava de testes enquanto o filho roda a pilha.
  exec scripts/local/com-trava.sh testes sh -c '
    scripts/local/pilha.sh rodar clinico -- "$1" --dentro-da-pilha
    exit $?
  ' sh "$0"
fi

if [ "${FFCM_PILHA_DIR:-}" != "${TMPDIR:?}/pilha" ]; then
  echo 'A prova exige uma pilha descartável.' >&2
  exit 64
fi
scripts/local/pilha-edge-local.sh migrar
scripts/local/com-vez-js.sh pnpm run -s build:web >"$FFCM_J10_CAPTURAS/build.log" 2>&1
export FFCM_APP_ORIGIN="http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA"
export FFCM_INTEGRACOES_STUB_URL="http://127.0.0.1:$FFCM_STUB_PORTA"
export FFCM_AUTH_ATIVADO=true FFCM_PACIENTES_ATIVADO=true FFCM_DIARIO_ATIVADO=true
export FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true
scripts/local/pilha-edge-local.sh servir api FFCM_APP_ORIGIN="$FFCM_APP_ORIGIN" \
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA='' \
  >"$FFCM_J10_CAPTURAS/edge.log" 2>&1
export FFCM_J10_EDGE_TRANSCRICAO_PORTA=55429
if ss -Hlt "sport = :$FFCM_J10_EDGE_TRANSCRICAO_PORTA" | grep -q .; then
  echo 'A porta local da Edge de transcrição está ocupada.' >&2
  exit 75
fi
pid_transcricao=''
servidor=''
trap 'for pid in "$servidor" "$pid_transcricao"; do [ -z "$pid" ] || kill "$pid" 2>/dev/null || :; done' EXIT
FFCM_EDGE_PORTA="$FFCM_J10_EDGE_TRANSCRICAO_PORTA" FFCM_PROVA_EDGE_FUNCAO='' \
  scripts/local/pilha-edge-local.sh servir transcricao FFCM_APP_ORIGIN="$FFCM_APP_ORIGIN" \
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA='' \
  >"$FFCM_J10_CAPTURAS/edge-transcricao.log" 2>&1
pid_transcricao=$(ss -Hltpn "sport = :$FFCM_J10_EDGE_TRANSCRICAO_PORTA" | grep -o 'pid=[0-9]*' | cut -d= -f2)
[ -n "$pid_transcricao" ] || { cat "$FFCM_J10_CAPTURAS/edge-transcricao.log" >&2; exit 1; }

# O POST síncrono continua no processo Node, com acesso TLS ao banco descartável.
FFCM_INTEGRACOES_SIMULADAS=1 scripts/local/guarda-local.sh \
  node --experimental-transform-types --no-warnings scripts/prova-celular/j10-servidor.ts \
  >"$FFCM_J10_CAPTURAS/servidor.log" 2>&1 &
servidor=$!
trap 'exit 130' INT
trap 'exit 143' TERM HUP
for tentativa in $(seq 1 60); do
  if curl -s --max-time 2 -o /dev/null "http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA/"; then break; fi
  kill -0 "$servidor"
  sleep 1
done
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
  node --experimental-transform-types --no-warnings scripts/prova-celular/j10-conectado.ts
