#!/bin/sh
# FFCM_PILHA_SLOT=1 FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/jornada-convite-familiar.sh
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
[ "${FFCM_PILHA_SLOT:-}" = 1 ] && [ "${FFCM_PILHA_PROJETO:-}" = ffcmapp ] && [ -n "${FFCM_PILHA_DIR:-}" ] || {
  echo 'Esta prova exige o slot descartável com caixa local.' >&2
  exit 64
}
verificar_porta_mailpit() {
  ocupacao=$(ss -Hlnpt 'sport = :55424')
  [ -z "$ocupacao" ] && return 0
  printf '%s\n' 'A porta 55424 do Mailpit já está ocupada.' "$ocupacao" >&2
  docker ps --format '{{.Names}} {{.Ports}}' | grep ':55424->' >&2 || :
  return 75
}
verificar_porta_mailpit
local=scripts/local
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
export FFCM_SUPABASE_AUTH_SECRET_KEY="${FFCM_PROVA_SERVICE_ROLE_KEY:?chave local ausente}"
export FFCM_E2E_AUTH_PORTA=55429 FFCM_SERVIDOR_LOCAL_PORTA=55427
export FFCM_APP_ORIGIN=http://localhost:55427
pnpm run -s build:web
log=$(mktemp)
log_auth=$(mktemp)
servidor=
auth_subiu=
caixa_id=
limpar() {
  status=$?
  [ -z "$servidor" ] || kill "$servidor" 2>/dev/null || :
  if [ "$status" != 0 ]; then
    tail -n 25 "$log" >&2
    tail -n 15 "$log_auth" >&2
    docker exec supabase_db_ffcmapp psql -XAtq -U supabase_admin -d postgres -c \
      "select c.estado, c.prova_modo, c.tentativa_envio_id is not null, a.email_confirmed_at is not null,
        nullif(a.encrypted_password,'') is not null, count(*) from identidade.convite_familiar c
        left join auth.users a on a.id=c.prova_usuario_id group by 1,2,3,4,5" >&2 || :
  fi
  [ -z "$caixa_id" ] || docker stop "$caixa_id" >/dev/null 2>&1 || :
  [ -z "$auth_subiu" ] || FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" parar >/dev/null 2>&1 || :
  rm -f -- "$log" "$log_auth"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# O runner omite o Mailpit para baratear as outras provas. Aqui a caixa é exclusiva da prova.
verificar_porta_mailpit
if caixa_id=$(docker run --pull=never --rm -d --cap-drop ALL -p 127.0.0.1:55424:8025 \
  -e MP_UI_BIND_ADDR=0.0.0.0:8025 -e MP_SMTP_BIND_ADDR=127.0.0.1:1025 \
  -e MP_ALLOWED_HOSTS=127.0.0.1 -e MP_DISABLE_VERSION_CHECK=true -e MP_MAX_MESSAGES=30 \
  public.ecr.aws/supabase/mailpit:v1.31.3); then
  :
else
  status=$?
  verificar_porta_mailpit || :
  exit "$status"
fi
for _ in $(seq 1 20); do
  curl -fsS http://127.0.0.1:55424/api/v1/messages >/dev/null && break
  sleep 1
done
curl -fsS http://127.0.0.1:55424/api/v1/messages >/dev/null
export FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_CONVITE_FAMILIAR_ATIVO=true
export FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_EQUIPE_ATIVA=true FFCM_ACESSOS_ATIVADOS=true
FFCM_PILHA_COFRE=pooler "$local/pilha.sh" servir api >"$log" 2>&1 9>&- &
servidor=$!
auth_subiu=sim
FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" servir auth \
  "FFCM_APP_ORIGIN=$FFCM_APP_ORIGIN" FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= >"$log_auth" 2>&1
for _ in $(seq 1 60); do
  grep -q 'servidor-local:' "$log" && break
  kill -0 "$servidor" 2>/dev/null || exit 1
  sleep 1
done
grep -q 'servidor-local:' "$log"
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/jornada-convite-familiar.mjs
