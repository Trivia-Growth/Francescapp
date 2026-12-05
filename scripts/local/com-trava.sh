#!/bin/sh
# Uso: scripts/local/com-trava.sh <recurso> <comando> [argumentos...]
#
# Limita recursos pesados por trava na VM e roda o comando com prioridade baixa de CPU e disco.
# O recurso testes tem FFCM_TESTES_MAX vagas (padrão 2); os demais têm uma.
# Espera até FFCM_TRAVA_ESPERA segundos (padrão 900) e sai com 75 sem rodar nada se não puder entrar.
set -eu
if [ "$#" -lt 2 ]; then
  echo "uso: $0 <recurso> <comando> [argumentos...]" >&2
  exit 64
fi
recurso=$1
shift
case "$recurso" in
  *[!a-z0-9-]* | '') echo "com-trava: recurso inválido: $recurso" >&2; exit 64 ;;
esac
command -v flock >/dev/null 2>&1 || { echo "com-trava: flock indisponível" >&2; exit 69; }
runtime=${XDG_RUNTIME_DIR:-/tmp}
trava="$runtime/ffcm-$recurso.lock"

ocupar_testes() {
  slot=1
  while [ "$slot" -le "$maximo" ]; do
    arquivo=$trava
    [ "$slot" = 1 ] || arquivo="$runtime/ffcm-testes-$slot.lock"
    # O 8 mantém a vaga em todos os descendentes, inclusive sob outra trava no descritor 9.
    exec 8>>"$arquivo"
    flock -n 8 && return 0
    exec 8>&-
    slot=$((slot + 1))
  done
  return 1
}

esperar_testes() {
  local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
  . "$local_dir/memoria-local.sh"
  maximo=${FFCM_TESTES_MAX:-2}
  case "$maximo" in
    [1-9] | [1-9][0-9] | [1-9][0-9][0-9]) ;;
    *) echo "com-trava: FFCM_TESTES_MAX precisa estar entre 1 e 999." >&2; exit 64 ;;
  esac
  prazo=${FFCM_TRAVA_ESPERA:-900}
  limite=$(( $(date +%s) + prazo ))
  teto_cpu=${FFCM_CPU_PSI_MAX:-40}
  avisado=
  while :; do
    cpu=$(sed -n 's/^some avg10=\([0-9.]*\).*/\1/p' "${FFCM_PSI_CPU:-/proc/pressure/cpu}" 2>/dev/null || :)
    if [ -n "$cpu" ] && ! awk -v c="$cpu" -v m="$teto_cpu" 'BEGIN {exit !(c <= m)}'; then
      motivo="CPU pressionada (PSI cpu some avg10 $cpu > $teto_cpu)"
    elif [ -r "${FFCM_MEMINFO:-/proc/meminfo}" ] && ! memoria_ok; then
      motivo="memória pressionada ($(memoria_texto))"
    elif ocupar_testes; then
      return 0
    else
      motivo="as $maximo vagas estão ocupadas"
    fi
    if [ "$(date +%s)" -ge "$limite" ]; then
      echo "com-trava: OCUPADO: ffcm-testes: $motivo; desisti após ${prazo}s." >&2
      exit 75
    fi
    [ -n "$avisado" ] || { echo "com-trava: ffcm-testes: $motivo; esperando a vez." >&2; avisado=1; }
    sleep 2
  done
}
# Reentrância: um descendente de quem já detém a trava (ex.: pilha.sh subir chamando
# pilha-edge-local.sh, que também a pede) segue sem travar de novo. Sem isto ele abria outro
# descritor do mesmo arquivo e esperava o próprio pai até estourar o prazo. O marcador vai pelo
# ambiente, que só os descendentes herdam: outro worker continua bloqueado.
marcador="FFCM_TRAVA_DETIDA_$(printf '%s' "$recurso" | tr 'a-z-' 'A-Z_')"
eval "detida=\${$marcador:-}"
if [ "$recurso" = testes ]; then
  if [ "$detida" != 1 ]; then
    esperar_testes
  else
    # Um wrapper anterior a este semáforo já segura a trava histórica (vaga 1).
    slot=${FFCM_TESTES_SLOT:-1}
  fi
  FFCM_TESTES_SLOT=$slot
  FFCM_TRAVA_DETIDA_TESTES=1
  FFCM_PROVA_CELULAR_PORTA=$((26000 + slot))
  FFCM_PROVA_DEMONSTRACAO_PORTA=$((27000 + slot))
  FFCM_TESTES_SAIDA="test-results/slot-$slot"
  export FFCM_TESTES_SLOT FFCM_TRAVA_DETIDA_TESTES FFCM_TESTES_SAIDA
  export FFCM_PROVA_CELULAR_PORTA FFCM_PROVA_DEMONSTRACAO_PORTA
  [ "$detida" != 1 ] || exec "$@"
  echo "com-trava: ffcm-testes: vaga $slot, portas $FFCM_PROVA_CELULAR_PORTA (celular) e $FFCM_PROVA_DEMONSTRACAO_PORTA (demonstração), $PWD." >&2
elif [ "$detida" != 1 ]; then
  # O descritor 9 fica aberto no comando executado: a trava dura até ele terminar.
  exec 9>>"$trava"
  if ! flock -w "${FFCM_TRAVA_ESPERA:-900}" 9; then
    echo "com-trava: OCUPADO: outro worker usa ffcm-$recurso ($trava)" >&2
    exit 75
  fi
  eval "$marcador=1; export $marcador"
fi
if command -v ionice >/dev/null 2>&1; then
  exec nice -n 10 ionice -c3 "$@"
fi
exec nice -n 10 "$@"
