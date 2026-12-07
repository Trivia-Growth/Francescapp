#!/bin/sh
# Uso: scripts/local/verificar-banco.sh            suítes afetadas pelo diff contra origin/main
#      scripts/local/verificar-banco.sh --todos    todas as scripts/testar-*.sh
#      scripts/local/verificar-banco.sh <suite...> as suítes indicadas
#
# Roda as provas SQL de autorização/RLS neste servidor, cada suíte no próprio cluster
# descartável (scripts/local/pg.sh), FFCM_BANCO_PARALELO por vez (padrão 4), sob a trava
# ffcm-banco (um worker por vez na VM) e a guarda anti-produção. Mostra só as falhas, com o fim
# do log de cada uma, e o tempo total. Sai com 1 se qualquer suíte falhar.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
cd "$raiz"

if [ "${FFCM_BANCO_TRAVADO:-}" != 1 ]; then
  FFCM_BANCO_TRAVADO=1 exec "$local_dir/com-trava.sh" banco "$0" "$@"
fi

if [ "${1:-}" = --todos ]; then
  suites=$(node "$local_dir/selecionar-banco.mjs" --todos)
elif [ "$#" -gt 0 ]; then
  suites=$*
else
  suites=$(node "$local_dir/selecionar-banco.mjs")
fi
if [ -z "$suites" ]; then
  echo "verificar:banco: nenhuma suíte de banco afetada pelo diff."
  exit 0
fi

# Contêiner criado uma vez antes do paralelismo.
"$local_dir/pg.sh" true

resultados=$(mktemp -d "${TMPDIR:-/tmp}/ffcm-banco.XXXXXXXX")
# Suítes que falham (ou que preservam de propósito) deixam o cluster em $TMPDIR/ffcm-*: ~50 MB cada,
# e /tmp é tmpfs. Em 01/12/2026 eram 260 sobras (9,2 GB) e a VM ficou sem espaço. No fim desta
# rodada saem os diretórios que ELA criou; FFCM_BANCO_PRESERVAR=1 guarda para depurar.
ls -d "${TMPDIR:-/tmp}"/ffcm-* /tmp/ffcm-* 2>/dev/null | LC_ALL=C sort -u >"$resultados/antes"
limpar() {
  if [ "${FFCM_BANCO_PRESERVAR:-}" != 1 ]; then
    ls -d "${TMPDIR:-/tmp}"/ffcm-* /tmp/ffcm-* 2>/dev/null | LC_ALL=C sort -u | LC_ALL=C comm -13 "$resultados/antes" - |
      awk -v t="${TMPDIR:-/tmp}/ffcm-" '
        function ok(p) { return index($0, p) == 1 && substr($0, length(p) + 1) ~ /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/ }
        ok("/tmp/ffcm-") || ok(t)' |
      grep -v "^$resultados\$" | grep -v '/ffcm-banco\.' >"$resultados/novos" || :
    # Outra rodada em paralelo também cria diretórios ffcm-* "novos": o das suas pastas de resultado
    # (ffcm-banco.*, cada rodada apaga a sua) e o de clusters de pé (data/postmaster.pid, conferido
    # abaixo por quem enxerga o dono do diretório). Apagá-los
    # derrubava a rodada vizinha no meio ("Directory nonexistent", "connection lost").
    if [ -s "$resultados/novos" ]; then
      # Dados do cluster pertencem ao postgres do contêiner (Docker rootless): o root dele apaga.
      if docker inspect -f '{{.State.Running}}' "${FFCM_PG_CONTEINER:-ffcm-pg}" 2>/dev/null | grep -q true; then
        docker exec -i -u 0 "${FFCM_PG_CONTEINER:-ffcm-pg}" xargs sh -c 'for d; do [ -e "$d/data/postmaster.pid" ] || rm -rf -- "$d"; done' sh <"$resultados/novos" || :
      else
        xargs sh -c 'for d; do [ -e "$d/data/postmaster.pid" ] || rm -rf -- "$d"; done' sh <"$resultados/novos" 2>/dev/null || :
      fi
    fi
  fi
  rm -rf -- "$resultados"
}
trap limpar EXIT
total=$(echo "$suites" | wc -w)
inicio=$(date +%s)
echo "verificar:banco: $total suíte(s), ${FFCM_BANCO_PARALELO:-4} por vez."
# shellcheck disable=SC2016
printf '%s\n' $suites | xargs -P "${FFCM_BANCO_PARALELO:-4}" -I{} sh -c '
  nome=$(basename "$1" .sh)
  comeco=$(date +%s)
  if "$2/pg.sh" sh "$1" >"$3/$nome.log" 2>&1; then estado=ok; else estado=FALHOU; fi
  echo "$estado $(( $(date +%s) - comeco ))s $1" >>"$3/resumo"
' - {} "$local_dir" "$resultados"

# Falha conhecida e registrada (scripts/local/esperado-falhar.txt) não reprova; passar
# inesperadamente reprova, para a lista não envelhecer.
while read -r suite motivo; do
  case "$suite" in '' | \#*) continue ;; esac
  if grep -q "^FALHOU .* $suite\$" "$resultados/resumo"; then
    sed -i "s#^FALHOU \(.* $suite\)\$#ESPERADO \1#" "$resultados/resumo"
    echo "--- FALHA ESPERADA (dívida registrada): $suite — $motivo"
  elif grep -q "^ok .* $suite\$" "$resultados/resumo"; then
    sed -i "s#^ok \(.* $suite\)\$#FALHOU \1#" "$resultados/resumo"
    echo "PASSOU INESPERADAMENTE: $suite; tire-a de scripts/local/esperado-falhar.txt." >"$resultados/$(basename "$suite" .sh).log"
  fi
done <"$local_dir/esperado-falhar.txt"

# Na CI, teste Vitest *-postgres-local pulado é prova ausente, não aprovação: com
# FFCM_BANCO_SEM_PULO=1 a suíte que reportar Vitest pulado reprova.
if [ "${FFCM_BANCO_SEM_PULO:-}" = 1 ]; then
  for log in "$resultados"/*.log; do
    [ -e "$log" ] || continue
    if grep -qE '^ +Tests +.*[0-9]+ skipped' "$log"; then
      suite=$(basename "$log" .log)
      sed -i "s#^ok \(.* scripts/$suite.sh\)\$#FALHOU \1#" "$resultados/resumo"
      echo "VITEST PULADO: há teste postgres-local pulado em scripts/$suite.sh" >>"$log"
    fi
  done
fi

falhas=$(grep -c '^FALHOU' "$resultados/resumo" || :)
esperadas=$(grep -c '^ESPERADO' "$resultados/resumo" || :)
sort -k2 -n -r -t' ' "$resultados/resumo" | sed -n '/^FALHOU/p' | while read -r _ tempo suite; do
  echo "--- FALHOU ($tempo): $suite"
  tail -n 25 "$resultados/$(basename "$suite" .sh).log"
done
echo "verificar:banco: $((total - falhas - esperadas))/$total ok, $esperadas falha(s) esperada(s), em $(( $(date +%s) - inicio ))s."
if [ "${FFCM_BANCO_TEMPOS:-}" != '' ]; then sort -t' ' -k2 -n -r "$resultados/resumo" >"$FFCM_BANCO_TEMPOS"; fi
# Migration ainda não aplicada em produção também é ensaiada sobre o esquema real de produção.
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
novas=$(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m')
if [ -n "$novas" ] || [ "${1:-}" = --todos ]; then
  "$local_dir/base-producao.sh" || falhas=$((falhas + 1))
fi
[ "$falhas" = 0 ]
