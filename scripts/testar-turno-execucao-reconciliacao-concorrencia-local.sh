#!/bin/sh
set -eu
preexisting_set=${1:-false}
case "$preexisting_set" in true|false) ;; *) echo "Uso: $0 [true|false]" >&2; exit 2 ;; esac
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
temporario=$(mktemp -d "/tmp/ffcm-recon.XXXXXXXX")
iniciado=0
limpar() {
  if [ "$iniciado" = 1 ]; then pg_ctl -D "$temporario/data" -m immediate -w stop >/dev/null; fi
  rm -r -- "$temporario"
}
trap limpar EXIT HUP INT TERM
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
initdb -D "$temporario/data" -U cadeia_fixture --no-instructions --auth=trust >/dev/null
pg_ctl -D "$temporario/data" -t 30 -o "-k $temporario -p 5432 -c listen_addresses= -c unix_socket_permissions=0700 -c shared_preload_libraries=pg_cron -c cron.database_name=ffcm_cadeia_local -c cron.launch_active_jobs=off" -l "$temporario/postgres.log" start >/dev/null || { cat "$temporario/postgres.log" >&2; exit 1; }
iniciado=1
createdb -h "$temporario" -p 5432 -U cadeia_fixture ffcm_cadeia_local
psql -X -h "$temporario" -p 5432 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -v barreira_preexisting_set="$preexisting_set" -q -f "$projeto/supabase/tests/turno_execucao_reconciliacao_concorrencia_local.sql"

