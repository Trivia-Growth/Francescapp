#!/bin/sh
# Nome da equipe nas listas da Administração (20261219200000), provado sobre o esquema de produção
# restaurado (supabase/referencia/producao) mais as migrations ainda não aplicadas lá, num
# PostgreSQL Supabase descartável sem rede. Migrations como `postgres` (NOSUPERUSER), como no db push.
# Sequência: fotografia de antes; migration duas vezes (reexecução); prova
# (supabase/tests/nome_equipe_producao.sql, desfeita no fim); reversão em transação única conferida
# contra a fotografia; reaplicação; prova de novo; migrations posteriores.
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
alvo=supabase/migrations/20261219200000_nome_equipe.sql
antes=$(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" -v a=20261219200000 'substr($NF,1,14) > m && substr($NF,1,14) < a')
depois=$(ls supabase/migrations/*.sql | awk -F/ -v a=20261219200000 'substr($NF,1,14) > a')
# shellcheck disable=SC2086
set -- $antes supabase/tests/nome_equipe_antes_producao.sql "$alvo" "$alvo" supabase/tests/nome_equipe_producao.sql \
  supabase/tests/nome_equipe_reversao_producao.sql "$alvo" supabase/tests/nome_equipe_producao.sql $depois
rc=0
saida=$(PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in NM_ANTES_OK NM_FASE_1_COMPATIVEL_OK NM_FASE_2_LISTAS_COM_NOME_OK NM_FASE_3_CONVITE_OK NM_FASE_4_CORRECAO_OK \
  NM_FASE_5_NEGATIVAS_OK NM_FASE_6_ACESSO_DIRETO_OK NM_REVERSAO_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
[ "$(printf '%s\n' "$saida" | grep -c NM_FASE_6_ACESSO_DIRETO_OK)" = 2 ] || { echo "PROVA_APOS_REAPLICAR_AUSENTE"; exit 1; }
