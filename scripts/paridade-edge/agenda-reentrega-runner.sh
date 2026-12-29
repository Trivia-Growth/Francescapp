#!/bin/bash
# Interno. A admissão pública usa o BusyBox estático e env -i.
set -euo pipefail
umask 077
test "${FFCM_AGENDA_ADMISSAO:-}" = 1
dir=$(cd -- "$(/usr/bin/dirname -- "$0")" && pwd -P)
cd "$dir/../.."
raiz=$PWD
script="$dir/agenda-reentrega-runner.sh"
recibo=${2:?}
test "$recibo" = "$FFCM_AGENDA_REENTREGA_RECIBO"
runtime=$XDG_RUNTIME_DIR
dono="$runtime/ffcm-pilha-3.dono"
trava="$runtime/ffcm-pilha-3.lock"
export FFCM_PILHA_FORCAR=0 FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 FFCM_INTEGRACOES_REAIS_LOCAL=0
export FFCM_TRAVA_ESPERA=0 SUPABASE_TELEMETRY_DISABLED=1 SUPABASE_NO_UPDATE_NOTIFIER=1
export FFCM_PILHA_EDGE_SCRIPT="$dir/agenda-reentrega-pilha.sh" FFCM_PILHA_BAIXA_DELEGADA=externa

rede() {
  /usr/bin/python3 "$dir/agenda-reentrega-rede.py" "$1" "$FFCM_AGENDA_SOCKET" "$recibo/daemon-atestado" "$recibo/atestacao.json"
}

inventario() {
  docker ps -a --no-trunc --format '{{.ID}} {{.Names}} {{.State}}' | LC_ALL=C sort || return 1
  docker network ls --no-trunc --format '{{.ID}} {{.Name}}' | LC_ALL=C sort || return 1
  docker volume ls --format '{{.Name}}' | LC_ALL=C sort || return 1
  /usr/bin/ss -Hlnut '( sport >= :55441 and sport <= :55449 )' | /usr/bin/awk '{print $1,$5}' | LC_ALL=C sort || return 1
  if [ -f "$runtime/ffcm-pilha-2.dono" ]; then /usr/bin/cat "$runtime/ffcm-pilha-2.dono"; fi
}

. "$dir/agenda-reentrega-escopo.sh"

campo() { /usr/bin/sed -n "s/^$1=//p" "$dono"; }

devolver() {
  posse_do_recibo || return 1
  drenar || return 1
  rede conferir || return 1
  . "$dir/agenda-reentrega-recursos.sh"
  local temporario= projeto= diretorio= sockets registro marca_clone=
  if [ -e "$dono" ]; then
    registro=$(/usr/bin/sha256sum -- "$dono") || return 1
  fi
  if [ -e "$dono" ] && [ "$(campo fase)" != reservado ]; then
    projeto=$(campo projeto) && diretorio=$(campo dir) || return 1
    temporario=${diretorio%/pilha}
    [[ "$projeto" =~ ^ffcmapp-[a-z0-9-]+-s3$ ]] || return 1
    case "$temporario" in "$HOME"/.cache/ffcm-tmp/*/rodar.????????) ;; *) return 1 ;; esac
    test "$diretorio" = "$temporario/pilha" || return 1
    test "$(/usr/bin/realpath -m -- "$temporario")" = "$temporario" || return 1
    if [ -e "$recibo/clone-registrado" ]; then
      test "$(/usr/bin/sed -n '1p' "$recibo/clone-registrado")" = "$temporario" &&
        test "$(/usr/bin/sed -n '2p' "$recibo/clone-registrado")" = "$projeto" || return 1
      marca_clone=1
    fi
    if [ "$marca_clone" = 1 ] && [ -e "$recibo/projeto-sem-recursos" ]; then
      if [ "$FFCM_AGENDA_MODO" = bootstrap-cancelamento ] && [ -s "$recibo/cancelamento-atestado.json" ]; then
        # O exec sintético demora oito segundos e pode terminar após a drenagem dos clientes.
        for tentativa in {1..5}; do
          conciliar_pedidos && break
          if [ "$tentativa" = 5 ]; then return 1; fi
          /usr/bin/sleep 2
        done
      else
        conciliar_pedidos || return 1
      fi
      rede conferir || return 1
    else
      test ! -e "$recibo/cancelamento-atestado.json" || return 1
      conferir_pedidos_concluidos || return 1
    fi
    if [ -e "$recibo/projeto-sem-recursos" ]; then
      remover_recursos || return 1
    fi
    conferir_recursos_devolvidos || return 1
  else
    test ! -e "$recibo/clone-registrado" || return 1
    test ! -e "$recibo/cancelamento-atestado.json" || return 1
    conferir_pedidos_concluidos || return 1
  fi
  for tentativa in {1..24}; do
    sockets=$(/usr/bin/ss -Hantu '( sport >= :55461 and sport <= :55480 )') || return 1
    if [ -z "$sockets" ]; then break; fi
    /usr/bin/awk '$2!="TIME-WAIT"{exit 1}' <<< "$sockets" || return 1
    /usr/bin/sleep 3
  done
  test -z "$sockets" || return 1
  inventario > "$recibo/inventario-depois" || return 1
  /usr/bin/cmp -s "$recibo/inventario-antes" "$recibo/inventario-depois" || return 1
  conferir_pedidos_concluidos || return 1
  if [ -n "$temporario" ]; then
    conferir_recursos_devolvidos || return 1
    test "$(/usr/bin/sha256sum -- "$dono")" = "$registro" || return 1
    /usr/bin/rm -rf -- "$temporario" || return 1
    test ! -e "$temporario" || return 1
    /usr/bin/rm -- "$dono" || return 1
  elif [ -e "$dono" ]; then
    test "$(/usr/bin/sha256sum -- "$dono")" = "$registro" || return 1
    /usr/bin/rm -- "$dono" || return 1
  fi
  if [ "$marca_clone" = 1 ]; then
    /usr/bin/date -Ins > "$recibo/devolucao-completa"
  else
    /usr/bin/date -Ins > "$recibo/devolucao-sem-clone"
  fi
}

case "$1" in
  executar|bootstrap|bootstrap-isolado|bootstrap-cancelamento)
    exec scripts/local/guarda-local.sh scripts/local/com-trava.sh pilha-3 /bin/bash "$script" "$1-sob-trava" "$recibo"
    ;;
  retomar-baixa)
    posse_do_recibo
    rede conferir
    "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-insumos.mjs" retomar-baixa
    lancador=
    # O escopo pode ainda deter o fd 9. Só drenar a unidade deste recibo antes de pedir a trava.
    drenar
    export FFCM_TRAVA_ESPERA=6
    exec scripts/local/guarda-local.sh scripts/local/com-trava.sh pilha-3 /bin/bash "$script" retomar-baixa-sob-trava "$recibo"
    ;;
  executar-sob-trava|bootstrap-sob-trava|bootstrap-isolado-sob-trava|bootstrap-cancelamento-sob-trava)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    test ! -e "$dono"
    test ! -e "$recibo/recibo-em-curso"
    /usr/bin/git diff --quiet b616c64cffa241000b71075279ca44674a5eb080 HEAD -- \
      supabase/migrations supabase/tests supabase/referencia supabase/config.toml scripts/local \
      scripts/paridade-edge/plano.sql scripts/paridade-edge/agenda-piloto-titular.sql \
      package.json pnpm-lock.yaml pnpm-workspace.yaml netlify/functions supabase/functions config packages \
      ':(exclude)scripts/local/pilha.sh' ':(exclude)scripts/local/pilha-edge-local.sh' \
      ':(exclude)scripts/local/test-pilha-slots.mjs'
    test "$(/usr/bin/stat -fc %T /sys/fs/cgroup)" = cgroup2fs
    /usr/bin/systemctl --user show --property=Version --value >/dev/null
    rede admitir
    "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-insumos.mjs" admitir
    . scripts/local/memoria-local.sh
    for amostra in 1 2; do
      /usr/bin/date -Ins
      /usr/bin/awk 'NR==1{exit !($1<=5)}' /proc/loadavg
      memoria_ok
      for psi in cpu io; do
        /usr/bin/awk 'NR==1{split($2,a,"="); exit !(a[2]<2)}' "/proc/pressure/$psi"
      done
      for recurso in banco pg-conteiner testes testes-2 js-1 js-2; do
        /usr/bin/flock -n "$runtime/ffcm-$recurso.lock" true
      done
      test ! -e "$dono"
      sockets=$(/usr/bin/ss -Hantu '( sport >= :55461 and sport <= :55480 )')
      test -z "$sockets"
      if [ "$amostra" = 1 ]; then /usr/bin/sleep 6; fi
    done > "$recibo/admissao"
    inventario > "$recibo/inventario-antes"
    if /usr/bin/grep -Eq 'ffcmapp.*-s3([[:space:]]|$)' "$recibo/inventario-antes"; then exit 75; fi
    nonce=$(/usr/bin/od -An -N8 -tx1 /dev/urandom | /usr/bin/tr -d ' \n')
    printf 'ffcm-agenda-%s.scope\n' "$nonce" > "$recibo/escopo-nome"
    ler_escopo
    test "$(/usr/bin/systemctl --user show --property=LoadState --value "$unidade")" = not-found
    if [ "$FFCM_AGENDA_PERFIL" != reentrega-isolada ]; then
      printf '{"modo":"%s","funcional":"bootstrap","egress":"nao-exercitado","reentrega":"nao-exercitada"}\n' \
        "$FFCM_AGENDA_MODO" > "$recibo/escopo-prova.json"
      inicio=$(/usr/bin/awk '{ sub(/^.*\) /, ""); print $20 }' "/proc/$$/stat")
      printf '%s\n%s\n' "$$" "$inicio" > "$recibo/supervisor"
    fi
    printf 'worktree=%s\nmanifesto=%s\n' "$raiz" "$FFCM_AGENDA_MANIFESTO_SHA" > "$recibo/recibo-em-curso"
    printf 'fase=reservado\nbaixa=externa\nworktree=%s\nrecibo=%s\nescopo=%s\nslot=3\n' \
      "$raiz" "$recibo" "$unidade" > "$dono.$$"
    /usr/bin/mv -T -- "$dono.$$" "$dono"
    lancador=
    lancamento=pendente
    finalizar() {
      local status=$?
      if [ "$lancamento" = pendente ]; then lancador=${lancador:-${!:-}}; fi
      trap - EXIT
      trap '' HUP INT TERM
      printf '%s\n' "$status" > "$recibo/saida-runner"
      if ! devolver; then
        /usr/bin/date -Ins > "$recibo/devolucao-incompleta"
        echo 'agenda: devolução incompleta; retomar pelo mesmo recibo e manifesto' >&2
        exit 1
      fi
      exit "$status"
    }
    instalar_cancelamento
    lancar_escopo /bin/bash "$script" ensaio "$recibo"
    lancamento=ativo
    status=0
    wait "$lancador" || status=$?
    lancador=
    exit "$status"
    ;;
  retomar-baixa-sob-trava)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    posse_do_recibo
    rede conferir
    "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-insumos.mjs" retomar-baixa
    lancador=
    devolver
    ;;
  ensaio)
    entrar_escopo
    conferir_trava
    rede conferir
    if [ "$FFCM_AGENDA_PERFIL" != reentrega-isolada ]; then
      "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-bootstrap.mjs" eventos "$recibo" &
      for tentativa in {1..40}; do
        test ! -s "$recibo/eventos-observador" || break
        /usr/bin/sleep 0.1
      done
      test -s "$recibo/eventos-observador"
    fi
    exec scripts/local/pilha.sh rodar plano -- /bin/bash "$script" filho "$recibo"
    ;;
  filho)
    test ! -e "$recibo/cancelar-ensaio"
    test "$(/usr/bin/sed -n 's/^0:://p' "/proc/$$/cgroup")" = "$(/usr/bin/cat "$recibo/escopo-atestado")"
    rede conferir
    test -f "$recibo/subida-concluida"
    if [ "$FFCM_AGENDA_PERFIL" != reentrega-isolada ]; then
      exec scripts/local/guarda-local.sh "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-bootstrap.mjs" sondar "$recibo"
    fi
    exec scripts/local/guarda-local.sh "$FFCM_AGENDA_NODE" --experimental-transform-types --no-warnings \
      --import "$dir/agenda-reentrega-loader.mjs" \
      scripts/paridade-edge/agenda-reentrega.ts "$recibo"
    ;;
  *) exit 64 ;;
esac
