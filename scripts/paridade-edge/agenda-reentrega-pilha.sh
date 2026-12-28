#!/bin/sh
# Delegação exclusiva para este ensaio. A baixa não procura nem sinaliza quem escuta a porta.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
. "$raiz/scripts/paridade-edge/agenda-reentrega-recursos.sh"

ler_registro() {
  {
    IFS= read -r temporario && IFS= read -r projeto && IFS= read -r pid_rodar &&
      IFS= read -r pid_wrapper
  } < "$1/clone-registrado" || return 1
  case "$temporario" in /*/rodar.????????) ;; *) return 75 ;; esac
  printf '%s\n' "$projeto" | grep -Eq '^ffcmapp-[a-z0-9-]+-s3$' || return 75
  sufixo=${temporario##*.}
  printf '%s\n' "$sufixo" | grep -Eq '^[a-zA-Z0-9]{8}$' || return 75
  escopo="ffcm-agenda-$projeto-$sufixo.scope"
  printf '%s\n' "$pid_rodar" "$pid_wrapper" | awk '!/^[1-9][0-9]*$/{exit 1}'
}

validar_cgroup() {
  case "$1" in
    /user.slice/user-"$(id -u)".slice/user@"$(id -u)".service/app.slice/"$escopo") return 0 ;;
    *) return 75 ;;
  esac
}

ler_cgroup() {
  IFS= read -r cgroup < "$recibo/subida-escopo-atestado" || return 1
  validar_cgroup "$cgroup"
}

escopo_vazio() {
  estado=$(systemctl --user show --property=ActiveState --value "$escopo") || return 1
  case "$estado" in inactive|failed) ;; *) return 1 ;; esac
  if [ -d "/sys/fs/cgroup$cgroup" ]; then
    grep -Fxq 'populated 0' "/sys/fs/cgroup$cgroup/cgroup.events"
  fi
}

aguardar_escopo_vazio() {
  ler_cgroup || return 1
  for tentativa in 1 2 3 4 5; do
    if escopo_vazio; then return 0; fi
    sleep 0.2
  done
  escopo_vazio
}

case "$1" in
  subir)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    test "${FFCM_PILHA_SLOT:-}" = 3
    test "$2" = plano
    test "$FFCM_PILHA_DIR" = "$TMPDIR/pilha"
    case "$FFCM_PILHA_PROJETO" in ffcmapp-*-s3) ;; *) exit 75 ;; esac
    recibo=${FFCM_AGENDA_REENTREGA_RECIBO:?}
    dono=${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha-3.dono
    grep -Fxq "worktree=$raiz" "$dono"
    grep -Fxq "lote=plano" "$dono"
    grep -Fxq "slot=3" "$dono"
    grep -Fxq "projeto=$FFCM_PILHA_PROJETO" "$dono"
    grep -Fxq "dir=$FFCM_PILHA_DIR" "$dono"
    grep -Fxq "pid=$PPID" "$dono"
    (set -C; printf '%s\n' "$TMPDIR" "$FFCM_PILHA_PROJETO" "$PPID" "$$" > "$recibo/clone-registrado")
    ler_registro "$recibo"
    test "$(systemctl --user show --property=LoadState --value "$escopo")" = not-found
    inventariar_projeto > "$recibo/recursos-admissao"
    test ! -s "$recibo/recursos-admissao"
    : > "$recibo/projeto-sem-recursos"
    # Manter o wrapper no grupo de rodar e esperar de forma interrompível.
    trap 'exit 130' INT
    trap 'exit 143' TERM
    systemd-run --user --scope --quiet --collect --expand-environment=no --slice=app.slice \
      --unit="$escopo" --property=KillMode=control-group --property=TimeoutStopSec=3s \
      sh "$0" iniciar-subida "$@" &
    wait "$!"
    ;;
  iniciar-subida)
    shift
    recibo=${FFCM_AGENDA_REENTREGA_RECIBO:?}
    ler_registro "$recibo"
    test "$pid_wrapper" = "$PPID"
    cgroup=$(sed -n 's/^0:://p' "/proc/$$/cgroup")
    validar_cgroup "$cgroup"
    test "$(systemctl --user show --property=ControlGroup --value "$escopo")" = "$cgroup"
    # Publicar a posse antes de consultar o cancelamento ou executar o Supabase CLI.
    (set -C; printf '%s\n' "$cgroup" > "$recibo/subida-escopo-atestado.tmp")
    mv -T -- "$recibo/subida-escopo-atestado.tmp" "$recibo/subida-escopo-atestado"
    test ! -e "$recibo/subida-cancelada"
    exec "$raiz/scripts/local/pilha-edge-local.sh" "$@"
    ;;
  ambiente)
    recibo=${FFCM_AGENDA_REENTREGA_RECIBO:?}
    ler_registro "$recibo"
    aguardar_escopo_vazio
    inventariar_projeto > "$recibo/recursos-apos-subida"
    # rodar só pede o ambiente após a subida devolver zero.
    : > "$recibo/subida-concluida"
    exec "$raiz/scripts/local/pilha-edge-local.sh" "$@"
    ;;
  parar)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    test "${FFCM_PILHA_SLOT:-}" = 3
    test "${FFCM_PILHA_FORCAR:-}" = 0
    case "${FFCM_PILHA_PROJETO:-}" in ffcmapp-*-s3) ;; *) exit 75 ;; esac
    test "$FFCM_PILHA_DIR" = "$TMPDIR/pilha"
    recibo=${FFCM_AGENDA_REENTREGA_RECIBO:?}
    ler_registro "$recibo"
    test "$temporario" = "$TMPDIR"
    test "$projeto" = "$FFCM_PILHA_PROJETO"
    test "$pid_rodar" = "$PPID"
    # Se o escopo ainda não foi atestado, o iniciador verá o cancelamento antes do exec.
    : > "$recibo/subida-cancelada"
    test -f "$recibo/projeto-sem-recursos"
    ler_cgroup
    if ! escopo_vazio; then systemctl --user stop "$escopo"; fi
    aguardar_escopo_vazio
    remover_recursos
    ;;
  conferir-devolucao)
    recibo=${2:?}
    ler_registro "$recibo"
    ler_cgroup
    escopo_vazio
    test ! -e "$temporario"
    test ! -L "$temporario"
    grupo=0
    if [ -e "$recibo/subida-concluida" ] || [ -e "$recibo/grupo-clone" ]; then
      IFS= read -r grupo < "$recibo/grupo-clone"
      printf '%s\n' "$grupo" | grep -Eq '^[1-9][0-9]*$'
    fi
    # Testar também processos sem socket, sem enviar sinais. Zumbis já encerraram.
    processos=$(ps -eo pid=,pgid=,stat=)
    printf '%s\n' "$processos" | awk -v rodar="$pid_rodar" -v wrapper="$pid_wrapper" -v grupo="$grupo" \
      '$3 !~ /^Z/ && ($1 == rodar || $1 == wrapper || (grupo > 0 && $2 == grupo)) {exit 1}'
    ;;
  conferir-recursos)
    recibo=${2:?}
    ler_registro "$recibo"
    test -f "$recibo/projeto-sem-recursos"
    test -f "$recibo/recursos-na-baixa"
    conferir_recursos_devolvidos
    ;;
  *) exit 64 ;;
esac
