#!/bin/sh
# Exportação só do CM responsável vigente e da Administradora (20261214700000, decisão do dono de
# 06/12/2026), provada sobre o esquema de produção restaurado (supabase/referencia/producao) mais
# todas as migrations ainda não aplicadas lá, num PostgreSQL Supabase descartável sem rede.
# Migrations como `postgres` (NOSUPERUSER), como no db push.
# Prova: supabase/tests/exportacao_cm_responsavel_producao.sql (fases A e B, desfeita no fim).
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/exportacao_cm_responsavel_producao.sql
rc=0
# Contêiner próprio: o verificar:banco roda suítes em paralelo e o nome padrão é compartilhado.
saida=$(CONTEINER=ffcm-ensaio-excm-$$ PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in FASE_A_POSITIVAS_OK FASE_B_NEGATIVAS_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
