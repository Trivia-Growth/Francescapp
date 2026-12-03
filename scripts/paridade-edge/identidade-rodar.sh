#!/bin/sh
# Lote 7: pilha descartável com Auth e PostgREST reais, por toda a prova sob ffcm-pilha.
# Uso: sh scripts/paridade-edge/identidade-rodar.sh
set -eu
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
temporario=$(mktemp -d "${TMPDIR:-/tmp}/ffcm-identidade.XXXXXXXX")
export FFCM_PILHA_DIR="$temporario/pilha"
limpar() {
  pnpm run -s pilha parar
  rm -rf -- "$temporario"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

sql() {
  docker exec -i supabase_db_ffcmapp psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"
}

pnpm run -s pilha subir sessao
sql < scripts/paridade-edge/identidade.sql
pilha=scripts/local/pilha-edge-local.sh
export FFCM_AUTH_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_AUTH_TECNICA_ATIVADO=true
export FFCM_AUTH_INTERNO_ATIVADO=true FFCM_CONVITE_FAMILIAR_ATIVO=true
servir() {
  "$pilha" servir auth FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
    FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA=
}
servir
pnpm run -s pilha provar identidade negativas
pnpm run -s pilha provar identidade tecnica
pnpm run -s pilha provar identidade familiar
pnpm run -s pilha provar identidade google
pnpm run -s pilha provar identidade borda
pnpm run -s pilha provar sessao vigente
sql -c "delete from auth.sessions where id = '20000000-0000-4000-8000-000000000002'"
pnpm run -s pilha provar sessao revogada
export FFCM_AUTH_ATIVADO=false
servir
pnpm run -s pilha provar identidade desligada
pnpm run -s pilha provar sessao desligada
