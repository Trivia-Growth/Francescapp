#!/bin/sh
# Revogar e reativar conta gerenciada (20261212500000), provado sobre o esquema de produção
# restaurado (supabase/referencia/producao) mais todas as migrations ainda não aplicadas lá, num
# PostgreSQL Supabase descartável sem rede. Migrations como `postgres` (NOSUPERUSER), como no db push.
# Provas: supabase/tests/revogar_conta_gerenciada_producao.sql (fases A a F, desfeita no fim) e
# supabase/tests/revogar_conta_gerenciada_concorrencia_producao.sql (duas Administradoras ao mesmo tempo).
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/revogar_conta_gerenciada_producao.sql \
  supabase/tests/revogar_conta_gerenciada_concorrencia_producao.sql \
  supabase/tests/revogar_conta_gerenciada_rollback_producao.sql
rc=0
saida=$(PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in RV_FASE_A_NEGATIVAS_OK RV_FASE_B_REVOGACAO_E_QUEDA_OK RV_FASE_C_CONSULTA_OK \
  RV_FASE_D_REATIVACAO_OK RV_FASE_E_PROTECOES_OK RV_FASE_F_ACESSO_DIRETO_OK RV_CONCORRENCIA_OK RV_ROLLBACK_DESFAZ_OK RV_ROLLBACK_REAPLICA_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
