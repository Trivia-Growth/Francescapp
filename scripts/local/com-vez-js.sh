#!/bin/sh
# Uso: scripts/local/com-vez-js.sh <comando> [argumentos...]
#
# Semáforo leve para trabalho JS pesado na VM compartilhada (Vitest, tsc/typecheck, deno check):
# no máximo FFCM_JS_MAX comandos ao mesmo tempo (padrão 2), um por lugar (travas
# ffcm-js-1..N). Antes de ocupar um lugar, espera a CPU desafogar: com pressão PSI de CPU
# (/proc/pressure/cpu, some avg10) acima de FFCM_CPU_PSI_MAX (padrão 40), não começa. Espera a vez
# até FFCM_TRAVA_ESPERA segundos (padrão 900), consultando a cada FFCM_JS_INTERVALO (padrão 2), e
# sai com 75 sem rodar nada, como com-trava.sh. Exporta VITEST_MAX_WORKERS=4 se não houver valor
# (o Vitest 4 aplica a variável por cima do config) e roda com prioridade baixa de CPU e disco.
#
# Passa direto, sem fila: na CI (CI definido), sem flock (macOS) e dentro de outro comando que já
# tem a vez (FFCM_JS_VEZ_DETIDA=1, herdado só pelos descendentes). Guia:
# docs/processo/pilhas-locais.md.
set -eu
if [ "$#" -lt 1 ]; then
  echo "uso: $0 <comando> [argumentos...]" >&2
  exit 64
fi
VITEST_MAX_WORKERS=${VITEST_MAX_WORKERS:-4}
export VITEST_MAX_WORKERS
if [ "${FFCM_JS_VEZ_DETIDA:-}" = 1 ] || [ -n "${CI:-}" ] || ! command -v flock >/dev/null 2>&1; then
  exec "$@"
fi
maximo=${FFCM_JS_MAX:-2}
case "$maximo" in '' | *[!0-9]* | 0) echo "com-vez-js: FFCM_JS_MAX precisa ser inteiro positivo." >&2; exit 64 ;; esac
teto_cpu=${FFCM_CPU_PSI_MAX:-40}
runtime=${XDG_RUNTIME_DIR:-/tmp}
limite=$(( $(date +%s) + ${FFCM_TRAVA_ESPERA:-900} ))
avisado=

# Ocupa o primeiro lugar livre no descritor 9, que fica aberto no comando: a vez dura até ele sair.
ocupar() {
  k=1
  while [ "$k" -le "$maximo" ]; do
    exec 9>>"$runtime/ffcm-js-$k.lock"
    flock -n 9 && return 0
    exec 9>&-
    k=$((k + 1))
  done
  return 1
}

while :; do
  cpu=$(sed -n 's/^some avg10=\([0-9.]*\).*/\1/p' "${FFCM_PSI_CPU:-/proc/pressure/cpu}" 2>/dev/null || :)
  if [ -n "$cpu" ] && ! awk -v c="$cpu" -v m="$teto_cpu" 'BEGIN {exit !(c <= m)}'; then
    motivo="CPU pressionada (PSI cpu some avg10 $cpu > $teto_cpu)"
  elif ocupar; then
    break
  else
    motivo="os $maximo lugares de JS pesado estão ocupados"
  fi
  if [ "$(date +%s)" -ge "$limite" ]; then
    echo "com-vez-js: OCUPADO: $motivo; desisti após ${FFCM_TRAVA_ESPERA:-900}s." >&2
    exit 75
  fi
  [ -n "$avisado" ] || { echo "com-vez-js: $motivo; esperando a vez." >&2; avisado=1; }
  sleep "${FFCM_JS_INTERVALO:-2}"
done
FFCM_JS_VEZ_DETIDA=1
export FFCM_JS_VEZ_DETIDA
if command -v ionice >/dev/null 2>&1; then
  exec nice -n 10 ionice -c3 "$@"
fi
exec nice -n 10 "$@"
