#!/bin/sh
set -eu
scripts=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
"$scripts/testar-acessos-gerenciados-local.sh" "$scripts/../supabase/tests/modelos_plano_situacao_inicial_local.sql"
