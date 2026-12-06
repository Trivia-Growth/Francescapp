#!/bin/sh
# Orca 27 · prova conectada de revogar e reativar conta interna, na pilha DESCARTÁVEL:
#   FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/revogar-conta.sh
# Opcional: FFCM_E2E_EVIDENCIAS=/caminho/absoluto para as capturas a 390 e 1440 px.
# Item 32 (renovação com verificação local; a renovação gira com menos de 180 s de vida):
#   FFCM_PILHA_ES256=1 FFCM_PILHA_JWT_EXPIRY=175 FFCM_TOKEN_LOCAL=true FFCM_PILHA_SUPAVISOR=1 \
#     pnpm run pilha rodar plano -- scripts/e2e-conectado/revogar-conta.sh
# Sobe a agregadora `api` (Deno) e o servidor local com o build do web, aplica as migrations
# novas e roda revogar-conta.mjs. Só chaves da pilha local; nada remoto.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
: "${FFCM_PILHA_PROJETO:?rode dentro de pnpm run pilha rodar plano -- ...}"
local=scripts/local
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
segredo=$( (cd "${FFCM_PILHA_DIR:?}" && supabase status -o env 2>/dev/null) |
  sed -n 's/^\(SERVICE_ROLE_KEY\|SECRET_KEY\)="\{0,1\}\([^"]*\)"\{0,1\}$/\2/p' | head -1)
[ -n "$segredo" ] || { echo 'revogar-conta: chave de serviço da pilha local indisponível.' >&2; exit 69; }
export FFCM_SUPABASE_AUTH_SECRET_KEY="$segredo"
[ -f web/dist/index.html ] || pnpm run -s build:web
log=$(mktemp)
servidor=
limpar() {
  status=$?
  [ -z "$servidor" ] || kill "$servidor" 2>/dev/null || :
  [ "$status" = 0 ] || tail -n 30 "$log" >&2
  rm -f -- "$log"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
FFCM_PROVA_EDGE_FUNCAO=api FFCM_PILHA_COFRE=pooler "$local/pilha.sh" servir api \
  FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_ACESSOS_ATIVADOS=true \
  FFCM_PACIENTES_ATIVADO=true FFCM_SUPABASE_AUTH_SECRET_KEY="$segredo" \
  FFCM_TOKEN_LOCAL="${FFCM_TOKEN_LOCAL:-}" >"$log" 2>&1 9>&- &
servidor=$!
for _ in $(seq 1 60); do
  grep -q 'servidor-local:' "$log" && break
  kill -0 "$servidor" 2>/dev/null || { cat "$log" >&2; exit 1; }
  sleep 1
done
grep -q 'servidor-local:' "$log" || { echo 'revogar-conta: servidor local não subiu.' >&2; exit 69; }
if [ "${FFCM_TOKEN_LOCAL:-}" = true ]; then
  # Item 32: `/api/auth/*` vai à Edge `auth` (regra da Netlify), fora da agregadora servida
  # acima. Uma segunda Deno com a `auth` real, numa porta livre, na mesma origem do app.
  origem_app=$(sed -n 's|^servidor-local: \(http[s]*://localhost:[0-9]*\).*|\1|p' "$log" | head -1)
  porta_auth=$(node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
  FFCM_EDGE_PORTA=$porta_auth "$local/pilha-edge-local.sh" servir auth FFCM_APP_ORIGIN="$origem_app" \
    FFCM_AUTH_ATIVADO=true FFCM_TOKEN_LOCAL=true >/dev/null
  export FFCM_PROVA_AUTH_BASE="http://127.0.0.1:$porta_auth"
  # Só a Deno da `auth`; `pilha-edge-local.sh parar` derrubaria a pilha inteira.
  trap 'pid=$(ss -Hltpn "sport = :$porta_auth" | grep -o "pid=[0-9]*" | cut -d= -f2); [ -z "$pid" ] || kill $pid; limpar' EXIT
fi
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/revogar-conta.mjs
