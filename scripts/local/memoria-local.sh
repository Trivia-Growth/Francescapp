# Funções de guarda de memória da VM, carregadas por pilha.sh e com-trava.sh.

# "<MemAvailable MB> <swap usado %> <PSI some avg10, ou - sem /proc/pressure>"
memoria() {
  psi=$(sed -n 's/^some avg10=\([0-9.]*\).*/\1/p' "${FFCM_PSI:-/proc/pressure/memory}" 2>/dev/null || :)
  awk -v psi="${psi:--}" '/^MemAvailable:/{d = int($2 / 1024)} /^SwapTotal:/{t = $2} /^SwapFree:/{f = $2}
    END {printf "%d %d %s\n", d, (t > 0) ? int((t - f) * 100 / t) : 0, psi}' "${FFCM_MEMINFO:-/proc/meminfo}"
}
memoria_texto() { memoria | awk '{print "MemAvailable " $1 " MB, swap " $2 "%, PSI some avg10 " $3}'; }
# Pilha nova sobe com MemAvailable >= FFCM_PILHA_MEM_MIN_MB e pressão de memória (PSI some avg10)
# <= FFCM_PILHA_PSI_MAX. Swap ocupado sozinho não bloqueia: o Linux deixa páginas velhas no swap
# com RAM sobrando. Sem /proc/pressure, swap > FFCM_PILHA_SWAP_MAX % só bloqueia junto com
# MemAvailable < FFCM_PILHA_MEM_FOLGA_MB.
memoria_ok() {
  set -- $(memoria)
  [ "$1" -ge "${FFCM_PILHA_MEM_MIN_MB:-4096}" ] || return 1
  if [ "$3" != - ]; then
    awk -v p="$3" -v m="${FFCM_PILHA_PSI_MAX:-10}" 'BEGIN {exit !(p <= m)}'
  else
    [ "$2" -le "${FFCM_PILHA_SWAP_MAX:-80}" ] || [ "$1" -ge "${FFCM_PILHA_MEM_FOLGA_MB:-8192}" ]
  fi
}
