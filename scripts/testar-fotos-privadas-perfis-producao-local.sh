#!/bin/sh
# Prova no esquema descartável de supabase/migrations/20261219600000_fotos_privadas_perfis.sql.
# Sequência: migrations anteriores ainda não aplicadas em produção; fotografia do catálogo; migration;
# prova (desfeita no fim); reversão de supabase/drafts (recusada com foto vigente, aceita com descarte
# declarado, repetida) conferida contra a fotografia; reaplicação; prova de novo; migrations posteriores.
set -eu
cd "$(dirname "$0")/.."
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
alvo=supabase/migrations/20261219600000_fotos_privadas_perfis.sql
antes=$(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" -v a=20261219600000 'substr($NF,1,14) > m && substr($NF,1,14) < a')
depois=$(ls supabase/migrations/*.sql | awk -F/ -v a=20261219600000 'substr($NF,1,14) > a')
# shellcheck disable=SC2086
set -- $antes supabase/tests/fotos_privadas_perfis_antes_ensaio.sql "$alvo" supabase/tests/fotos_privadas_perfis_producao.sql \
  supabase/tests/fotos_privadas_perfis_reversao_ensaio.sql "$alvo" supabase/tests/fotos_privadas_perfis_producao.sql $depois
resultado=$(CONTEINER=ffcm-ensaio-foto-$$ PAPEL_ENSAIO=postgres \
  bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@" 2>&1) || {
    printf '%s\n' "$resultado" >&2
    exit 1
  }
falta=
for marca in FOTO_ANTES_OK FOTO_REVERSAO_COM_FOTOS FOTO_REVERSAO_GUARDA_OK FOTO_REVERSAO_OK; do
  printf '%s\n' "$resultado" | grep -q "$marca" || falta="$falta $marca"
done
[ "$(printf '%s\n' "$resultado" | grep -c FOTOS_PRIVADAS_PERFIS_OK)" = 2 ] || falta="$falta FOTOS_PRIVADAS_PERFIS_OK(2x)"
[ -z "$falta" ] || {
  printf '%s\n' "$resultado" >&2
  echo "MARCA_AUSENTE:$falta" >&2
  exit 1
}
printf '%s\n' FOTO_REVERSAO_OK FOTOS_PRIVADAS_PERFIS_OK
