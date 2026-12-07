#!/bin/sh
# Uso (pilha descartável, um por vez na VM):
#   FFCM_MEDIDA_SAIDA=/caminho/absoluto FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler \
#     FFCM_PROVA_EDGE_FUNCAO=api pnpm run pilha rodar plano -- sh scripts/e2e-conectado/medir-telas.sh
#
# FFCM_MEDIDA_ROTEIRO=tela-ficha.mjs roda, no mesmo ambiente, a prova conectada da ficha (bff-ficha).
#
# Medição local por tela (plano de arquitetura de 06/12/2026, etapa a): Central, Lista e Ficha
# da Administradora fictícia, com a Edge `api` local cronometrada (FFCM_SERVER_TIMING) e os
# contadores do banco da pilha. Resultado em $FFCM_MEDIDA_SAIDA (medida.md, medida.json, edge.md).
# Só pilha local: guarda-local.sh recusa qualquer destino remoto.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
local=scripts/local
case "${FFCM_MEDIDA_SAIDA:-}" in /*) ;; *) echo 'FFCM_MEDIDA_SAIDA exige caminho absoluto.' >&2; exit 64 ;; esac
[ -n "${FFCM_PILHA_DIR:-}" ] || { echo 'medir-telas: rode dentro de `pnpm run pilha rodar`.' >&2; exit 64; }
mkdir -p "$FFCM_MEDIDA_SAIDA"

"$local/pilha-edge-local.sh" migrar
banco=supabase_db_${FFCM_PILHA_PROJETO:-ffcmapp}
# Fixture fictícia: todos os interruptores do catálogo ligados, como numa operação completa.
docker exec -i "$banco" psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <<'SQL'
update identidade.configuracao_sistema set valor = 'true'::jsonb where tipo = 'booleano';
-- Interruptores que a fixture não traz como linha (sem ela, a rota os lê como desligados).
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
select gen_random_uuid(), c, 'true', 'booleano', 'Medição local', 'servidor'
from unnest(array['ffcm.documentos.ativo', 'ffcm.plano.ativo', 'ffcm.diario.ativo']) c
on conflict (chave) do update set valor = 'true';
-- Instruções aninhadas das funções (só na pilha local), para o custo por consulta interna.
alter system set pg_stat_statements.track = 'all';
-- Tempo de planejamento por instrução (planos refeitos a cada chamada pesam numa função grande).
alter system set pg_stat_statements.track_planning = on;
select pg_reload_conf();
SQL
# bff-ficha: FFCM_MEDIDA_TELAS_PERFIS='["administrador","profissional"]' liga a tela da ficha.
if [ -n "${FFCM_MEDIDA_TELAS_PERFIS:-}" ]; then
  printf "update identidade.configuracao_sistema set valor = '%s'::jsonb where chave = 'ffcm.telas.ficha.perfis';\n" \
    "$FFCM_MEDIDA_TELAS_PERFIS" |
    docker exec -i "$banco" psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1
fi
# bff-lista: FFCM_MEDIDA_TELA_LISTA_PERFIS='["administrador","profissional"]' liga a tela da Lista.
if [ -n "${FFCM_MEDIDA_TELA_LISTA_PERFIS:-}" ]; then
  printf "update identidade.configuracao_sistema set valor = '%s'::jsonb where chave = 'ffcm.telas.lista.perfis';\n" \
    "$FFCM_MEDIDA_TELA_LISTA_PERFIS" |
    docker exec -i "$banco" psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1
fi
# Build como a produção publica a lista (VITE_FFCM_LISTA_CASOS_RICA=true), refeito a cada medição.
VITE_FFCM_LISTA_CASOS_RICA=true pnpm run -s build:web >/dev/null

interruptores=$(node -e '
const a = require("./config/ambientes.json");
// FFCM_TOKEN_LOCAL fica como em produção (desligado, e fixado abaixo contra um valor herdado do shell):
// ligado, a Edge exige ES256 e a pilha emite HS256.
console.log(a.variaveis.interruptores.filter((n) => n !== "FFCM_SERVER_TIMING" && n !== "FFCM_TOKEN_LOCAL").map((n) => `${n}=true`).join(" "));')
servidor=
limpar() {
  status=$?
  [ -z "$servidor" ] || { kill "$servidor" 2>/dev/null || :; wait "$servidor" 2>/dev/null || :; }
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# shellcheck disable=SC2086
"$local/pilha.sh" servir api FFCM_SERVER_TIMING=cabecalho,registro FFCM_TOKEN_LOCAL=false $interruptores \
  >"$FFCM_MEDIDA_SAIDA/servidor.log" 2>&1 &
servidor=$!
eval "$("$local/pilha-edge-local.sh" ambiente)"
porta=${FFCM_SERVIDOR_LOCAL_PORTA:-55427}
for tentativa in $(seq 1 60); do
  kill -0 "$servidor"
  if grep -q 'servidor-local:' "$FFCM_MEDIDA_SAIDA/servidor.log" &&
    curl -fsS -o /dev/null "http://localhost:$porta/"; then
    pronto=1
    break
  fi
  sleep 1
done
[ "${pronto:-}" = 1 ] || { tail -20 "$FFCM_MEDIDA_SAIDA/servidor.log" >&2; exit 69; }

FFCM_SERVIDOR_LOCAL_PORTA=$porta "$local/com-trava.sh" testes "$local/guarda-local.sh" \
  node --experimental-transform-types --no-warnings "scripts/e2e-conectado/${FFCM_MEDIDA_ROTEIRO:-medir-telas.mjs}"

# Registro da Edge (uma linha por pedido) agregado por rota.
log=$(ls "$FFCM_PILHA_DIR"/deno-api-*.log 2>/dev/null | head -1)
[ -z "$log" ] || node "$local/agregar-server-timing.mjs" "$log" >"$FFCM_MEDIDA_SAIDA/edge.md"
echo "medir-telas: resultado em $FFCM_MEDIDA_SAIDA"
