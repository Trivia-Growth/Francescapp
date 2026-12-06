#!/bin/sh
# bff-ficha: prova local ponta a ponta da tela da ficha (Edge `api` sob Deno + pilha Supabase),
# com medição de pedidos, tempo e transações no banco contra as rotas por bloco. Pilha
# descartável, fixture fictícia `clinico`:
#   FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar clinico -- sh scripts/paridade-edge/tela-ficha-rodar.sh
# O isolate usa o cofre pelo Supavisor em modo transação, como o publicado (D8).
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
pilha=scripts/local/pilha-edge-local.sh
export FFCM_PILHA_DB_CONTEINER="supabase_db_${FFCM_PILHA_PROJETO:-ffcmapp}"
sql() { docker exec -i "$FFCM_PILHA_DB_CONTEINER" psql -X -q -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }
trabalho=$(mktemp -d "$HOME/.cache/ffcm-tela-ficha.XXXXXXXX")
deno_pid=
limpar() {
  [ -z "$deno_pid" ] || { kill "$deno_pid" 2>/dev/null || :; wait "$deno_pid" 2>/dev/null || :; }
  [ ! -f "$trabalho/deno.log" ] || cp "$trabalho/deno.log" "${FFCM_TELA_LOG:-/dev/null}" 2>/dev/null || :
  rm -rf -- "$trabalho"
}
trap limpar EXIT

"$pilha" cofre >/dev/null
# Migrations ainda não aplicadas em produção, como o base-producao (inclui a tela da ficha).
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
# FFCM_TELA_SEM_MIGRAR=1 reaproveita uma pilha persistente já migrada.
[ "${FFCM_TELA_SEM_MIGRAR:-}" = 1 ] ||
  for migration in $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m'); do
    sql < "$migration" >/dev/null
  done
"$pilha" fixture clinico >/dev/null
eval "$("$pilha" ambiente)"
porta=${FFCM_PROVA_EDGE_BASE##*:}
tentativas=0
until curl -fs --max-time 2 -o /dev/null -H "apikey: $FFCM_SUPABASE_ANON_KEY" "$FFCM_SUPABASE_URL/rest/v1/"; do
  [ "$tentativas" -lt 75 ] || { echo 'PostgREST local sem o esquema api.' >&2; exit 1; }
  tentativas=$((tentativas + 1)); sleep 1
done
node --experimental-transform-types --no-warnings scripts/paridade-edge/tela-ficha-dados.ts > "$trabalho/dados.sql"
sql < "$trabalho/dados.sql" >/dev/null
sql >/dev/null <<'SQL'
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
select gen_random_uuid(), c, v::jsonb, t, 'Prova local tela da ficha', 'servidor'
from (values ('ffcm.etapas_caso.ativo','true','booleano'), ('ffcm.plano.ativo','true','booleano'),
  ('ffcm.diario.ativo','true','booleano'), ('ffcm.portal_familia.ativo','true','booleano'),
  ('ffcm.documentos.ativo','true','booleano')) x(c, v, t)
on conflict (chave) do update set valor = excluded.valor;
update identidade.configuracao_sistema set valor = '["administrador","profissional"]' where chave = 'ffcm.telas.ficha.perfis';
notify pgrst, 'reload schema';
SQL

# A agregadora `api` sob Deno, com os interruptores de ambiente das rotas por bloco ligados.
log="$trabalho/deno.log"
pooler=$((55425 + 20 * (${FFCM_PILHA_SLOT:-1} - 1)))
env FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT="$pooler" FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= \
  FFCM_PROVA_EDGE_FUNCAO=api FFCM_LINHA_TEMPO_ATIVA=true FFCM_ANAMNESE_ATIVADA=true \
  FFCM_REDE_CUIDADO_ATIVADA=true FFCM_PLANO_ATIVADO=true FFCM_PENDENCIAS_ATIVADAS=true \
  FFCM_DIARIO_ATIVADO=true FFCM_TAREFAS_ATIVADAS=true FFCM_AUTH_ATIVADO=true \
  FFCM_PACIENTES_ATIVADO=true FFCM_EDICAO_PACIENTE_ATIVADA=true \
  "${DENO:-$HOME/.deno/bin/deno}" run --frozen --allow-net --allow-env --allow-read \
  --config supabase/functions/deno.json scripts/paridade-edge/plano-servir.ts tela "$porta" > "$log" 2>&1 9>&- &
deno_pid=$!
tentativas=0
until grep -q "^Listening on http://127.0.0.1:$porta/" "$log"; do
  if ! kill -0 "$deno_pid" 2>/dev/null || [ "$tentativas" -ge 120 ]; then cat "$log" >&2; exit 1; fi
  tentativas=$((tentativas + 1)); sleep 0.5
done
FFCM_PROVA_EDGE_FUNCAO=api node --experimental-transform-types --no-warnings scripts/paridade-edge/tela-ficha-medir.ts
