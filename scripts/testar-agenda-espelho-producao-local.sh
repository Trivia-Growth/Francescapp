#!/bin/sh
# Prova do item 38 no esquema restaurado, sem rede e sem acesso ao Google.
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# Migrations alcançadas pela seleção do verificar:banco:
# supabase/migrations/20261217100000_agenda_google_espelho.sql
# supabase/migrations/20261217100100_agenda_google_espelho_oauth.sql
# supabase/migrations/20261217100200_agenda_google_espelho_cron.sql
# supabase/migrations/20261223210000_agenda_exclusao_piloto.sql
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m') \
  supabase/tests/agenda_espelho_producao.sql
rc=0
saida=$(CONTEINER=ffcm-ensaio-espelho-$$ PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
for marca in AGENDA_ESPELHO_AUTORIZACAO_OK AGENDA_ESPELHO_FILA_OK AGENDA_ESPELHO_REVOGACAO_OK AGENDA_ESPELHO_CONCORRENCIA_OK AGENDA_ESPELHO_OBSERVACAO_DURAVEL_OK AGENDA_ESPELHO_PROVISAO_ISOLADA_OK AGENDA_ESPELHO_PRAZO_SEM_ENVIO_OK; do
  printf '%s\n' "$saida" | grep -q "$marca" || { echo "MARCA_AUSENTE: $marca"; exit 1; }
done
