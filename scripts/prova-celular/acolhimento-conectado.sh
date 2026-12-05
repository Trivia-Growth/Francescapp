#!/bin/sh
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"

executar() {
  if docker ps --format '{{.Names}}' | grep -qx supabase_db_ffcmapp; then
    echo 'A pilha pode estar em uso por outro worktree.' >&2
    return 75
  fi
  trap 'scripts/local/pilha.sh parar' EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  scripts/local/pilha.sh subir plano
  sql() {
    docker exec -i supabase_db_ffcmapp psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"
  }
  sql <supabase/migrations/20261202180000_vault_grants_restaurar.sql
  sql <supabase/migrations/20261203100000_consulta_sessao_por_pedido.sql
  sql <supabase/migrations/20261204213000_acolhimento_institucional.sql
  sql -c "update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.regras.ativa'; notify pgrst, 'reload schema';"
  eval "$(scripts/local/pilha-edge-local.sh ambiente)"
  for tentativa in $(seq 1 90); do
    estado=$(curl -s -o /dev/null -w '%{http_code}' -H "apikey: $FFCM_SUPABASE_ANON_KEY" "$FFCM_SUPABASE_URL/rest/v1/" || :)
    case "$estado" in
      000 | 503) sleep 1 ;;
      *) FFCM_AUTH_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_REGRAS_ATIVA=true \
         FFCM_CONFIGURACAO_SISTEMA_ATIVO=true node --experimental-transform-types scripts/prova-celular/acolhimento-conectado.ts
         return ;;
    esac
  done
  echo 'PostgREST local sem cache de esquema.' >&2
  return 1
}

if [ "${1:-}" = sob-trava ]; then
  executar
else
  # Não espere a pilha segurando a trava de testes de quem estiver usando a pilha.
  # O shell pai mantém seu descritor 9 aberto enquanto o filho usa o dele para a pilha.
  exec scripts/local/com-trava.sh testes sh -c '
    FFCM_TRAVA_ESPERA=0 "$1" pilha "$2" "$3" sob-trava || exit "$?"
    exit 0
  ' -- scripts/local/com-trava.sh scripts/local/guarda-local.sh "$0"
fi
