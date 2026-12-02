#!/bin/sh
# Profissional sem vínculo não lê nem grava encaminhamento, orientação, plano de cuidado (e a
# reserva da composição) e plano de crise (20261202140000), provado sobre o esquema de produção
# restaurado (supabase/referencia/producao) num PostgreSQL Supabase descartável sem rede. A fase A
# é a contraprova: o esquema vivo admite o profissional sem vínculo.
# Prova: supabase/tests/coordenacao_plano_vinculo_producao_local.sql
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
rc=0
saida=$(bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao \
  supabase/tests/coordenacao_plano_vinculo_producao_local.sql) || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
printf '%s\n' "$saida" | grep -q 'FASE_A_CONTRAPROVA_DEFEITO_OK' && printf '%s\n' "$saida" | grep -q 'FASE_B_VINCULO_OK' && printf '%s\n' "$saida" | grep -q 'FASE_C1_IMPACTO_OK' && printf '%s\n' "$saida" | grep -q 'FASE_C2_REVERSAO_OK'
