#!/bin/sh
# [TESTE] Executar somente em janela, contra a referência descartável, sem dados reais.
set -eu
cd "$(dirname "$0")/.."
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/cadastro_relato_portal_producao.sql
resultado=$(CONTEINER=ffcm-ensaio-crp-$$ PAPEL_ENSAIO=postgres \
  bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@" 2>&1) || {
    printf '%s\n' "$resultado" >&2
    exit 1
  }
printf '%s\n' "$resultado" | grep -q 'CADASTRO_RELATO_PORTAL_AUTORIZACAO_OK' ||
  { echo 'MARCA_AUSENTE: CADASTRO_RELATO_PORTAL_AUTORIZACAO_OK'; exit 1; }
