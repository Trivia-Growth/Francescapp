#!/bin/sh
# Uso: scripts/local/comparar-esquema-producao.sh [arquivo-de-saída]
#
# Compara o esquema que as migrations do repositório produzem (cadeia do zero, sem
# superusuário, na ordem real de produção) com o esquema real de produção
# (supabase/referencia/producao). Ambos passam pelo mesmo inventário de catálogo
# (supabase/tests/inventario_esquema_local.sql); a saída lista só as linhas que diferem:
# "< " existe só na cadeia, "> " só em produção. Sem rede; sob a trava ffcm-banco.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
cd "$raiz"
if [ "${FFCM_BANCO_TRAVADO:-}" != 1 ]; then
  FFCM_BANCO_TRAVADO=1 exec "$local_dir/com-trava.sh" banco "$0" "$@"
fi
trabalho=$(mktemp -d)
conteiner=ffcm-ensaio-comparar-$$
export CONTEINER=$conteiner
trap 'rm -rf -- "$trabalho"; docker rm -f "$conteiner" >/dev/null 2>&1 || :' EXIT
saida=${1:-/dev/stdout}

FFCM_CADEIA_ORDEM=producao FFCM_CADEIA_INVENTARIO="$trabalho/cadeia.txt" \
  "$local_dir/pg.sh" sh scripts/testar-cadeia-migrations-sem-superusuario-local.sh >"$trabalho/cadeia.log" 2>&1 ||
  { tail -5 "$trabalho/cadeia.log"; echo "comparar: a cadeia não aplicou." >&2; exit 1; }
MANTER=1 "$local_dir/guarda-local.sh" bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao >"$trabalho/base.log" 2>&1 ||
  { tail -5 "$trabalho/base.log"; echo "comparar: a base de produção não restaurou." >&2; exit 1; }
docker exec "$conteiner" psql -X -U supabase_admin -h localhost -d postgres -At -v ON_ERROR_STOP=1 \
  -f /repo/supabase/tests/inventario_esquema_local.sql >"$trabalho/producao.txt"

LC_ALL=C sort "$trabalho/cadeia.txt" >"$trabalho/c"
LC_ALL=C sort "$trabalho/producao.txt" >"$trabalho/p"
{
  echo "# cadeia: $(wc -l <"$trabalho/c") objetos; produção: $(wc -l <"$trabalho/p") objetos"
  LC_ALL=C comm -23 "$trabalho/c" "$trabalho/p" | sed 's/^/< /'
  LC_ALL=C comm -13 "$trabalho/c" "$trabalho/p" | sed 's/^/> /'
} >"$saida"
echo "comparar: $(LC_ALL=C comm -3 "$trabalho/c" "$trabalho/p" | wc -l) linha(s) divergentes." >&2
