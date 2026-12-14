#!/bin/sh
# Diário: retificação mantém a audiência (20261219500000), provado sobre o esquema de produção
# restaurado (supabase/referencia/producao) mais as migrations ainda não aplicadas lá, num
# PostgreSQL Supabase descartável sem rede. Migrations como `postgres` (NOSUPERUSER), como no db push.
# Sequência: contraprova no esquema vivo (o defeito existe); fotografia de antes; migration duas
# vezes (reexecução); prova (desfeita no fim); reversão em transação única conferida contra a
# fotografia; contraprova de novo (o defeito volta: a reversão é completa); reaplicação; prova de
# novo; migrations posteriores.
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
alvo=supabase/migrations/20261219500000_diario_retificacao_mantem_audiencia.sql
antes=$(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" -v a=20261219500000 'substr($NF,1,14) > m && substr($NF,1,14) < a')
depois=$(ls supabase/migrations/*.sql | awk -F/ -v a=20261219500000 'substr($NF,1,14) > a')
t=supabase/tests
# shellcheck disable=SC2086
set -- $antes $t/diario_retificacao_audiencia_contraprova.sql $t/diario_retificacao_audiencia_antes_ensaio.sql \
  "$alvo" "$alvo" $t/diario_retificacao_audiencia_producao.sql $t/diario_retificacao_audiencia_reversao_ensaio.sql \
  $t/diario_retificacao_audiencia_contraprova.sql "$alvo" $t/diario_retificacao_audiencia_producao.sql $depois
rc=0
saida=$(PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in DR_CONTRAPROVA_DEFEITO_OK DR_ANTES_OK DR_FASE_1_RESTRINGIR_RECUSADO_OK DR_FASE_2_AMPLIAR_RECUSADO_OK \
  DR_FASE_3_MESMA_AUDIENCIA_OK DR_FASE_4_RASCUNHO_LIVRE_OK DR_FASE_5_LEITURAS_OK DR_FASE_5B_RETIFICACAO_DE_RETIFICACAO_OK DR_REVERSAO_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
[ "$(printf '%s\n' "$saida" | grep -c DR_CONTRAPROVA_DEFEITO_OK)" = 2 ] || { echo "CONTRAPROVA_APOS_REVERTER_AUSENTE"; exit 1; }
[ "$(printf '%s\n' "$saida" | grep -c DR_FASE_5_LEITURAS_OK)" = 2 ] || { echo "PROVA_APOS_REAPLICAR_AUSENTE"; exit 1; }
[ "$(printf '%s\n' "$saida" | grep -c 'DR_CONTAGEM restringidos=1 familia=1')" = 2 ] || { echo "CONTAGEM_DO_RELEASE_DIVERGENTE"; exit 1; }
