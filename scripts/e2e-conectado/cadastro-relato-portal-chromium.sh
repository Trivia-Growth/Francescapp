#!/bin/sh
# [TESTE] Só na janela 2A autorizada após HTTP verde. Começar na raiz do checkout.
set -eu
cd "$(dirname "$0")/../.."
local_dir=scripts/local
runner=scripts/e2e-conectado/cadastro-relato-portal-chromium.sh
manifesto=test-results/59-2a-web-dist.sha256
case "${FFCM_PILHA_SLOT:-}" in 2|3|4) ;; *) echo 'Chromium 2A: informe o slot reservado (2–4).' >&2; exit 64 ;; esac

if [ "${1:-}" != --dentro-do-slot ]; then
  git diff --quiet 2581a837677461c45366cc26e27ec068d4c6b0cc HEAD -- web/ netlify/ netlify.toml \
    packages/ package.json pnpm-lock.yaml supabase/functions/ supabase/migrations/ \
    scripts/testar-cadastro-relato-portal-http-local.sh scripts/prova-cadastro-relato-portal-http.mjs \
    scripts/prova-cadastro-relato-portal-auth.mjs scripts/prova-cadastro-relato-portal-auth.test.mjs \
    supabase/tests/cadastro_relato_portal_http_fixture.sql
  [ -z "$(git status --porcelain=v1)" ] || exit 77
  [ -f web/dist/index.html ] && [ -f "$manifesto" ] || {
    echo 'Chromium 2A: falta a cópia do build HTTP e seu manifesto conferido.' >&2; exit 66;
  }
  [ "$(sha256sum "$manifesto" | cut -d ' ' -f 1)" = 7835b4e8070079655d3cd634aa8629b5bb7605288c735b1acdf7de19ff61d74e ] || exit 77
  [ "$(find web/dist -type f | wc -l)" -eq 154 ] || exit 77
  sha256sum --check --quiet "$manifesto"
  [ -z "${DOCKER_HOST:-}" ] && [ -z "${DOCKER_CONTEXT:-}" ] || exit 77
  case "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" in unix:///*) ;; *) exit 77 ;; esac
  unset FFCM_CADASTRO_RELATO_PORTAL_ATIVADO FFCM_LOCAL_EDGE FFCM_PILHA_EDGE_SCRIPT
  export FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_ES256=0 FFCM_PILHA_FORCAR=0
  export DENO_NO_UPDATE_CHECK=1
  umask 077
  mkdir -p test-results
  FFCM_2A_EVIDENCIA=$(mktemp -d "$PWD/test-results/59-2a-chromium.XXXXXXXX")
  export FFCM_2A_EVIDENCIA
  git rev-parse HEAD >"$FFCM_2A_EVIDENCIA/sha.txt"
  sha256sum "$manifesto" >"$FFCM_2A_EVIDENCIA/manifesto-web.txt"
  echo "Chromium 2A: evidências em $FFCM_2A_EVIDENCIA"
  exec "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
    pnpm run pilha rodar sessao -- "$runner" --dentro-do-slot
fi

"$local_dir/guarda-local.sh" true
case "${FFCM_PILHA_PROJETO:-}" in ffcmapp-*-s"$FFCM_PILHA_SLOT") ;; *) exit 77 ;; esac
case "${FFCM_PILHA_DIR:-}" in "$HOME"/.cache/ffcm-tmp/*/rodar.*/pilha) ;; *) exit 77 ;; esac
case "${FFCM_2A_EVIDENCIA:-}" in "$PWD"/test-results/59-2a-chromium.*) ;; *) exit 77 ;; esac
[ "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' "supabase_db_$FFCM_PILHA_PROJETO")" = "$FFCM_PILHA_DIR" ] || exit 77
sentinela="$FFCM_PILHA_DIR/2a-chromium"
[ ! -e "$sentinela" ] || exit 77
(umask 077; : >"$sentinela")

"$local_dir/pilha-edge-local.sh" migrar
eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN="http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA"
export FFCM_AUTH_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_TOKEN_LOCAL=false
export FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true
export FFCM_PRE_ANAMNESE_ATIVADA=true FFCM_ANAMNESE_ATIVADA=true FFCM_DIARIO_ATIVADO=true
export FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_INTEGRACOES_SIMULADAS=1
programa=scripts/e2e-conectado/cadastro-relato-portal-chromium.mjs
"$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings "$programa" fixture

edge_pid=
proxy_pid=
encerrar() {
  for pid in "$proxy_pid" "$edge_pid"; do
    [ -z "$pid" ] || { kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; }
  done
  proxy_pid=
  edge_pid=
}
trap encerrar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for fase in desligada ligada; do
  set --
  if [ "$fase" = ligada ]; then set -- FFCM_CADASTRO_RELATO_PORTAL_ATIVADO=true; fi
  env "$@" FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=$((FFCM_EDGE_PORTA - 1)) \
    FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= \
    "${DENO:-$HOME/.deno/bin/deno}" run --cached-only --frozen --allow-net=127.0.0.1,localhost \
    --allow-env --allow-read --config supabase/functions/deno.json \
    scripts/e2e-conectado/cadastro-relato-portal-edge.ts >"$FFCM_PILHA_DIR/2a-edge.log" 2>&1 8>&- &
  edge_pid=$!
  "$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings \
    scripts/local/servidor-local.ts >"$FFCM_PILHA_DIR/2a-proxy.log" 2>&1 8>&- &
  proxy_pid=$!
  tentativa=0
  until grep -q 'Listening on' "$FFCM_PILHA_DIR/2a-edge.log" && grep -q '^servidor-local:' "$FFCM_PILHA_DIR/2a-proxy.log"; do
    if ! kill -0 "$edge_pid" || ! kill -0 "$proxy_pid" || [ "$tentativa" -ge 60 ]; then
      echo "Chromium 2A: Edge/proxy não subiram na fase $fase." >&2
      exit 69
    fi
    tentativa=$((tentativa + 1))
    sleep 1
  done
  "$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings "$programa" "$fase"
  encerrar
done
echo '[TESTE] CHROMIUM_2A_OK'
