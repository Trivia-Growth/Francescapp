#!/bin/sh
# Prova da sequência de convite sobre o esquema de referência, com stand-ins Auth fictícios.
# supabase/migrations/20261219220000_prova_tentativa_convite_familiar.sql
# supabase/migrations/20261219220001_reconciliar_convite_familiar.sql
# supabase/migrations/20261219220002_serializar_materializacao_familiar.sql
# supabase/tests/jornada_convite_familiar_producao.sql
# supabase/tests/jornada_convite_familiar_concorrencia_local.sql
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$raiz"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/jornada_convite_familiar_producao.sql \
  supabase/tests/jornada_convite_familiar_concorrencia_local.sql
exec scripts/local/base-producao.sh "$@"
