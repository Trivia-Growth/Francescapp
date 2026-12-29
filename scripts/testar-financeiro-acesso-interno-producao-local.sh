#!/bin/sh
# Login por e-mail e senha do perfil Financeiro (20261210100000), provado sobre o esquema de
# produção restaurado (supabase/referencia/producao) mais todas as migrations ainda não aplicadas
# lá, num PostgreSQL Supabase descartável sem rede. Migrations como `postgres` (NOSUPERUSER), como
# no db push. Prova: supabase/tests/financeiro_acesso_interno_producao.sql (fases A a F, desfeita
# no fim). A fase E da prova do #219 encadeia esta reversão antes da dela (suíte própria).
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/financeiro_acesso_interno_producao.sql
rc=0
# Contêiner próprio: o verificar:banco roda suítes em paralelo e o nome padrão é compartilhado.
saida=$(CONTEINER=ffcm-ensaio-fai-$$ PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in CONTAGEM_VIGENTE_OK FASE_A_CRIACAO_E_ENTRADA_OK FASE_B_FINANCEIRO_SEM_CLINICO_OK FASE_C_PROFISSIONAL_INTERNO_E_TURNO_OK \
  FASE_D_REVOGACAO_OK FASE_E_CONVERSAO_COERENTE_OK FASE_F_FREIO_OK FASE_F_REVERSAO_OK \
  FAI_REVERSAO_COM_CONTAS_FINANCEIRO; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
