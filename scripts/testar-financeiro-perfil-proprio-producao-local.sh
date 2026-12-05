#!/bin/sh
# Perfil de conta `financeiro` (20261206400000), provado sobre o esquema de produção restaurado
# (supabase/referencia/producao) mais todas as migrations ainda não aplicadas lá, num PostgreSQL
# Supabase descartável sem rede. Migrations como `postgres` (NOSUPERUSER), como no db push.
# Provas: supabase/tests/financeiro_perfil_proprio_producao.sql (fases A a E, desfeita no fim) e
# supabase/tests/financeiro_perfil_concorrencia_producao.sql (duas conexões reais, nas duas ordens).
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/financeiro_perfil_proprio_producao.sql \
  supabase/tests/financeiro_perfil_concorrencia_producao.sql
rc=0
# Contêiner próprio: o verificar:banco roda suítes em paralelo e o nome padrão é compartilhado.
saida=$(CONTEINER=ffcm-ensaio-fp-$$ PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in FASE_A_FINANCEIRO_TODOS_OS_CASOS_OK FASE_B_SEM_ACESSO_CLINICO_OK FASE_C_NEGATIVAS_OK \
  FASE_D_CONVERSAO_OK FASE_E_REVERSAO_OK CONCORRENCIA_ORDEM_1_OK CONCORRENCIA_ORDEM_2_OK \
  CONCORRENCIA_GATILHO_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
