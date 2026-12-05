#!/bin/sh
# J4b: prova conectada da Equipe do caso pelo CM responsável em Deno, Auth, PostgREST e Vault
# locais, numa pilha descartável do runner de slots (docs/processo/pilhas-locais.md).
# Uso: scripts/prova-celular/equipe-caso-conectada.sh CAMINHO_DAS_CAPTURAS [SQL_EXTRA...]
# Cada SQL_EXTRA (opcional, fora do repositório) é aplicado depois das migrations: serve para
# ensaiar a integração com migrations de PRs ainda abertos. Só dados fictícios.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
guard="$raiz/scripts/local/guarda-local.sh"

if [ "${1:-}" != --dentro ]; then
  saida=${1:?Diretório de evidências}
  shift
  mkdir -p "$saida"
  saida=$(CDPATH= cd -- "$saida" && pwd)
  extras=
  for extra in "$@"; do extras="$extras $(CDPATH= cd -- "$(dirname -- "$extra")" && pwd)/${extra##*/}"; done
  log=$(mktemp -d)
  echo "Equipe do caso conectado: logs em $log" >&2
  pnpm run -s build:web >"$log/build.log" 2>&1
  # shellcheck disable=SC2086
  FFCM_PILHA_SUPAVISOR=1 FFCM_EQUIPE_CASO_CAPTURAS="$saida" FFCM_EQUIPE_CASO_LOG="$log" \
    exec scripts/local/pilha.sh rodar plano -- "$0" --dentro $extras
fi
shift
log=${FFCM_EQUIPE_CASO_LOG:?}
banco="supabase_db_$FFCM_PILHA_PROJETO"
scripts/local/pilha-edge-local.sh migrar >"$log/migrations.log" 2>&1
for extra in "$@"; do
  docker exec -i "$banco" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 <"$extra" \
    >>"$log/extras.log" 2>&1
done
docker exec "$banco" psql -X -q -U supabase_admin -d postgres -c "notify pgrst, 'reload schema'" >/dev/null
for tentativa in $(seq 1 90); do
  estado=$(curl -s -o /dev/null -w '%{http_code}' -H "apikey: $FFCM_SUPABASE_ANON_KEY" \
    "$FFCM_SUPABASE_URL/rest/v1/" || :)
  case "$estado" in 000 | 503) sleep 1 ;; *) break ;; esac
done

# O cofre do Deno usa o pooler local do próprio slot (porta da API + 4).
porta_api=${FFCM_SUPABASE_URL##*:}
scripts/local/pilha.sh servir api \
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=$((porta_api + 4)) \
  FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA='' \
  FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
  FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_PACIENTES_ATIVADO=true \
  FFCM_EXPORTACAO_ATIVA=true FFCM_ACESSO_PACIENTE_ATIVADO=true FFCM_BARREIRA_ACESSO_ATIVADA=true \
  FFCM_CONSULTA_VINCULOS_ATIVA=true \
  >"$log/servidor.log" 2>&1 &
servidor=$!
# O log do Deno fica no diretório da pilha, apagado pelo `rodar`: guarda uma cópia.
trap 'kill "$servidor" 2>/dev/null || :; cp "$FFCM_PILHA_DIR"/../deno-*.log "$FFCM_PILHA_DIR"/deno-*.log "$log/" 2>/dev/null || :' EXIT
for tentativa in $(seq 1 60); do
  grep -q 'servidor-local:' "$log/servidor.log" && break
  kill -0 "$servidor"
  sleep 1
done
FFCM_EQUIPE_CASO_EXTRAS="$#" "$guard" node --experimental-transform-types --no-warnings \
  scripts/prova-celular/equipe-caso-conectada.ts
