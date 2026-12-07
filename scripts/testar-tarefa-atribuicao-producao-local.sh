#!/bin/sh
# Tarefas atribuídas por conta (20261214800000, decisões de 06/12/2026), provadas sobre o esquema
# de produção restaurado (supabase/referencia/producao) mais todas as migrations ainda não
# aplicadas lá, num PostgreSQL Supabase descartável sem rede. Migrations como `postgres`.
# Prova: supabase/tests/tarefa_atribuicao_producao.sql (fases A a D, desfeita no fim).
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/tarefa_atribuicao_producao.sql
rc=0
# Contêiner próprio: o verificar:banco roda suítes em paralelo e o nome padrão é compartilhado.
saida=$(CONTEINER=ffcm-ensaio-ta-$$ PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in FASE_A_POSITIVAS_OK FASE_B_NEGATIVAS_OK FASE_C_REVOGACAO_OK FASE_D_ADMIN_LEITURA_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
