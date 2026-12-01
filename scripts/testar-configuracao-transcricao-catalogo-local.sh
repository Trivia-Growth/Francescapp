#!/bin/sh
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
temporario=$(mktemp -d "${TMPDIR:-/tmp}/ffcm-catalogo-transcricao.XXXXXXXX")
iniciado=0
limpar() {
 if [ "$iniciado" = 1 ]; then pg_ctl -D "$temporario/data" -m immediate -w stop >/dev/null; fi
 rm -r -- "$temporario"
}
trap limpar EXIT HUP INT TERM
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGPASSWORD PGPASSFILE PGSERVICE PGSERVICEFILE PGOPTIONS
initdb -D "$temporario/data" -U catalogo_fixture --no-instructions --auth=trust >/dev/null
pg_ctl -D "$temporario/data" -t 30 -o "-k $temporario -p 55464 -c listen_addresses= -c unix_socket_permissions=0700" -l "$temporario/postgres.log" start >/dev/null
iniciado=1
createdb -h "$temporario" -p 55464 -U catalogo_fixture ffcm_cadeia_local
psql -X -h "$temporario" -p 55464 -U catalogo_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -v migration_path="$projeto/supabase/migrations/20261125060000_configuracao_transcricao_catalogo.sql" -q -f "$projeto/supabase/tests/configuracao_transcricao_catalogo_local.sql" >/dev/null
