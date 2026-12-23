#!/usr/bin/env bash
# Executar da raiz sob guarda-local.sh. A prova só usa a pilha descartável oficial.
# O coletor consome até EOF, inclusive após a primeira falha. Nunca persistir o fluxo bruto.
prova_pedido_117() {
  local destino=$1
  shift
  local -a saidas
  local runner coletor resultado
  "$@" 2>/dev/null | node scripts/e2e-conectado/pedido-familiar-coletor.mjs 2>/dev/null >"$destino/marcas"
  saidas=("${PIPESTATUS[@]}")
  runner=${saidas[0]}
  coletor=${saidas[1]}
  if (( coletor == 0 )) && [[ ! -s $destino/marcas ]]; then coletor=74; fi
  resultado=$runner
  if (( resultado == 0 )); then
    resultado=$coletor
    if (( resultado == 0 )) && ! grep -Fxq PEDIDO_PORTAL_LINK_CONECTADO_OK "$destino/marcas"; then
      resultado=65
    fi
  fi
  printf 'runner=%d coletor=%d resultado=%d\n' "$runner" "$coletor" "$resultado"
  printf 'runner=%d coletor=%d resultado=%d\n' "$runner" "$coletor" "$resultado" >"$destino/saidas" || return 74
  return "$resultado"
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  set +e  # capturar ambos os exits mesmo se o chamador usa errexit
  set -u
  umask 077
  pasta=$(mktemp -d /tmp/pedido-117.XXXXXXXX) || exit 74
  printf 'Evidência local em %s\n' "$pasta"
  export FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 FFCM_INTEGRACOES_REAIS_LOCAL=0
  prova_pedido_117 "$pasta" pnpm run pilha rodar plano -- scripts/e2e-conectado/convite-familiar-link.sh --pedidos
  exit "$?"
fi
