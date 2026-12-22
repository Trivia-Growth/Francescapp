#!/bin/sh
# Prova do convite por link copiável sobre o esquema de referência de produção.
# supabase/migrations/20261221100000_convite_familiar_link.sql
# supabase/drafts/20261221100000_convite_familiar_link_rollback.sql
# supabase/tests/convite_familiar_link_producao.sql
# supabase/tests/convite_familiar_link_reversao_producao.sql
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$raiz"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/jornada_convite_familiar_producao.sql \
  supabase/tests/convite_familiar_link_producao.sql \
  supabase/tests/convite_familiar_link_reversao_producao.sql
exec scripts/local/base-producao.sh "$@"
