#!/bin/sh
# Delegação exclusiva para este ensaio. A baixa não procura nem sinaliza quem escuta a porta.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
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
    # `rodar` já criou o diretório e o trap, mas o primeiro comando de subida ainda não rodou.
    (set -C; printf '%s\n' "$TMPDIR" "$FFCM_PILHA_PROJETO" "$PPID" "$$" > "$recibo/clone-registrado")
    "$raiz/scripts/local/pilha-edge-local.sh" "$@"
    : > "$recibo/subida-concluida"
    ;;
  ambiente) exec "$raiz/scripts/local/pilha-edge-local.sh" "$@" ;;
  parar)
    test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
    test "${FFCM_PILHA_SLOT:-}" = 3
    test "${FFCM_PILHA_FORCAR:-}" = 0
    case "${FFCM_PILHA_PROJETO:-}" in ffcmapp-*-s3) ;; *) exit 75 ;; esac
    test "$FFCM_PILHA_DIR" = "$TMPDIR/pilha"
    config="$FFCM_PILHA_DIR/supabase/config.toml"
    test -f "$config"
    grep -Fxq "project_id = \"$FFCM_PILHA_PROJETO\"" "$config"
    cd "$FFCM_PILHA_DIR"
    exec "$raiz/scripts/local/guarda-local.sh" supabase stop --project-id "$FFCM_PILHA_PROJETO" --no-backup
    ;;
  conferir-devolucao)
    recibo=${2:?}
    test -s "$recibo/clone-registrado"
    {
      IFS= read -r temporario
      IFS= read -r projeto
      IFS= read -r pid_rodar
      IFS= read -r pid_subir
    } < "$recibo/clone-registrado"
    case "$temporario" in /*/rodar.????????) ;; *) exit 75 ;; esac
    case "$projeto" in ffcmapp-*-s3) ;; *) exit 75 ;; esac
    printf '%s\n' "$pid_rodar" "$pid_subir" | awk '!/^[1-9][0-9]*$/{exit 1}'
    test ! -e "$temporario"
    test ! -L "$temporario"
    grupo=0
    if [ -e "$recibo/subida-concluida" ] || [ -e "$recibo/grupo-clone" ]; then
      IFS= read -r grupo < "$recibo/grupo-clone"
      printf '%s\n' "$grupo" | grep -Eq '^[1-9][0-9]*$'
    fi
    # Testar também processos sem socket, sem enviar sinais. Zumbis já encerraram.
    processos=$(ps -eo pid=,pgid=,stat=)
    printf '%s\n' "$processos" | awk -v rodar="$pid_rodar" -v subir="$pid_subir" -v grupo="$grupo" \
      '$3 !~ /^Z/ && ($1 == rodar || $1 == subir || (grupo > 0 && $2 == grupo)) {exit 1}'
    ;;
  *) exit 64 ;;
esac
