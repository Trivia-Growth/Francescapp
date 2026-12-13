#!/bin/sh
# Prova no esquema descartável de supabase/migrations/20261219100000_fotos_privadas_perfis.sql.
set -eu
cd "$(dirname "$0")/.."
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/fotos_privadas_perfis_producao.sql
resultado=$(CONTEINER=ffcm-ensaio-foto-$$ PAPEL_ENSAIO=postgres \
  bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@" 2>&1) || {
    printf '%s\n' "$resultado" >&2
    exit 1
  }
printf '%s\n' "$resultado" | grep -q FOTOS_PRIVADAS_PERFIS_OK || {
  printf '%s\n' "$resultado" >&2
  exit 1
}
printf '%s\n' FOTOS_PRIVADAS_PERFIS_OK
