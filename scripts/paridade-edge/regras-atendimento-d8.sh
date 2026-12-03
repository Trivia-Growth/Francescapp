#!/bin/sh
# Com a pilha descartável já inicializada com FFCM_PILHA_SUPAVISOR=1:
# scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh scripts/paridade-edge/regras-atendimento-d8.sh
set -eu
case "${FFCM_PROVA_EDGE_FUNCAO:-}" in '' | api) ;; *) echo 'FFCM_PROVA_EDGE_FUNCAO aceita só api.' >&2; exit 64 ;; esac
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
pilha=scripts/local/pilha-edge-local.sh
porta=${FFCM_EDGE_PORTA:-55428}
case "$porta" in
  5542[6-9]|5543[0-9]) ;;
  *) echo 'Escolha uma porta local do Francescapp entre 55426 e 55439.' >&2; exit 64 ;;
esac

if [ -n "$(ss -H -ltn "sport = :$porta")" ]; then
  echo "A porta local $porta já está ocupada." >&2
  exit 1
fi
if [ "$(docker inspect --format '{{.State.Running}}' supabase_pooler_ffcmapp 2>/dev/null)" != true ]; then
  echo 'A pilha descartável do Francescapp deve estar de pé com o Supavisor em :55425.' >&2
  exit 1
fi

sql() {
  docker exec supabase_db_ffcmapp psql -X -q -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "$1"
}

resultados=$(mktemp -d)
servidor=
restaurar=0
limpar() {
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
  fi
  if [ "$restaurar" = 1 ]; then
    if ! sql 'grant ffcmapp_vault_executor to ffcmapp_vault_login with inherit false, set true'; then
      echo 'Falha ao restaurar o papel do login fictício após o ensaio.' >&2
      exit 1
    fi
  fi
  rm -r -- "$resultados"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"$pilha" fixture sessao
"$pilha" cofre
eval "$("$pilha" ambiente)"
export FFCM_PROVA_EDGE_BASE="http://127.0.0.1:$porta" FFCM_REGRAS_ATIVA=true

# O dump da pilha é carregado após o PostgREST iniciar. Aguarde o cache do esquema.
tentativas=0
until curl -fs --max-time 2 -o /dev/null -H "apikey: $FFCM_SUPABASE_ANON_KEY" \
  "$FFCM_SUPABASE_URL/rest/v1/"; do
  if [ "$tentativas" -ge 75 ]; then
    echo 'PostgREST local ainda não carregou o esquema api.' >&2
    exit 1
  fi
  tentativas=$((tentativas + 1))
  sleep 1
done

# Node usa o PostgreSQL local com TLS e CA fictícia. Apenas o processo Deno usa o pooler.
FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= \
  "${DENO:-$HOME/.deno/bin/deno}" run --frozen --allow-net --allow-env --allow-read \
  --config supabase/functions/deno.json scripts/paridade-edge/servir-regras-local.ts "$porta" \
  > "$resultados/deno.log" 2>&1 9>&- &
servidor=$!
tentativas=0
until grep -Fq "Listening on $FFCM_PROVA_EDGE_BASE/" "$resultados/deno.log"; do
  if ! kill -0 "$servidor" 2>/dev/null || [ "$tentativas" -ge 60 ]; then
    cat "$resultados/deno.log" >&2
    exit 1
  fi
  tentativas=$((tentativas + 1))
  sleep 0.5
done

provar() {
  node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
    scripts/paridade-edge/regras-atendimento.ts "$1"
}

status=$(curl -sS --max-time 15 -o "$resultados/sem-assinatura.json" -w '%{http_code}' \
  "$FFCM_PROVA_EDGE_BASE/${FFCM_PROVA_EDGE_FUNCAO:-regras-atendimento}/api/regras-atendimento")
test "$status" = 404
jq -e '.erro.codigo == "nao_encontrado"' "$resultados/sem-assinatura.json" >/dev/null
provar vigente

restaurar=1
sql 'revoke ffcmapp_vault_executor from ffcmapp_vault_login'
provar sem_papel
sql 'grant ffcmapp_vault_executor to ffcmapp_vault_login with inherit false, set true'
restaurar=0
provar vigente
