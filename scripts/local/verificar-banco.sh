#!/bin/sh
# Uso: scripts/local/verificar-banco.sh            suítes afetadas pelo diff contra origin/main
#      scripts/local/verificar-banco.sh --todos    todas as scripts/testar-*.sh
#      scripts/local/verificar-banco.sh <suite...> as suítes indicadas
#
# Roda as provas SQL de autorização/RLS neste servidor, cada suíte no próprio cluster
# descartável (scripts/local/pg.sh), FFCM_BANCO_PARALELO por vez (padrão 4), sob a trava
# ffcm-banco (um worker por vez na VM) e a guarda anti-produção. Mostra só as falhas, com o fim
# do log de cada uma, e o tempo total. Sai com 1 se qualquer suíte falhar.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
cd "$raiz"

if [ "${FFCM_BANCO_TRAVADO:-}" != 1 ]; then
  FFCM_BANCO_TRAVADO=1 exec "$local_dir/com-trava.sh" banco "$0" "$@"
fi

if [ "${1:-}" = --todos ]; then
  suites=$(node "$local_dir/selecionar-banco.mjs" --todos)
elif [ "$#" -gt 0 ]; then
  suites=$*
else
  suites=$(node "$local_dir/selecionar-banco.mjs")
fi
if [ -z "$suites" ]; then
  echo "verificar:banco: nenhuma suíte de banco afetada pelo diff."
  exit 0
fi

# Contêiner criado uma vez antes do paralelismo.
"$local_dir/pg.sh" true

resultados=$(mktemp -d "${TMPDIR:-/tmp}/ffcm-banco.XXXXXXXX")
trap 'rm -rf -- "$resultados"' EXIT
total=$(echo "$suites" | wc -w)
inicio=$(date +%s)
echo "verificar:banco: $total suíte(s), ${FFCM_BANCO_PARALELO:-4} por vez."
# shellcheck disable=SC2016
printf '%s\n' $suites | xargs -P "${FFCM_BANCO_PARALELO:-4}" -I{} sh -c '
  nome=$(basename "$1" .sh)
  comeco=$(date +%s)
  if "$2/pg.sh" sh "$1" >"$3/$nome.log" 2>&1; then estado=ok; else estado=FALHOU; fi
  echo "$estado $(( $(date +%s) - comeco ))s $1" >>"$3/resumo"
' - {} "$local_dir" "$resultados"

falhas=$(grep -c '^FALHOU' "$resultados/resumo" || :)
sort -k2 -n -r -t' ' "$resultados/resumo" | sed -n '/^FALHOU/p' | while read -r _ tempo suite; do
  echo "--- FALHOU ($tempo): $suite"
  tail -n 25 "$resultados/$(basename "$suite" .sh).log"
done
echo "verificar:banco: $((total - falhas))/$total ok em $(( $(date +%s) - inicio ))s."
if [ "${FFCM_BANCO_TEMPOS:-}" != '' ]; then sort -t' ' -k2 -n -r "$resultados/resumo" >"$FFCM_BANCO_TEMPOS"; fi
[ "$falhas" = 0 ]
