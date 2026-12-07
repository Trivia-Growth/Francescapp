#!/bin/sh
# Provas SQL da pré-anamnese sobre o esquema descartável de produção, sem dados e sem rede.
set -eu
cd "$(dirname "$0")/.."
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# Inclui supabase/migrations/20261215500000_pre_anamnese_link.sql na cadeia atual.
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/pre_anamnese_producao.sql
resultado=$(CONTEINER=ffcm-ensaio-pa-$$ PAPEL_ENSAIO=postgres \
  bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@" 2>&1) || {
    printf '%s\n' "$resultado" >&2
    exit 1
  }
for marca in PRE_ANAMNESE_PERFIS_E_TRANSACOES_OK PRE_ANAMNESE_GRANTS_E_ATESTADO_OK; do
  printf '%s\n' "$resultado" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
