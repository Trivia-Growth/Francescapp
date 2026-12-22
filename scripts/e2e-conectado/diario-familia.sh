#!/bin/sh
# Item 106 · leitura do Diário pela família com sessão DEDICADA (/api/auth/familiar), antes e
# depois da correção da pré-checagem, contra a Edge `auth` e a agregadora `api` reais (Deno), o
# GoTrue e o PostgreSQL da pilha DESCARTÁVEL:
#   FFCM_DIARIO_ANTES_RAIZ=<checkout limpo da base> \
#     FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar clinico -- scripts/e2e-conectado/diario-familia.sh
# Sem FFCM_DIARIO_ANTES_RAIZ, roda só a fase "depois". FFCM_PROVA_FAMILIA escolhe a prova
# (padrão diario-familia; também orientacoes-documentos-familia e contatos-familia), com o mesmo protocolo. `--seco` só confere a posse de processos
# (recusa um PID de fora), sem pilha. Contas e casos fictícios ([TESTE]); nada remoto. A saída
# traz só status, booleanos e contagens: nenhum token, ID ou corpo.
#
# Processos: este roteiro só encerra as Deno que ele mesmo subiu. Antes de subir, a porta precisa
# estar sem socket algum (senão aborta sem matar nada); depois, a Deno que escuta nela precisa
# ser deste usuário, rodar `supabase/functions/<funcao>/index.ts --porta-local <porta>` a partir
# do checkout esperado e herdar o TMPDIR exclusivo desta rodada. O encerramento confere de novo
# o mesmo PID e o mesmo instante de início.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)
cd "$raiz"

inicio_de() { awk '{print $22}' "/proc/$1/stat" 2>/dev/null; }
# conferir_dono <pid> <funcao> <porta> <raiz esperada> → 0 só se for a Deno desta rodada.
conferir_dono() {
  [ -n "$1" ] && [ -d "/proc/$1" ] || return 1
  [ "$(stat -c %u "/proc/$1")" = "$(id -u)" ] || return 1
  linha=$(tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null) || return 1
  case "$linha" in
    *deno\ run\ *"supabase/functions/$2/index.ts --porta-local $3"*) ;;
    *) return 1 ;;
  esac
  [ "$(readlink "/proc/$1/cwd")" = "$4" ] || return 1
  tr '\0' '\n' < "/proc/$1/environ" 2>/dev/null | grep -qx "TMPDIR=${TMPDIR:-}" || return 1
}
porta_sem_socket() { [ -z "$(ss -Htan "( sport = :$1 or dport = :$1 )")" ]; }

if [ "${1:-}" = --seco ]; then
  # Prova seca: um PID de fora (o init, e um `sleep` deste usuário) nunca passa por dono.
  sleep 30 & intruso=$!
  falhou=0
  for pid in 1 "$intruso"; do
    if conferir_dono "$pid" api 55469 "$raiz"; then falhou=1; fi
  done
  kill "$intruso"
  [ "$falhou" = 0 ] || { echo 'diario-familia: posse aceitou PID de fora.' >&2; exit 1; }
  echo 'diario-familia: prova seca ok (PID de fora recusado).'
  exit 0
fi

: "${FFCM_PILHA_PROJETO:?rode dentro de pnpm run pilha rodar clinico -- ...}"
: "${TMPDIR:?TMPDIR exclusivo do pilha rodar}"
local=scripts/local
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN=https://localhost:5173
porta_auth=${FFCM_PROVA_EDGE_BASE##*:}
# Edges extras na faixa do próprio slot (55429 e 55430 + 20 por slot), nunca porta efêmera; uma
# porta por fase, para que cada subida encontre a porta sem socket algum.
porta_antes=$((55429 + (${FFCM_PILHA_SLOT:-1} - 1) * 20))
porta_depois=$((porta_antes + 1))
porta_agregadora=
# Cofre pelo pooler do próprio slot (a Edge só aceita sem TLS esse destino): suba com
# FFCM_PILHA_SUPAVISOR=1.
cofre_pooler="FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=$((55425 + (${FFCM_PILHA_SLOT:-1} - 1) * 20))"
cofre_pooler="$cofre_pooler FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA="

pid_auth= inicio_auth= pid_api= inicio_api=
encerrar() { # <pid> <início registrado> <funcao> <porta> <raiz>
  [ -n "$1" ] || return 0
  if [ "$(inicio_de "$1")" = "$2" ] && conferir_dono "$1" "$3" "$4" "$5"; then
    kill "$1" 2>/dev/null || :
    printf 'deno %s encerrada (pid %s, posse conferida)\n' "$3" "$1"
  else
    printf 'deno %s: pid %s não é mais desta rodada; nada encerrado\n' "$3" "$1" >&2
  fi
}
raiz_api=$raiz
limpar() {
  encerrar "$pid_api" "$inicio_api" api "$porta_agregadora" "$raiz_api"
  encerrar "$pid_auth" "$inicio_auth" auth "$porta_auth" "$raiz"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# servir_deno <funcao> <porta> <raiz> [env...] → sobe e devolve "pid início" em $servido.
servir_deno() {
  funcao=$1 porta=$2 origem_codigo=$3
  shift 3
  porta_sem_socket "$porta" || {
    echo "diario-familia: porta $porta ocupada antes de servir $funcao; nada encerrado." >&2
    exit 75
  }
  if [ "$funcao" = api ]; then
    FFCM_EDGE_PORTA=$porta FFCM_PROVA_EDGE_FUNCAO=api "$origem_codigo/scripts/local/pilha-edge-local.sh" \
      servir api "$@" >/dev/null
  else
    FFCM_EDGE_PORTA=$porta "$origem_codigo/scripts/local/pilha-edge-local.sh" servir "$funcao" "$@" >/dev/null
  fi
  pid=
  for _ in $(seq 1 60); do
    pid=$(ss -Hltpn "sport = :$porta" | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u)
    [ -z "$pid" ] || break
    sleep 1
  done
  conferir_dono "$pid" "$funcao" "$porta" "$origem_codigo" || {
    echo "diario-familia: ocupante inesperado na porta $porta; nada encerrado." >&2
    exit 75
  }
  servido="$pid $(inicio_de "$pid")"
  printf 'deno %s pid %s, usuário %s, código %s%s\n' "$funcao" "$pid" "$(id -un)" \
    "$(git -C "$origem_codigo" rev-parse --short HEAD)" \
    "$([ -z "$(git -C "$origem_codigo" status --porcelain -- netlify supabase/functions packages)" ] || printf ' +local')"
}

servir_deno auth "$porta_auth" "$raiz" FFCM_APP_ORIGIN="$FFCM_APP_ORIGIN" FFCM_AUTH_ATIVADO=true \
  FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_TOKEN_LOCAL="${FFCM_TOKEN_LOCAL:-}"
set -- $servido; pid_auth=$1 inicio_auth=$2
export FFCM_PROVA_AUTH_BASE="http://127.0.0.1:$porta_auth"

# A agregadora `api` de cada fase sai do checkout indicado; banco, Auth e fixture são os mesmos.
servir_api() { # <raiz> <porta>
  encerrar "$pid_api" "$inicio_api" api "$porta_agregadora" "$raiz_api"
  pid_api= inicio_api=
  raiz_api=$1 porta_agregadora=$2
  export FFCM_PROVA_API_BASE="http://127.0.0.1:$porta_agregadora"
  # shellcheck disable=SC2086 # cofre_pooler são atribuições separadas por espaço, sem espaço nelas.
  servir_deno api "$porta_agregadora" "$raiz_api" FFCM_APP_ORIGIN="$FFCM_APP_ORIGIN" \
    FFCM_AUTH_ATIVADO=true FFCM_DIARIO_ATIVADO=true FFCM_ORIENTACOES_ATIVADO=true FFCM_CONTATOS_FAMILIA_ATIVADO=true \
    FFCM_TOKEN_LOCAL="${FFCM_TOKEN_LOCAL:-}" $cofre_pooler
  set -- $servido; pid_api=$1 inicio_api=$2
}
prova() {
  case "${FFCM_PROVA_FAMILIA:-diario-familia}" in
    diario-familia | orientacoes-documentos-familia | contatos-familia) ;;
    *) echo 'diario-familia: FFCM_PROVA_FAMILIA desconhecida.' >&2; exit 64 ;;
  esac
  node --experimental-transform-types --no-warnings \
    "scripts/e2e-conectado/${FFCM_PROVA_FAMILIA:-diario-familia}.mjs" "$1"
}
# A preparação grava como equipe, caminho que a correção não muda: vale com qualquer das duas.
if [ -n "${FFCM_DIARIO_ANTES_RAIZ:-}" ]; then
  servir_api "$(CDPATH= cd -- "$FFCM_DIARIO_ANTES_RAIZ" && pwd -P)" "$porta_antes"
  prova preparar
  prova antes
  servir_api "$raiz" "$porta_depois"
else
  servir_api "$raiz" "$porta_depois"
  prova preparar
fi
prova depois
