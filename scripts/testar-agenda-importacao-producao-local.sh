#!/bin/sh
# Prova da importação no esquema restaurado local, sem rede.
set -eu
projeto=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$projeto"
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# supabase/migrations/20261222100000_agenda_google_importacao.sql
# supabase/migrations/20261223130000_agenda_importacao_piloto.sql
# supabase/migrations/20261223203000_agenda_importacao_administrada.sql
# supabase/migrations/20261223210000_agenda_exclusao_piloto.sql
# supabase/migrations/20261228110000_agenda_fonte_exclusao_piloto.sql
# shellcheck disable=SC2046
set -- $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m {
  print ($NF == "20261223203000_agenda_importacao_administrada.sql" ? "supabase/tests/agenda_importacao_corte.sql" : $0)
  if ($NF == "20261223130000_agenda_importacao_piloto.sql") print "supabase/tests/agenda_corte_d8_local.sql"
}') \
  supabase/tests/agenda_importacao_producao.sql
rc=0
saida=$(CONTEINER=ffcm-ensaio-importacao-$$ PAPEL_ENSAIO=postgres bash scripts/ensaiar-esquema-producao-local.sh ensaiar supabase/referencia/producao "$@") || rc=$?
printf '%s\n' "$saida"
[ "$rc" = 0 ] || exit "$rc"
printf '%s\n' "$saida" | grep -q AGENDA_D8_ESPELHO_IMPORTACAO_RESTRITA_REVERSAO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_CONCORRENCIA_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_AUTH_NO_ACEITE_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_INSCRICAO_UNICA_E_REVOGACAO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_REVOGACAO_CONCORRENTE_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_FONTE_ADMINISTRADA_FECHADA_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_CORTE_OID_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_RLS_ISOLADA_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_REVISOES_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_FONTES_CONCORRENTES_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_EXCLUSAO_DURAVEL_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_DESPACHO_CONCORRENTE_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_DIARIO_PRIMEIRO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_EXCLUSAO_PRIMEIRO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_BASE_SEM_INSCRICAO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_FONTE_TRIO_OK
printf '%s\n' "$saida" | grep -q AGENDA_IMPORTACAO_FONTE_TRAVAS_OK
