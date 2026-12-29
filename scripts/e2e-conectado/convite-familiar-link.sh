#!/bin/sh
# Prova conectada do convite da família por link copiável (sem e-mail): HTTP e tela.
# FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/convite-familiar-link.sh
# Acrescente --pedidos para o roteiro do Portal (117), no mesmo lote descartável.
# Qualquer slot. Não sobe caixa de e-mail: o link é a única entrega.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
[ -n "${FFCM_PILHA_SLOT:-}" ] && [ -n "${FFCM_PILHA_PROJETO:-}" ] && [ -n "${FFCM_PILHA_DIR:-}" ] || {
  echo 'Esta prova exige uma pilha descartável (pnpm run pilha rodar).' >&2
  exit 64
}
desloc=$(( (FFCM_PILHA_SLOT - 1) * 20 ))
local=scripts/local
roteiro=convite-familiar-link
if [ "${1:-}" = --pedidos ]; then
  case "$FFCM_PILHA_DIR" in */rodar.*/pilha) ;; *) exit 64 ;; esac
  roteiro=pedido-familiar
  umask 077
  export VITE_FFCM_AUTH_FAMILIAR_ATIVADO=true
  export FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_ACESSO_PACIENTE_ATIVADO=true
  export FFCM_BARREIRA_ACESSO_ATIVADA=true FFCM_CONSULTA_VINCULOS_ATIVA=true
fi
# Apenas o roteiro 117 produz o protocolo de diagnóstico. Nenhuma saída do serviço.
marcar_pedido() {
  if [ "$roteiro" = pedido-familiar ]; then
    ponto=$1
    printf 'PEDIDO_0_INFRA_ANTES_%s\n' "$ponto"
  fi
}
falha_pedido() {
  if [ "$1" != 0 ] && [ "$roteiro" = pedido-familiar ]; then
    printf 'PEDIDO_0_INFRA_FALHOU_%s\n' "$ponto"
  fi
}
marcar_pedido MIGRAR
if [ "$roteiro" = pedido-familiar ]; then trap 'falha_pedido "$?"' EXIT; fi
"$local/pilha-edge-local.sh" migrar
ambiente=$("$local/pilha-edge-local.sh" ambiente)
eval "$ambiente"
export FFCM_SUPABASE_AUTH_SECRET_KEY="${FFCM_PROVA_SERVICE_ROLE_KEY:?chave local ausente}"
export FFCM_E2E_AUTH_PORTA=$((55429 + desloc))
export FFCM_APP_ORIGIN="http://localhost:${FFCM_SERVIDOR_LOCAL_PORTA:?porta do servidor local}"
marcar_pedido BUILD
pnpm run -s build:web
log=$(mktemp)
log_auth=$(mktemp)
servidor=
auth_subiu=
limpar() {
  status=$?
  falha_pedido "$status"
  [ -z "$servidor" ] || kill "$servidor" 2>/dev/null || :
  if [ "$status" != 0 ] && [ "$roteiro" = convite-familiar-link ]; then
    tail -n 25 "$log" >&2
    tail -n 15 "$log_auth" >&2
  fi
  [ -z "$auth_subiu" ] || FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" parar >/dev/null 2>&1 || :
  rm -f -- "$log" "$log_auth"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true
export FFCM_CONVITE_FAMILIAR_ATIVO=true FFCM_CONVITE_FAMILIAR_LINK_ATIVO=true
export FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_EQUIPE_ATIVA=true FFCM_ACESSOS_ATIVADOS=true
marcar_pedido SERVICOS
FFCM_PILHA_COFRE=pooler "$local/pilha.sh" servir api >"$log" 2>&1 9>&- &
servidor=$!
auth_subiu=sim
FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" servir auth \
  "FFCM_APP_ORIGIN=$FFCM_APP_ORIGIN" FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=$((55425 + desloc)) \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= >"$log_auth" 2>&1
for _ in $(seq 1 60); do
  grep -q 'servidor-local:' "$log" && break
  kill -0 "$servidor" 2>/dev/null || exit 1
  sleep 1
done
grep -q 'servidor-local:' "$log"
if [ "$roteiro" = pedido-familiar ]; then
  export FFCM_PROVA_AUTH_BASE="http://127.0.0.1:$FFCM_E2E_AUTH_PORTA"
  export FFCM_PROVA_API_BASE="$FFCM_PROVA_EDGE_BASE"
  # Não publicar erros brutos de Playwright, psql ou do servidor com link/corpo.
  unset DEBUG PWDEBUG
  marcar_pedido RUNNER
  "$local/com-trava.sh" testes "$local/guarda-local.sh" \
    node --experimental-transform-types --no-warnings scripts/e2e-conectado/pedido-familiar.mjs 2>/dev/null || {
      status=$?
      echo "PEDIDO_RUNNER_FALHOU exit=$status" >&2
      exit "$status"
    }
  exit 0
fi
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/convite-familiar-link.mjs
