#!/bin/bash
# Ensaio local de reentrega. Qualquer alteração na pilha fica sob a posse de `pilha rodar`.
set -euo pipefail
umask 077
raiz=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
cd "$raiz"
script="$raiz/scripts/paridade-edge/agenda-reentrega.sh"
candidato=b616c64cffa241000b71075279ca44674a5eb080
recibo=$(realpath -- "${2:?uso: $0 executar <diretório privado do recibo>}")
test -d "$recibo"
test "$(stat -c '%a:%u' "$recibo")" = "700:$(id -u)"
export FFCM_PILHA_FORCAR=0 FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 FFCM_INTEGRACOES_REAIS_LOCAL=0
export FFCM_TRAVA_ESPERA=0 SUPABASE_TELEMETRY_DISABLED=1 SUPABASE_NO_UPDATE_NOTIFIER=1
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy NODE_OPTIONS
unset SUPABASE_ACCESS_TOKEN
unset FFCM_AGENDA_IMPORTACAO_PILOTO FFCM_AGENDA_IMPORTACAO_HOSPEDADA FFCM_PROVA_EDGE_FUNCAO
runtime=${XDG_RUNTIME_DIR:-/tmp}
lock="$runtime/ffcm-pilha-3.lock"

case "$1" in
  executar)
    test -z "${FFCM_PILHA_EDGE_SCRIPT:-}${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${FFCM_TRAVA_DETIDA_PILHA_3:-}"
    test -z "$(git status --porcelain)"
    git diff --quiet "$candidato" HEAD -- supabase/migrations supabase/tests \
      supabase/referencia supabase/config.toml scripts/local scripts/paridade-edge/plano.sql \
      scripts/paridade-edge/agenda-piloto-titular.sql package.json pnpm-lock.yaml pnpm-workspace.yaml \
      netlify/functions supabase/functions config packages \
      ':(exclude)scripts/local/pilha.sh' ':(exclude)scripts/local/test-pilha-slots.mjs'
    saida=0
    scripts/local/guarda-local.sh scripts/local/com-trava.sh pilha-3 "$script" sob-trava "$recibo" || saida=$?
    flock -n "$lock" true
    date -Ins > "$recibo/trava-devolvida"
    exit "$saida"
    ;;
  sob-trava)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    test -z "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}"
    test "$(stat -fc %T /sys/fs/cgroup)" = cgroup2fs
    systemctl --user show --property=Version --value >/dev/null
    test "$(docker context show)" = rootless
    endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
    case "$endpoint" in unix:///*) test -S "${endpoint#unix://}" ;; *) exit 77 ;; esac
    test ! -e "$recibo/recibo-em-curso"
    test ! -e "$recibo/janela.jsonl"
    test ! -e "$recibo/clone-registrado"
    test ! -e "$recibo/devolucao-completa"
    test ! -e "$recibo/subida-escopo-atestado"
    test ! -e "$recibo/projeto-sem-recursos"
    test ! -e "$recibo/recursos-na-baixa"
    grep -xEq '[0-9a-f]{64}  agenda-google\.tar' "$recibo/agenda-google.tar.sha256"
    test "$(wc -l < "$recibo/agenda-google.tar.sha256")" = 1
    (cd "$recibo" && sha256sum --strict -c agenda-google.tar.sha256)
    . scripts/local/memoria-local.sh
    for amostra in 1 2; do
      date -Ins
      cat /proc/loadavg
      awk 'NR==1{exit !($1<=5)}' /proc/loadavg
      memoria_ok
      for psi in cpu io; do
        awk 'NR==1{split($2,a,"="); exit !(a[2]<2)}' "/proc/pressure/$psi"
      done
      for recurso in banco pg-conteiner testes testes-2 js-1 js-2; do
        flock -n "$runtime/ffcm-$recurso.lock" true
      done
      test ! -e "$runtime/ffcm-pilha-3.dono"
      test -z "$(ss -Hantu '( sport >= :55461 and sport <= :55480 )')"
      if [ "$amostra" = 1 ]; then sleep 6; fi
    done > "$recibo/admissao"
    inventario() {
      docker ps -a --no-trunc --format '{{.ID}} {{.Names}} {{.State}}' | LC_ALL=C sort
      docker network ls --no-trunc --format '{{.ID}} {{.Name}}' | LC_ALL=C sort
      docker volume ls --format '{{.Name}}' | LC_ALL=C sort
      ss -Hlnut '( sport >= :55441 and sport <= :55449 )' | awk '{print $1,$5}' | LC_ALL=C sort
      if [ -f "$runtime/ffcm-pilha-2.dono" ]; then cat "$runtime/ffcm-pilha-2.dono"; fi
    }
    docker image ls --no-trunc --format '{{.ID}} {{.Repository}}:{{.Tag}}' | LC_ALL=C sort > "$recibo/imagens-em-cache"
    inventario > "$recibo/inventario-antes"
    if grep -Eq 'ffcmapp.*-s3([[:space:]]|$)' "$recibo/inventario-antes"; then exit 75; fi
    : > "$recibo/recibo-em-curso"
    export FFCM_PILHA_EDGE_SCRIPT="$raiz/scripts/paridade-edge/agenda-reentrega-pilha.sh"
    export FFCM_AGENDA_REENTREGA_RECIBO="$recibo" FFCM_PILHA_BAIXA_DELEGADA=1
    status=0
    scripts/local/guarda-local.sh pnpm run pilha rodar plano -- \
      "$script" filho "$recibo" > "$recibo/execucao.log" 2>&1 || status=$?
    printf '%s\n' "$status" > "$recibo/saida-runner"
    devolver() {
      test ! -e "$runtime/ffcm-pilha-3.dono" || return 1
      "$FFCM_PILHA_EDGE_SCRIPT" conferir-devolucao "$recibo" || return 1
      local sockets
      for ((i=0; i<24; i++)); do
        sockets=$(ss -Hantu '( sport >= :55461 and sport <= :55480 )') || return 1
        if [ -z "$sockets" ]; then break; fi
        awk '$2!="TIME-WAIT"{exit 1}' <<< "$sockets" || return 1
        sleep 3
      done
      test -z "$sockets" || return 1
      inventario > "$recibo/inventario-depois" || return 1
      cmp -s "$recibo/inventario-antes" "$recibo/inventario-depois" || return 1
      "$FFCM_PILHA_EDGE_SCRIPT" conferir-recursos "$recibo" || return 1
      date -Ins > "$recibo/devolucao-completa"
    }
    if ! devolver; then
      if [ ! -s "$recibo/clone-registrado" ]; then
        date -Ins > "$recibo/devolucao-sem-registro-do-clone"
      else
        date -Ins > "$recibo/devolucao-com-registro-incompleta"
      fi
      echo 'Recibo recusado: devolução sem comprovação' >&2
      exit 1
    fi
    exit "$status"
    ;;
  filho)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    test -n "${FFCM_PILHA_DIR:-}"
    test -n "${FFCM_PILHA_PROJETO:-}"
    test "$recibo" = "${FFCM_AGENDA_REENTREGA_RECIBO:-}"
    test -s "$recibo/clone-registrado"
    test -f "$recibo/subida-concluida"
    test "$(ps -o pgid= -p "$$" | tr -d ' ')" = "$$"
    (set -C; printf '%s\n' "$$" > "$recibo/grupo-clone")
    exportacoes=$(scripts/local/pilha-edge-local.sh ambiente)
    eval "$exportacoes"
    exec scripts/local/guarda-local.sh node --experimental-transform-types --no-warnings \
      scripts/paridade-edge/agenda-reentrega.ts "$recibo"
    ;;
  *) exit 64 ;;
esac
