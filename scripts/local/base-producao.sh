#!/bin/sh
# Uso: scripts/local/base-producao.sh [migration...]
#
# Ensaio de migrations sobre o ESQUEMA REAL de produção (supabase/referencia/producao): restaura
# o dump revisado na mesma imagem de produção, aplica o complemento (buckets, cron desligado,
# papel de login do cofre), confere o inventário e roda por cima, como postgres, as migrations
# indicadas ou, sem argumentos, todas com versão maior que versao-maxima.txt (as que ainda não
# estão em produção) e, depois delas, as provas supabase/tests/*_producao.sql. Sem rede; sob
# a trava ffcm-banco e a guarda anti-produção.
#
# A cadeia do zero não serve de base: há migrations numeradas fora da ordem em que produção as
# aplicou (docs/processo/divida-cadeia-migrations.md).
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
cd "$raiz"
if [ "${FFCM_BANCO_TRAVADO:-}" != 1 ]; then
  FFCM_BANCO_TRAVADO=1 exec "$local_dir/com-trava.sh" banco "$0" "$@"
fi
referencia=supabase/referencia/producao
if [ "$#" -eq 0 ]; then
  maxima=$(cat "$referencia/versao-maxima.txt")
  set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
    $(ls supabase/tests/*_producao.sql 2>/dev/null)
fi
echo "base-producao: esquema de produção + $# arquivo(s) (migrations novas e provas *_producao)."
PAPEL_ENSAIO=postgres exec "$local_dir/guarda-local.sh" bash scripts/ensaiar-esquema-producao-local.sh ensaiar "$referencia" "$@"
