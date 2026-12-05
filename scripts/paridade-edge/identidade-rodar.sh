#!/bin/sh
# Lote 7: pilha descartável com Auth e PostgREST reais, por toda a prova sob ffcm-pilha.
# Uso: sh scripts/paridade-edge/identidade-rodar.sh
set -eu
case "${FFCM_PROVA_EDGE_FUNCAO:-}" in '' | api) ;; *) echo 'FFCM_PROVA_EDGE_FUNCAO aceita só api.' >&2; exit 64 ;; esac
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh sh "$0" "$@"
fi

if [ -n "$(docker ps --filter 'name=^/supabase_db_ffcmapp$' --format '{{.Names}}')" ]; then
  echo 'identidade: a pilha já está em uso. Confira o dono com pnpm run pilha estado.' >&2
  exit 75
fi
export FFCM_PILHA_SUPAVISOR=1
export FFCM_EDGE_PORTA=55438
if [ -n "$(ss -Hltn "sport = :$FFCM_EDGE_PORTA")" ]; then
  echo "identidade: porta $FFCM_EDGE_PORTA ocupada." >&2
  exit 75
fi
temporario=$(mktemp -d "${XDG_RUNTIME_DIR:-${TMPDIR:-/tmp}}/francescapp-identidade.XXXXXXXX")
export FFCM_PILHA_DIR="$temporario/pilha"
pilha_iniciada=0
servidor=
parar_deno() {
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
    servidor=
  fi
}
limpar() {
  resultado=$?
  trap - EXIT
  parar_deno
  if [ "$pilha_iniciada" = 1 ] && ! FFCM_EDGE_PORTA=0 pnpm run -s pilha parar; then
    resultado=1
  fi
  rm -rf -- "$temporario" || resultado=1
  exit "$resultado"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

sql() {
  docker exec -i supabase_db_ffcmapp psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"
}

# A trava segue detida desde a checagem de que o projeto local estava parado.
pilha_iniciada=1
pnpm run -s pilha subir sessao
pilha=scripts/local/pilha-edge-local.sh
"$pilha" migrar
# Atestado chega ao banco pelo Supavisor com o mesmo contrato das rotas protegidas.
NODE_OPTIONS=--experimental-transform-types sh scripts/paridade-edge/regras-atendimento-d8.sh
sql < scripts/paridade-edge/identidade.sql
eval "$($pilha ambiente)"
# O rewrite termina TLS na origem do app. Deno e Supabase locais recebem HTTP no loopback.
export FFCM_APP_ORIGIN=https://localhost:5173
export FFCM_AUTH_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_AUTH_TECNICA_ATIVADO=true
export FFCM_AUTH_INTERNO_ATIVADO=true FFCM_CONVITE_FAMILIAR_ATIVO=true
servir() {
  parar_deno
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
    FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= \
    "${DENO:-$HOME/.deno/bin/deno}" run --frozen --allow-net --allow-env --allow-read \
    --config supabase/functions/deno.json "supabase/functions/${FFCM_PROVA_EDGE_FUNCAO:-auth}/index.ts" \
    --porta-local "$FFCM_EDGE_PORTA" >"$temporario/deno.log" 2>&1 9>&- &
  servidor=$!
  for _ in $(seq 1 60); do
    if curl -s --max-time 2 -o /dev/null "$FFCM_PROVA_EDGE_BASE/"; then return; fi
    kill -0 "$servidor" 2>/dev/null || break
    sleep 0.5
  done
  tail -20 "$temporario/deno.log" >&2
  exit 1
}
falhas=0
provar() {
  node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
    "scripts/paridade-edge/$1.ts" "$2" || falhas=$((falhas + 1))
}
servir
provar identidade negativas
provar identidade tecnica
provar identidade familiar
provar identidade google
provar identidade borda
provar sessao vigente
sql -c "delete from auth.sessions where id = '20000000-0000-4000-8000-000000000002'"
provar sessao revogada
export FFCM_AUTH_INTERNO_ATIVADO=false FFCM_AUTH_TECNICA_ATIVADO=false FFCM_AUTH_FAMILIAR_ATIVADO=false
servir
provar identidade parciais
export FFCM_AUTH_ATIVADO=false
servir
provar identidade desligada
provar sessao desligada
[ "$falhas" -eq 0 ]
