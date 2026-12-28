#!/bin/sh
# Delegação exclusiva para este ensaio. A baixa não procura nem sinaliza quem escuta a porta.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)

ler_registro() {
  {
    IFS= read -r temporario && IFS= read -r projeto && IFS= read -r pid_rodar &&
      IFS= read -r pid_wrapper
  } < "$1/clone-registrado" || return 1
  case "$temporario" in /*/rodar.????????) ;; *) return 75 ;; esac
  case "$projeto" in ffcmapp-*-s3) ;; *) return 75 ;; esac
  printf '%s\n' "$pid_rodar" "$pid_wrapper" | awk '!/^[1-9][0-9]*$/{exit 1}'
}

ler_sessao_subida() {
  IFS=' ' read -r sessao_subida inicio_subir < "$1/subida-sessao" || return 1
  printf '%s\n' "$sessao_subida" "$inicio_subir" | awk '!/^[1-9][0-9]*$/{exit 1}'
}

inicio_processo() {
  awk '{sub(/^.*\) /, ""); print $20}' "/proc/$1/stat"
}

processos_subida() {
  processos=$(ps -eo sid=,pgid=,stat=) || return 1
  printf '%s\n' "$processos" | awk -v subida="$sessao_subida" \
    '$1 == subida && $2 > 0 && $3 !~ /^Z/ {print $2}' | sort -u
}

encerrar_subida() {
  for sinal in TERM KILL; do
    ativos=$(processos_subida) || return 1
    [ -n "$ativos" ] || return 0
    # Se o PID do líder ainda existe, confirmar que é o mesmo antes de sinalizar.
    if [ -e "/proc/$sessao_subida/stat" ]; then
      atual=$(inicio_processo "$sessao_subida") || return 1
      [ "$atual" = "$inicio_subir" ] || return 1
    fi
    # A sessão pode sobreviver ao líder e conter mais de um grupo.
    for grupo in $ativos; do kill "-$sinal" "-$grupo" 2>/dev/null || :; done
    for tentativa in 1 2 3 4 5; do
      ativos=$(processos_subida) || return 1
      [ -n "$ativos" ] || return 0
      sleep 0.2
    done
  done
  ativos=$(processos_subida) || return 1
  test -z "$ativos"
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
    # Manter o wrapper no grupo de rodar e esperar de forma interrompível.
    trap 'exit 130' INT
    trap 'exit 143' TERM
    setsid sh "$0" iniciar-subida "$@" &
    wait "$!"
    ;;
  iniciar-subida)
    shift
    recibo=${FFCM_AGENDA_REENTREGA_RECIBO:?}
    ler_registro "$recibo"
    test "$pid_wrapper" = "$PPID"
    sessao=$(ps -o sid= -p "$$" | tr -d ' ')
    test "$sessao" = "$$"
    inicio=$(inicio_processo "$$")
    # Publicar a sessão atomicamente antes de consultar o cancelamento ou executar a subida.
    (set -C; printf '%s %s\n' "$$" "$inicio" > "$recibo/subida-sessao.tmp")
    mv -T -- "$recibo/subida-sessao.tmp" "$recibo/subida-sessao"
    test ! -e "$recibo/subida-cancelada"
    exec "$raiz/scripts/local/pilha-edge-local.sh" "$@"
    ;;
  ambiente)
    recibo=${FFCM_AGENDA_REENTREGA_RECIBO:?}
    ler_registro "$recibo"
    ler_sessao_subida "$recibo"
    ativos=$(processos_subida)
    test -z "$ativos"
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
    # Se a sessão ainda não foi publicada, o iniciador verá o cancelamento antes do exec.
    : > "$recibo/subida-cancelada"
    if [ -e "$recibo/subida-sessao" ]; then
      ler_sessao_subida "$recibo"
      encerrar_subida
    fi
    config="$FFCM_PILHA_DIR/supabase/config.toml"
    test -f "$config"
    grep -Fxq "project_id = \"$FFCM_PILHA_PROJETO\"" "$config"
    cd "$FFCM_PILHA_DIR"
    exec "$raiz/scripts/local/guarda-local.sh" supabase stop --project-id "$FFCM_PILHA_PROJETO" --no-backup
    ;;
  conferir-devolucao)
    recibo=${2:?}
    ler_registro "$recibo"
    ler_sessao_subida "$recibo"
    test ! -e "$temporario"
    test ! -L "$temporario"
    grupo=0
    if [ -e "$recibo/subida-concluida" ] || [ -e "$recibo/grupo-clone" ]; then
      IFS= read -r grupo < "$recibo/grupo-clone"
      printf '%s\n' "$grupo" | grep -Eq '^[1-9][0-9]*$'
    fi
    # Testar também processos sem socket, sem enviar sinais. Zumbis já encerraram.
    processos=$(ps -eo pid=,sid=,pgid=,stat=)
    printf '%s\n' "$processos" | awk -v rodar="$pid_rodar" -v wrapper="$pid_wrapper" -v subir="$sessao_subida" -v grupo="$grupo" \
      '$4 !~ /^Z/ && ($1 == rodar || $1 == wrapper || $2 == subir || (grupo > 0 && $3 == grupo)) {exit 1}'
    ;;
  *) exit 64 ;;
esac
