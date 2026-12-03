#!/usr/bin/env bash
# Execute na raiz do checkout de prova, com os dois builds locais e o laboratório vazio.
set -eu
build=$(realpath "$1")
base=$(realpath "$2")
lab=$(realpath "$3")
case "$lab" in "$HOME"/.cache/ffcm-fatia1.*) ;; *) exit 64 ;; esac
test "$(findmnt -n -o FSTYPE -T "$lab")" = ext4
test -r "$build/index.html"
test -r "$base/index.html"
test ! -e "$lab/pilha"
if test -e web/dist || test -L web/dist; then
  echo 'web/dist precisa estar ausente no checkout de prova.' >&2
  exit 64
fi

# Reutiliza a subida, verificação de loopback e limpeza da prova de Detalhe.
umask 077
export FFCM_PROVA_TURNO_BASE="$base"
export FFCM_PROVA_TURNO_RECEITA="$(pwd)/scripts/prova-celular"
receita="$lab/meu-turno-laboratorio.sh"
python3 -c '
import pathlib, sys

template = pathlib.Path("scripts/prova-celular/detalhe-francescato-conectado.sh").read_text()
original = '\''receita=$(dirname "$(realpath "$0")")'\''
assert template.count(original) == 1
assert template.count("detalhe-francescato-conectado.mjs") == 1
pathlib.Path(sys.argv[1]).write_text(
    template.replace(original, '\''receita="$FFCM_PROVA_TURNO_RECEITA"'\'')
    .replace("detalhe-francescato-conectado.mjs", "meu-turno-conectado.mjs")
)
' "$receita"
chmod 700 "$receita"
exec scripts/local/guarda-local.sh "$receita" "$build" "$lab"
