#!/bin/sh
set -eu
scripts=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec "$scripts/testar-acessos-gerenciados-local.sh" "$scripts/../supabase/tests/portal_familia_local.sql"
