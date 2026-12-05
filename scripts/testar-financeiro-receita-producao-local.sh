#!/bin/sh
# J12a · contrato, cobrança e recebimento da família (20261208800000 e 20261208800100), provados
# sobre o esquema de produção restaurado (supabase/referencia/producao) mais todas as migrations
# ainda não aplicadas lá, num PostgreSQL Supabase descartável sem rede. Migrations como `postgres`
# (NOSUPERUSER), como no db push. Prova: supabase/tests/financeiro_receita_producao.sql (fases A a
# D, desfeita no fim).
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/financeiro_receita_producao.sql
# A inclusão é condicional para o ensaio também funcionar em revisões anteriores à J12b.
# supabase/migrations/20261209300000_financeiro_nota_fiscal.sql
# supabase/tests/financeiro_notas_fiscais_producao.sql
rc=0
saida=$(PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in FASE_A_FINANCEIRO_REGISTRA_OK FASE_B_RETIFICACAO_HISTORICO_OK FASE_C_NEGATIVAS_OK FASE_C2_REVOGACAO_OK FASE_C3_REGRAS_OK \
  FASE_D_PRIVILEGIOS_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done

if [ -f supabase/migrations/20261209300000_financeiro_nota_fiscal.sql ]; then
  printf '%s\n' "$saida" | grep -q J12B_SQL_OK || { echo 'MARCA_AUSENTE: J12B_SQL_OK'; exit 1; }
fi
