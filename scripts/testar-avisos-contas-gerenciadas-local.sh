#!/bin/sh
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
exec "$projeto/scripts/testar-acessos-gerenciados-local.sh" \
  "$projeto/supabase/tests/avisos_contas_gerenciadas_local.sql"
