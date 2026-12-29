#!/bin/sh
# Apenas o ensaio descartável, no mesmo esquema das provas #348 e #375.
# supabase/migrations/20261223121700_pedido_familiar.sql
# supabase/tests/pedido_familiar_producao.sql
# supabase/tests/pedido_familiar_reversao_producao.sql
# supabase/tests/pedido_familiar_concorrencia_local.sql
set -eu
cd "$(dirname "$0")/.."
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
case "${1:-}" in
  --reversao)
    set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
      supabase/tests/pedido_familiar_reversao_producao.sql
    exec scripts/local/base-producao.sh "$@" ;;
  '') ;;
  *) echo 'Uso: testar-pedido-familiar-producao-local.sh [--reversao]' >&2; exit 2 ;;
esac
# Concorrência sempre por último: a fixture precisa de commit para as sessões dblink.
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/jornada_convite_familiar_producao.sql \
  supabase/tests/convite_familiar_link_producao.sql \
  supabase/tests/pedido_familiar_reversao_producao.sql \
  supabase/tests/pedido_familiar_producao.sql \
  supabase/tests/pedido_familiar_concorrencia_local.sql
exec scripts/local/base-producao.sh "$@"
