#!/bin/sh
# J5 e J6 (FR-104, FR-105): banco efêmero com as migrations reais. Rodar via scripts/local/com-trava.sh ffcm-banco.
set -eu
scripts=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec "$scripts/testar-acessos-gerenciados-local.sh" "$scripts/../supabase/tests/compromissos_caso_local.sql"
