#!/bin/sh
# [TESTE] Executar somente em janela, contra a referência descartável, sem dados reais.
set -eu
cd "$(dirname "$0")/.."
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
set --
for arquivo in supabase/migrations/*.sql; do
  nome=${arquivo##*/}
  versao=${nome%%_*}
  [ "$versao" -gt "$maxima" ] || continue
  case "$versao" in
    20261219410000) set -- "$@" supabase/tests/cadastro_relato_portal_aplicacao.sql ;;
    *) set -- "$@" "$arquivo" ;;
  esac
done
set -- "$@" supabase/tests/cadastro_relato_portal_producao.sql \
  supabase/tests/cadastro_relato_portal_concorrencia.sql
resultado=$(CONTEINER=ffcm-ensaio-crp-$$ PAPEL_ENSAIO=postgres \
  bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@" 2>&1) || {
    printf '%s\n' "$resultado" >&2
    exit 1
  }
for marca in CATALOGO AUTORIZACAO CONCORRENCIA; do
  printf '%s\n' "$resultado" | grep -q "CADASTRO_RELATO_PORTAL_${marca}_OK" ||
    { echo "MARCA_AUSENTE: CADASTRO_RELATO_PORTAL_${marca}_OK"; exit 1; }
done
