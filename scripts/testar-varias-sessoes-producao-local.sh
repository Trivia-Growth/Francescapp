#!/bin/sh
# Várias sessões por conta (20261216510000), provado sobre o esquema de produção restaurado
# (supabase/referencia/producao) mais todas as migrations ainda não aplicadas lá, num PostgreSQL
# Supabase descartável sem rede. Migrations como `postgres` (NOSUPERUSER), como no db push.
# Prova: supabase/tests/varias_sessoes_producao.sql (fases 1 a 7, com 3b, 3c e 3d, desfeita no fim).
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/varias_sessoes_producao.sql
rc=0
saida=$(PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in VS_FASE_1_CONVIVEM_OK VS_FASE_2_SAIDA_DE_UMA_OK VS_FASE_3_TETO_OK VS_FASE_3B_TECNICA_OK VS_FASE_3B_ADMISSAO_ATOMICA_OK VS_FASE_3C_AVISOS_E_PODA_OK VS_FASE_3D_LEGADO_SEM_ADMISSAO_OK VS_FASE_4_PERFIL_OK VS_FASE_4B_GOOGLE_WORKSPACE_OK \
  VS_FASE_5_REVOGACAO_OK VS_FASE_6_VINCULO_OK VS_FASE_7_ACESSO_DIRETO_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
