#!/bin/sh
# Prova de J10 na pilha descartável do servidor, com os domínios reunidos em api.
# Uso: FFCM_PILHA_SLOT=3 scripts/prova-celular/j10-conectado.sh DIRETORIO_DE_EVIDENCIAS
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"

if [ "${1:-}" != --dentro-da-pilha ]; then
  saida=${1:?Informe a pasta de evidências}
  mkdir -p "$saida"
  FFCM_J10_CAPTURAS=$(CDPATH= cd -- "$saida" && pwd)
  export FFCM_J10_CAPTURAS
  export FFCM_PROVA_EDGE_FUNCAO=api
  export FFCM_PILHA_SLOT=${FFCM_PILHA_SLOT:-3}
  case "$FFCM_PILHA_SLOT" in
    2|3|4) ;;
    *) echo 'J10 exige um slot descartável entre 2 e 4.' >&2; exit 64 ;;
  esac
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
scripts/local/pilha.sh servir api FFCM_AUTH_ATIVADO=true \
  FFCM_PACIENTES_ATIVADO=true FFCM_DIARIO_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true \
  FFCM_CONSULTA_PACIENTE_FAMILIAR=true >"$FFCM_J10_CAPTURAS/servidor.log" 2>&1 &
servidor=$!
trap 'kill "$servidor" 2>/dev/null || true' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
for tentativa in $(seq 1 60); do
  if curl -s --max-time 2 -o /dev/null "http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA/"; then break; fi
  kill -0 "$servidor"
  sleep 1
done
scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
  node --experimental-transform-types --no-warnings scripts/prova-celular/j10-conectado.ts
