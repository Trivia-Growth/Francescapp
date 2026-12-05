#!/bin/sh
# Jornadas, fatia 1: lateral clique a clique por perfil, antes × depois, na pilha LOCAL com
# dados fictícios. Baseado no roteiro da auditoria de jornadas (04/12/2026): mesma semente,
# mesmas contas e o mesmo encaminhamento de todas as rotas à agregadora `api`.
# Uso: scripts/prova-celular/jornadas-lateral-conectada.sh SAIDA DIST_ANTES DIST_DEPOIS
# DIST_* são builds de `web/dist` (com VITE_FFCM_LISTA_CASOS_RICA=true) copiados à parte.
# DIST_ANTES=- pula a fase antes.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
guard="$raiz/scripts/local/guarda-local.sh"
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  FFCM_TRAVA_ESPERA=${FFCM_TRAVA_ESPERA:-7200} exec "$raiz/scripts/local/com-trava.sh" pilha "$guard" "$0" "$@"
fi
saida=${1:?saida}
dist_antes=${2:?dist antes}
dist_depois=${3:?dist depois}
[ "$dist_antes" = - ] || test -f "$dist_antes/index.html"
test -f "$dist_depois/index.html"
mkdir -p "$saida"
saida=$(CDPATH= cd -- "$saida" && pwd)
dono="${FFCM_PILHA_DONO:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha.dono}"
if [ -f "$dono" ] || docker ps --format '{{.Names}}' | grep -qx supabase_db_ffcmapp; then
  echo 'Jornadas: a pilha já está em uso.' >&2
  exit 75
fi
umask 077
mkdir -p tmp
prova=$(mktemp -d "$raiz/tmp/jornadas-lateral.XXXXXX")
echo "Logs locais: $prova"
fontes=$(mktemp -d "${TMPDIR:-/tmp}/auditoria-fontes.XXXXXX")
cp -R netlify packages scripts supabase "$fontes/"
ln -s "$raiz/node_modules" "$fontes/node_modules"
mkdir "$fontes/web"
for item in "$raiz"/web/*; do [ "${item##*/}" = dist ] || ln -s "$item" "$fontes/web/"; done
cp -R "$dist_depois" "$fontes/web/dist"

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
trap 'encerrar_pilha; rm -rf -- "$fontes"; echo "Logs locais: $prova"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# O proxy envia cada função publicada ao seu runtime local, com o rewrite assinado.
sed -i 's|${edgeBase}/${funcaoPublicada(edge)}|${portasEdge[funcaoPublicada(edge)] ?? edgeBase}/${funcaoPublicada(edge)}|' \
  "$fontes/scripts/local/servidor-local.ts"
sed -i '/^const edgeBase/a const portasEdge: Record<string, string> = { auth: "http://127.0.0.1:55428", api: "http://127.0.0.1:55429" };' \
  "$fontes/scripts/local/servidor-local.ts"
grep -Fq 'portasEdge[funcaoPublicada(edge)]' "$fontes/scripts/local/servidor-local.ts"
# Auditoria: toda rota da Edge vai à agregadora `api`, que cobre todos os domínios (design E11).
sed -i 's|${portasEdge\[funcaoPublicada(edge)\] ?? edgeBase}/${funcaoPublicada(edge)}|http://127.0.0.1:55429/api|; s|derivarSegredoDaRegra(segredoProxy, funcaoPublicada(edge), edge.padrao)|derivarSegredoDaRegra(segredoProxy, "api", edge.padrao)|' "$fontes/scripts/local/servidor-local.ts"
grep -Fq '127.0.0.1:55429/api' "$fontes/scripts/local/servidor-local.ts"
grep -Fq 'segredoProxy, "api"' "$fontes/scripts/local/servidor-local.ts"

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

subir
for m in $(ls supabase/migrations | awk '$0 > "20261128270000"' | sort); do
  if sql <"supabase/migrations/$m" >>"$prova/migrations.log" 2>&1; then echo "ok $m" >>"$prova/migrations-resumo.txt";
  else echo "FALHA $m" >>"$prova/migrations-resumo.txt"; fi
done
grep -rhoE "['\"]ffcm\.[a-z0-9_]+\.[a-z0-9_]*ativ[oa]s?['\"]" supabase/functions netlify/functions packages |
  tr -d "'\"" | grep -v '^ffcm\.exemplo\.' | sort -u >"$prova/flags.txt"
printf '%s\n' "notify pgrst, 'reload schema';" | sql >>"$prova/migrations.log" 2>&1
{ echo 'begin;'; while read -r k; do echo "insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao) values (gen_random_uuid(),'$k','true','booleano','auditoria local','servidor') on conflict (chave) do update set valor='true', exposicao='servidor';"; done <"$prova/flags.txt"; echo 'commit;'; } | sql >>"$prova/migrations.log" 2>&1
servir jornadas
eval "$(scripts/local/pilha-edge-local.sh ambiente)"
semear=1
for fase in antes depois; do
  eval "dist=\$dist_$fase"
  [ "$dist" != - ] || continue
  rm -rf "$fontes/web/dist"
  cp -R "$dist" "$fontes/web/dist"
  AUDITORIA_SAIDA="$saida/$fase" AUDITORIA_SEMEAR=$semear \
    "$guard" node --experimental-transform-types --no-warnings \
    scripts/prova-celular/jornadas-lateral-conectada.ts >"$saida/$fase.log" 2>&1 ||
    echo "FALHA na fase $fase (ver $saida/$fase.log)" >&2
  semear=0
done
