#!/bin/sh
# Prova da importação no esquema restaurado local, sem rede.
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# supabase/migrations/20261218100100_agenda_google_importacao.sql
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/agenda_importacao_producao.sql
rc=0
saida=$(CONTEINER=ffcm-ensaio-importacao-$$ PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_CONCORRENCIA_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_AUTH_NO_ACEITE_OK
