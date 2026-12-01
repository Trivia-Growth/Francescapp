#!/bin/sh
set -eu
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGPASSFILE PGSERVICE PGSERVICEFILE PGOPTIONS
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
diretorio=$(mktemp -d /tmp/ffcm-expiracao-real.XXXXXXXX)
iniciado=0
encerrar() {
 resultado=$?
 trap - EXIT HUP INT TERM
 if [ "$iniciado" -eq 1 ]; then pg_ctl -D "$diretorio/data" -m fast -w stop >/dev/null || resultado=1; fi
 printf 'Cluster descartável preservado em %s\n' "$diretorio" >&2
 exit "$resultado"
}
trap encerrar EXIT
trap 'exit 1' HUP INT TERM
initdb -D "$diretorio/data" -U cadeia_fixture -A trust --no-locale >/dev/null
pg_ctl -D "$diretorio/data" -o "-k $diretorio -p 55434 -c listen_addresses= -c unix_socket_permissions=0700" -l "$diretorio/postgres.log" -w start >/dev/null
iniciado=1
createdb -h "$diretorio" -p 55434 -U cadeia_fixture ffcm_cadeia_local
psql -X -q -v ON_ERROR_STOP=1 -h "$diretorio" -p 55434 -U cadeia_fixture -d ffcm_cadeia_local -f "$raiz/supabase/tests/expiracao_real_local.sql"
