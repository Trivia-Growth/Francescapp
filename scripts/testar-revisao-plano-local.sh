#!/bin/sh
set -eu
scripts=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
"$scripts/testar-acessos-gerenciados-local.sh" "$scripts/../supabase/tests/revisao_plano_local.sql"
"$scripts/testar-acessos-gerenciados-local.sh" "$scripts/../supabase/tests/revisao_plano_com_j4_local.sql"
echo 'Revisão do plano: provas SQL com e sem o papel de Meus casos passaram.'
