#!/bin/sh
# Uso: FFCM_D5_EVIDENCIAS=/caminho/absoluto scripts/e2e-conectado/leitura-administrativa-ficha.sh
# Rodar com o build de produção, Node 22, Deno e a pilha Supabase descartável deste servidor.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
local=scripts/local
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec "$local/com-trava.sh" pilha "$local/guarda-local.sh" "$0"
fi
case "${FFCM_D5_EVIDENCIAS:-}" in /*) ;; *) echo 'FFCM_D5_EVIDENCIAS exige caminho absoluto.' >&2; exit 64 ;; esac
test -f web/dist/index.html
if docker inspect --format '{{.State.Running}}' supabase_db_ffcmapp 2>/dev/null | grep -qx true; then
  echo 'A pilha compartilhada está em uso. A prova D5 precisa da sua vez.' >&2
  exit 75
fi

trabalho=$(mktemp -d)
export FFCM_PILHA_DIR="$trabalho/pilha" FFCM_PILHA_SUPAVISOR=1
export FFCM_APP_ORIGIN=http://localhost:55427 FFCM_INTEGRACOES_SIMULADAS=1
export FFCM_AUTH_ATIVADO=true FFCM_PACIENTES_ATIVADO=true
export FFCM_ANAMNESE_ATIVADA=true
edge= servidor=
limpar() {
  status=$?
  for pid in "$servidor" "$edge"; do
    [ -z "$pid" ] || { kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; }
  done
  if [ "$status" != 0 ]; then
    for log in "$trabalho"/edge.log "$trabalho"/servidor.log; do
      [ ! -f "$log" ] || tail -15 "$log" >&2
    done
  fi
  diretorio_pilha=$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' supabase_db_ffcmapp 2>/dev/null || :)
  if [ "$diretorio_pilha" = "$FFCM_PILHA_DIR" ]; then
    # Apenas os PIDs iniciados acima podem ser encerrados na porta HTTP.
    FFCM_EDGE_PORTA=0 "$local/pilha.sh" parar || status=1
    if [ "$(docker inspect --format '{{.State.Running}}' supabase_db_ffcmapp 2>/dev/null || :)" = true ]; then
      echo 'A pilha descartável continua de pé após o encerramento.' >&2
      status=1
    fi
  fi
  rm -rf -- "$trabalho"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"$local/pilha.sh" subir plano
"$local/pilha-edge-local.sh" migrar
eval "$("$local/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN=http://localhost:55427
docker exec -i supabase_db_ffcmapp psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL'
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),chave,'true','booleano','Prova D5','servidor'
from unnest(array['ffcm.turno.ativo','ffcm.ficha_plantao.ativo','ffcm.anamnese.ativa',
 'ffcm.pendencias.ativas']) s(chave)
on conflict (chave) do update set valor=excluded.valor,exposicao=excluded.exposicao;
SQL

FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA='' \
  "${DENO:-$HOME/.deno/bin/deno}" run --allow-net --allow-env --allow-read --frozen \
  --config supabase/functions/deno.json supabase/functions/api/index.ts --porta-local 55426 \
  >"$trabalho/edge.log" 2>&1 9>&- &
edge=$!
node --experimental-transform-types --no-warnings "$local/servidor-local.ts" \
  >"$trabalho/servidor.log" 2>&1 9>&- &
servidor=$!
for tentativa in $(seq 1 45); do
  kill -0 "$edge" "$servidor"
  if grep -q 'Listening on' "$trabalho/edge.log" &&
    grep -q 'servidor-local:' "$trabalho/servidor.log" &&
    curl -fsS -H "apikey: $FFCM_SUPABASE_ANON_KEY" "$FFCM_SUPABASE_URL/rest/v1/" >/dev/null 2>&1; then
    execucao=1
    break
  fi
  sleep 1
done
[ "${execucao:-}" = 1 ] || { echo 'A pilha D5 não ficou pronta.' >&2; exit 69; }
"$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings scripts/e2e-conectado/leitura-administrativa-ficha.mjs
