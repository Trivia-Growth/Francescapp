#!/bin/sh
# Restaura o esquema de referência e prova a 3A, a reexecução e a reversão.
# Para ensaiar com o Plano #353 ainda em outra branch, passe sua migration
# como arquivo SQL no checkout local, antes da migration da 3A.
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
alvo=supabase/migrations/20261219400000_aviso_vinculo_profissional.sql
prova=supabase/tests/aviso_vinculo_profissional_producao.sql
reversao=supabase/drafts/rollback_aviso_vinculo_profissional.sql
anteriores=$(ls supabase/migrations/*.sql |
  awk -F/ -v m="$maxima" -v a=20261219400000 'substr($NF,1,14) > m && substr($NF,1,14) < a')
# shellcheck disable=SC2086
exec scripts/local/base-producao.sh $anteriores "$@" "$alvo" "$alvo" "$prova" "$reversao" "$alvo" "$prova"
