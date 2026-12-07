#!/bin/sh
# FR-125 · prova conectada do assistente "Dar acesso a alguém" por perfil, na pilha DESCARTÁVEL:
#   FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/dar-acesso.sh
# Opcional: FFCM_E2E_EVIDENCIAS=/caminho/absoluto para as capturas a 390 e 1440 px.
# Sobe a agregadora `api` (Deno) e o servidor local com o build do web, aplica as migrations
# novas e roda dar-acesso.mjs. Só chaves da pilha local; nada remoto.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
: "${FFCM_PILHA_PROJETO:?rode dentro de pnpm run pilha rodar plano -- ...}"
local=scripts/local
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
segredo=$( (cd "${FFCM_PILHA_DIR:?}" && supabase status -o env 2>/dev/null) |
  sed -n 's/^\(SERVICE_ROLE_KEY\|SECRET_KEY\)="\{0,1\}\([^"]*\)"\{0,1\}$/\2/p' | head -1)
[ -n "$segredo" ] || { echo 'dar-acesso: chave de serviço da pilha local indisponível.' >&2; exit 69; }
export FFCM_SUPABASE_AUTH_SECRET_KEY="$segredo"
pnpm run -s build:web >/dev/null
log=$(mktemp)
servidor=
limpar() {
  status=$?
  [ -z "$servidor" ] || kill "$servidor" 2>/dev/null || :
  [ -z "${FFCM_E2E_AUTH_PORTA:-}" ] || FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" parar >/dev/null 2>&1 || :
  if [ "$status" != 0 ]; then
    tail -n 30 "$log" >&2
    for deno in "$FFCM_PILHA_DIR"/deno-*.log; do [ ! -f "$deno" ] || tail -n 40 "$deno" >&2; done
    docker exec -i "supabase_db_$FFCM_PILHA_PROJETO" psql -XAtq -U supabase_admin -d postgres -c \
      "select estado, metodo, funcao, usuario_id is not null from identidade.acesso_gerenciado order by criado_em desc limit 3" >&2 || :
  fi
  rm -f -- "$log"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
FFCM_PROVA_EDGE_FUNCAO=api FFCM_PILHA_COFRE=pooler "$local/pilha.sh" servir api \
  FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_ACESSOS_ATIVADOS=true \
  FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true \
  FFCM_ACESSO_PACIENTE_ATIVADO=true FFCM_BARREIRA_ACESSO_ATIVADA=true FFCM_CONSULTA_VINCULOS_ATIVA=true \
  FFCM_CONSULTA_EQUIPE_ATIVA=true FFCM_CRIACAO_EQUIPE_ATIVA=true FFCM_BARREIRA_EQUIPE_ATIVADA=true FFCM_SUPABASE_AUTH_SECRET_KEY="$segredo" >"$log" 2>&1 9>&- &
servidor=$!
# As rotas /api/auth/* têm destino `edge` (função `auth`), que a agregadora não atende: a função
# `auth` sobe numa porta livre do slot (+3) e a prova assina esses pedidos como a Netlify.
desloc=$(( (${FFCM_PILHA_SLOT:-1} - 1) * 20 ))
export FFCM_E2E_AUTH_PORTA=$((55429 + desloc))
FFCM_EDGE_PORTA=$FFCM_E2E_AUTH_PORTA "$local/pilha-edge-local.sh" servir auth \
  FFCM_APP_ORIGIN="http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA" FFCM_AUTH_ATIVADO=true \
  FFCM_AUTH_INTERNO_ATIVADO=true FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=$((55425 + desloc)) \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= >>"$log" 2>&1
for _ in $(seq 1 60); do
  grep -q 'servidor-local:' "$log" && break
  kill -0 "$servidor" 2>/dev/null || { cat "$log" >&2; exit 1; }
  sleep 1
done
grep -q 'servidor-local:' "$log" || { echo 'dar-acesso: servidor local não subiu.' >&2; exit 69; }
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/dar-acesso.mjs
