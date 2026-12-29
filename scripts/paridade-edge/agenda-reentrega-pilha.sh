#!/bin/sh
# O adaptador roda apenas dentro do cgroup atestado pelo supervisor externo.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd -P)
. "$raiz/scripts/paridade-edge/agenda-reentrega-recursos.sh"
test "${FFCM_AGENDA_ADMISSAO:-}" = 1
test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1
test "${FFCM_PILHA_SLOT:-}" = 3
test "$FFCM_PILHA_DIR" = "$TMPDIR/pilha"
recibo=${FFCM_AGENDA_REENTREGA_RECIBO:?}
dono="$XDG_RUNTIME_DIR/ffcm-pilha-3.dono"
grep -Fxq "worktree=$raiz" "$dono"
grep -Fxq "recibo=$recibo" "$dono"
grep -Fxq 'baixa=externa' "$dono"
grep -Fxq "projeto=$FFCM_PILHA_PROJETO" "$dono"
grep -Fxq "dir=$FFCM_PILHA_DIR" "$dono"
test "$(sed -n 's/^0:://p' "/proc/$$/cgroup")" = "$(cat "$recibo/escopo-atestado")"
test ! -e "$recibo/cancelar-ensaio"
projeto=$FFCM_PILHA_PROJETO
temporario=$TMPDIR
case "$1" in
  subir)
    test "$2" = plano
    (set -C; printf '%s\n' "$temporario" "$projeto" "$PPID" "$$" > "$recibo/clone-registrado")
    inventariar_projeto > "$recibo/recursos-admissao"
    test ! -s "$recibo/recursos-admissao"
    : > "$recibo/projeto-sem-recursos"
    case "${FFCM_AGENDA_PERFIL:-}" in
      bootstrap-local|bootstrap-isolado) set -- "$@" --so-bootstrap ;;
    esac
    exec "$raiz/scripts/local/pilha-edge-local.sh" "$@"
    ;;
  ambiente)
    inventariar_projeto > "$recibo/recursos-apos-subida"
    exportacoes=$("$raiz/scripts/local/pilha-edge-local.sh" ambiente)
    : > "$recibo/subida-concluida"
    printf '%s\n' "$exportacoes"
    ;;
  *) exit 64 ;;
esac
