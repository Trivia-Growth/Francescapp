#!/bin/sh
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
"$raiz/scripts/testar-acessos-gerenciados-local.sh" "$raiz/supabase/tests/busca_global_local.sql"
