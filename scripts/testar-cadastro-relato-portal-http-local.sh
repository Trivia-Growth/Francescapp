#!/bin/sh
# [TESTE] Só na janela autorizada. Reserva um slot descartável não padrão.
# FFCM_PILHA_SLOT=<2|3|4 autorizado> scripts/testar-cadastro-relato-portal-http-local.sh
set -eu
cd "$(dirname "$0")/.."
local_dir=scripts/local
case "${FFCM_PILHA_SLOT:-}" in 2|3|4) ;; *) echo '2A: indique o slot descartável reservado (2–4).' >&2; exit 64 ;; esac
if [ "${1:-}" != --dentro-do-slot ]; then
  [ -f web/dist/index.html ] || {
    echo '2A: prepare o build web do SHA na janela antes de reservar o slot; o proxy oficial exige web/dist.' >&2
    exit 66
  }
  [ -z "${DOCKER_HOST:-}" ] && [ -z "${DOCKER_CONTEXT:-}" ] || exit 77
  case "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" in unix:///*) ;; *) exit 77 ;; esac
  export FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler FFCM_INTEGRACOES_STUB=0
  export FFCM_PILHA_ES256=0 FFCM_PILHA_FORCAR=0
  unset FFCM_CADASTRO_RELATO_PORTAL_ATIVADO
  exec "$local_dir/guarda-local.sh" pnpm run pilha rodar sessao -- "$0" --dentro-do-slot
fi
"$local_dir/guarda-local.sh" true
case "${FFCM_PILHA_PROJETO:-}" in ffcmapp-*-s"$FFCM_PILHA_SLOT") ;; *) exit 77 ;; esac
case "${FFCM_PILHA_DIR:-}" in "$HOME"/.cache/ffcm-tmp/*/rodar.*/pilha) ;; *) exit 77 ;; esac
banco="supabase_db_$FFCM_PILHA_PROJETO"
[ "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$banco")" = "$FFCM_PILHA_DIR" ] || exit 77
[ ! -e "$FFCM_PILHA_DIR/2a-http-fixture" ] || exit 77
(umask 077; : > "$FFCM_PILHA_DIR/2a-http-fixture")
"$local_dir/pilha-edge-local.sh" migrar
{
  printf 'begin;\n'
  cat supabase/tests/tela_ficha_fixture.sql supabase/tests/cadastro_relato_portal_http_fixture.sql
  printf 'commit;\n'
} | docker exec -i "$banco" psql -X -q -U supabase_admin -d postgres \
  -v ON_ERROR_STOP=1 -v cadastro_relato_portal_http=1 >/dev/null

eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN="http://localhost:$FFCM_SERVIDOR_LOCAL_PORTA"
servidor=
encerrar_proxy() {
  [ -n "$servidor" ] || return 0
  kill "$servidor" 2>/dev/null || :
  wait "$servidor" 2>/dev/null || :
  servidor=
}
trap encerrar_proxy EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for fase in desligada ligada; do
  log="$FFCM_PILHA_DIR/2a-$fase.log"
  set -- FFCM_TOKEN_LOCAL=false FFCM_ANAMNESE_ATIVADA=true FFCM_SERVER_TIMING=cabecalho
  if [ "$fase" = ligada ]; then set -- "$@" FFCM_CADASTRO_RELATO_PORTAL_ATIVADO=true; fi
  "$local_dir/pilha.sh" servir api "$@" >"$log" 2>&1 &
  servidor=$!
  tentativa=0
  until grep -q '^servidor-local:' "$log"; do
    if ! kill -0 "$servidor" 2>/dev/null || [ "$tentativa" -ge 60 ]; then
      echo "2A: servidor local não ficou pronto na fase $fase." >&2
      exit 1
    fi
    tentativa=$((tentativa + 1))
    sleep 1
  done
  "$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings \
    scripts/prova-cadastro-relato-portal-http.mjs "$fase"
  [ -f "$FFCM_PILHA_DIR/deno-api-$FFCM_EDGE_PORTA.log" ]
  if grep -Fq -e '[TESTE] Rascunho da' -e '[TESTE] Original.' "$log" \
    "$FFCM_PILHA_DIR/deno-api-$FFCM_EDGE_PORTA.log"; then
    echo "2A: texto de fixture detectado no log da fase $fase." >&2
    exit 1
  fi
  encerrar_proxy
done
