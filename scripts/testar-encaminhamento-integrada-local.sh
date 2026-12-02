#!/bin/sh
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
temporario=$(mktemp -d "${TMPDIR:-/tmp}/ffcm-enc-integrada.XXXXXXXX")
iniciado=0
limpar() {
  if [ "$iniciado" = 1 ]; then pg_ctl -D "$temporario/data" -m immediate -w stop >/dev/null; fi
  rm -r -- "$temporario"
}
trap limpar EXIT HUP INT TERM
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS
initdb -D "$temporario/data" -U cadeia_fixture --no-instructions --auth=trust >/dev/null
pg_ctl -D "$temporario/data" -t 30 -o "-k $temporario -p 55441 -c listen_addresses= -c unix_socket_permissions=0700" -l "$temporario/postgres.log" start >/dev/null
iniciado=1
createdb -h "$temporario" -p 55441 -U cadeia_fixture ffcm_cadeia_local
# Fundação + fixtures da anamnese (usuários, concessões e paciente já prontos) e as migrations
# de encaminhamento. O cenário SQL de encaminhamento_operacoes_local.sql não roda aqui: ele
# deixaria registros gravados e quebraria a asserção de "lista inicial vazia" do vitest.
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/tests/anamnese_operacoes_local.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261117100000_encaminhamento_versoes_privadas.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261117110000_encaminhamento_operacoes_privadas.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261117120000_grant_encaminhamento_teste.sql"
# A migration instala as duas operações juntas, com donos e policies independentes.
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261117130000_orientacao_versoes_privadas.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261117140000_orientacao_operacoes_privadas.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261111160000_admissao_familiar_privada.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261124130000_orientacao_visibilidade.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261124140000_orientacao_familia_privada.sql"
psql -X -h "$temporario" -p 55441 -U cadeia_fixture -d ffcm_cadeia_local -v ON_ERROR_STOP=1 -q -f "$projeto/supabase/migrations/20261202130000_idempotencia_criacao_orientacao_encaminhamento.sql"
cd "$projeto"
FFCM_PG_SOCKET="$temporario" pnpm exec vitest run netlify/functions/_shared/encaminhamento-postgres-local.test.ts --reporter=minimal --silent=passed-only
