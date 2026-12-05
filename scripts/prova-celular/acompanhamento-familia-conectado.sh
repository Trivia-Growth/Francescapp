#!/bin/sh
# Requer Node 22, o build do Portal e a vez confirmada para a pilha local.
# Uso: scripts/prova-celular/acompanhamento-familia-conectado.sh [ref-do-PR-183]
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
guard="$raiz/scripts/local/guarda-local.sh"
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  FFCM_TRAVA_ESPERA=0 exec "$raiz/scripts/local/com-trava.sh" pilha "$guard" "$0" "$@"
fi
ref_turno=${1:-}
test -f web/dist/index.html
dono="${FFCM_PILHA_DONO:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha.dono}"
if [ -f "$dono" ] || docker ps --format '{{.Names}}' | grep -qx supabase_db_ffcmapp; then
  echo 'Prova do portal: a pilha já está em uso.' >&2
  exit 75
fi
umask 077
mkdir -p tmp
prova=$(mktemp -d "$raiz/tmp/acompanhamento-familia.XXXXXX")
echo "Logs locais: $prova"
fontes=$(mktemp -d "${TMPDIR:-/tmp}/portal-182-fontes.XXXXXX")
cp -R netlify packages scripts supabase "$fontes/"
ln -s "$raiz/node_modules" "$fontes/node_modules"
ln -s "$raiz/web" "$fontes/web"

edge=''
edge_auth=''
edge_api=''
servidor=''
encerrar_pilha() {
  for processo in "$servidor" "$edge" "$edge_auth" "$edge_api"; do
    if [ -n "$processo" ]; then
      kill "$processo" 2>/dev/null || :
      wait "$processo" 2>/dev/null || :
    fi
  done
  servidor='' edge='' edge_auth='' edge_api=''
  if grep -Fxq "worktree=$raiz" "$dono" 2>/dev/null; then
    pnpm run pilha parar >>"$prova/pilha.log" 2>&1
  fi
}
trap 'encerrar_pilha; rm -rf -- "$fontes"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ -n "$ref_turno" ]; then
  git rev-parse --verify "$ref_turno^{commit}" >"$prova/ref-183"
  sha_turno=$(cat "$prova/ref-183")
  base_turno=$(git merge-base "$sha_turno" HEAD)
  for arquivo in netlify/functions/_shared/encaminhamento-api.ts supabase/functions/pacientes/index.ts \
    supabase/functions/_shared/cifra-autenticada.ts; do
    git show "$base_turno:$arquivo" >"$prova/base"
    git show "$sha_turno:$arquivo" >"$prova/novo"
    git merge-file -p "$fontes/$arquivo" "$prova/base" "$prova/novo" >"$prova/composto"
    mv "$prova/composto" "$fontes/$arquivo"
  done
  for arquivo in \
    packages/contracts/src/registro-turno.ts \
    packages/contracts/src/turno-execucao.ts \
    scripts/prova-celular/registro-turno-conectado.ts \
    supabase/functions/_shared/registro-turno-edge.ts \
    supabase/migrations/20261202220000_registro_turno_compartilhado.sql; do
    git show "$sha_turno:$arquivo" >"$fontes/$arquivo"
  done
fi

# O proxy envia cada função publicada ao seu runtime local, com o rewrite assinado.
sed -i 's|${edgeBase}/${funcaoPublicada(edge)}|${portasEdge[funcaoPublicada(edge)] ?? edgeBase}/${funcaoPublicada(edge)}|' \
  "$fontes/scripts/local/servidor-local.ts"
sed -i '/^const edgeBase/a const portasEdge: Record<string, string> = { auth: "http://127.0.0.1:55428", api: "http://127.0.0.1:55429" };' \
  "$fontes/scripts/local/servidor-local.ts"
grep -Fq 'portasEdge[funcaoPublicada(edge)]' "$fontes/scripts/local/servidor-local.ts"

sql() {
  "$guard" docker exec -i supabase_db_ffcmapp psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1
}
subir() {
  FFCM_PILHA_SUPAVISOR=1 pnpm run pilha subir plano >>"$prova/pilha.log" 2>&1
  sql <supabase/migrations/20261202180000_vault_grants_restaurar.sql >>"$prova/migrations.log" 2>&1
  sql <supabase/migrations/20261203100000_consulta_sessao_por_pedido.sql >>"$prova/migrations.log" 2>&1
}
# O PostgREST pode subir antes do esquema da fixture e esperar em backoff de até 32 s.
# A prova só começa com o cache carregado: 503 aqui é prontidão, não autorização.
aguardar_postgrest() {
  for tentativa in $(seq 1 90); do
    estado=$(curl -s -o /dev/null -w '%{http_code}' -H "apikey: $FFCM_SUPABASE_ANON_KEY" \
      "$FFCM_SUPABASE_URL/rest/v1/" || :)
    case "$estado" in 000 | 503) sleep 1 ;; *) return 0 ;; esac
  done
  echo "Prova do portal: PostgREST sem cache de esquema ($prova)." >&2
  return 1
}
servir() {
  eval "$(scripts/local/pilha-edge-local.sh ambiente)"
  aguardar_postgrest
  export FFCM_APP_ORIGIN=http://localhost:55427 FFCM_INTEGRACOES_SIMULADAS=1
  cofre_node_host=$FFCM_VAULT_DB_HOST
  cofre_node_porta=$FFCM_VAULT_DB_PORT
  cofre_node_usuario=$FFCM_VAULT_DB_USER
  cofre_node_ca=$FFCM_VAULT_DB_CA
  export FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425
  export FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA=''
  export FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true
  export FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true
  export FFCM_PACIENTES_ATIVADO=true
  export FFCM_PILHA_PROVA_ACOMPANHAMENTO=1
  export FFCM_FOTO_FIXTURE="$raiz/scripts/prova-celular/fixtures/retrato-familia-ficticio.webp"
  (
    cd "$fontes"
    exec "$guard" "${DENO:-$HOME/.deno/bin/deno}" run --allow-net --allow-env --allow-read \
      --config supabase/functions/deno.json supabase/functions/pacientes/index.ts --porta-local 55426
  ) >"$prova/edge-$1.log" 2>&1 &
  edge=$!
  (
    cd "$fontes"
    exec "$guard" "${DENO:-$HOME/.deno/bin/deno}" run --allow-net --allow-env --allow-read \
      --config supabase/functions/deno.json supabase/functions/auth/index.ts --porta-local 55428
  ) >"$prova/auth-$1.log" 2>&1 &
  edge_auth=$!
  (
    cd "$fontes"
    exec "$guard" "${DENO:-$HOME/.deno/bin/deno}" run --allow-net --allow-env --allow-read \
      --config supabase/functions/deno.json supabase/functions/api/index.ts --porta-local 55429
  ) >"$prova/api-$1.log" 2>&1 &
  edge_api=$!
  (
    cd "$fontes"
    export FFCM_VAULT_DB_HOST="$cofre_node_host" FFCM_VAULT_DB_PORT="$cofre_node_porta"
    export FFCM_VAULT_DB_USER="$cofre_node_usuario" FFCM_VAULT_DB_CA="$cofre_node_ca"
    exec "$guard" node --experimental-transform-types --no-warnings scripts/local/servidor-local.ts
  ) >"$prova/servidor-$1.log" 2>&1 &
  servidor=$!
  for tentativa in $(seq 1 40); do
    if grep -q 'servidor-local:' "$prova/servidor-$1.log" && grep -q 'Listening on' "$prova/edge-$1.log" &&
      grep -q 'Listening on' "$prova/auth-$1.log" &&
      grep -q 'Listening on' "$prova/api-$1.log"; then return; fi
    kill -0 "$edge" "$edge_auth" "$edge_api" "$servidor"
    sleep 1
  done
  echo "Prova do portal: Edge ou servidor local indisponível ($prova)." >&2
  return 1
}

if [ -n "$ref_turno" ] && [ "${FFCM_REPETIR_PROVA_TURNO:-1}" = 1 ]; then
  subir
  servir turno
  (
    cd "$fontes"
    "$guard" node --experimental-transform-types --no-warnings scripts/prova-celular/registro-turno-conectado.ts
  )
  encerrar_pilha
fi

subir
sql <supabase/migrations/20261202204000_portal_da_familia.sql >>"$prova/migrations.log" 2>&1
if [ "${FFCM_PROVAR_EQUIPE_REDESIGN:-0}" = 1 ]; then
  sql <supabase/migrations/20261202210000_etapas_e_andamento.sql >>"$prova/migrations.log" 2>&1
fi
if [ -n "$ref_turno" ]; then
  sql <"$fontes/supabase/migrations/20261202220000_registro_turno_compartilhado.sql" >>"$prova/migrations.log" 2>&1
  export FFCM_PROVAR_TURNO_FAMILIA=1
fi
sql <supabase/migrations/20261202221000_publicacoes_acompanhamento_familia.sql >>"$prova/migrations.log" 2>&1
if [ "${FFCM_PROVAR_FICHA_EQUIPE:-0}" = 1 ]; then
  sql <supabase/migrations/20261204130007_ficha_equipe_r5.sql >>"$prova/migrations.log" 2>&1
fi
printf '%s\n' "notify pgrst, 'reload schema';" | sql >>"$prova/migrations.log" 2>&1
servir portal
"$guard" node --experimental-transform-types --no-warnings scripts/prova-celular/acompanhamento-familia-conectado.ts
