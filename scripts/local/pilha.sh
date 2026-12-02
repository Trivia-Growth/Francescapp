#!/bin/sh
# Uso: scripts/local/pilha.sh subir <lote>      pilha + esquema de produção + fixture (pnpm run pilha subir <lote>)
#      scripts/local/pilha.sh resetar <lote>    volta a fixture ao estado inicial, < 1 s
#      scripts/local/pilha.sh servir <funcao> [VAR=valor...]  Deno da Edge + servidor local de uma origem (https://localhost:55427) + stub de integrações (:55428)
#      scripts/local/pilha.sh provar <lote>     paridade Netlify × Edge do lote
#      scripts/local/pilha.sh e2e <lote> <funcao> [VAR=valor...]  Playwright e2e-conectado (pnpm run e2e:conectado)
#      scripts/local/pilha.sh estado            quem é o dono, desde quando, o que está de pé
#      scripts/local/pilha.sh parar
#
# A pilha Supabase local é UMA por projeto na VM (project_id ffcmapp) e persistente. O trabalho
# pesado é de scripts/local/pilha-edge-local.sh; aqui ficam o dono e a trava: quem sobe registra
# worktree, lote e hora em $FFCM_PILHA_DONO, e outro worktree não reseta nem derruba a pilha
# sem FFCM_PILHA_FORCAR=1 (combinado antes com o dono). As operações que mudam a pilha rodam sob
# a trava ffcm-pilha.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
dono_arquivo=${FFCM_PILHA_DONO:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha.dono}
modo=${1:?modo: subir|resetar|servir|provar|e2e|estado|parar}
shift

de_pe() { docker ps --format '{{.Names}}' | grep -qx supabase_db_ffcmapp; }

exigir_dono() {
  [ -f "$dono_arquivo" ] && de_pe || return 0
  dono=$(sed -n 's/^worktree=//p' "$dono_arquivo")
  [ "$dono" = "$raiz" ] || [ "${FFCM_PILHA_FORCAR:-}" = 1 ] || {
    echo "pilha: em uso por $dono ($(sed -n 's/^desde=//p' "$dono_arquivo"), lote $(sed -n 's/^lote=//p' "$dono_arquivo"))." >&2
    echo "pilha: combine com o dono; FFCM_PILHA_FORCAR=1 assume a pilha." >&2
    exit 75
  }
}

registrar() {
  printf 'worktree=%s\nlote=%s\ndesde=%s\n' "$raiz" "$1" "$(date -Iseconds)" >"$dono_arquivo"
}

case "$modo" in
  subir)
    lote=${1:?lote}
    exigir_dono
    "$local_dir/com-trava.sh" pilha "$local_dir/guarda-local.sh" "$local_dir/pilha-edge-local.sh" subir "$lote"
    registrar "$lote"
    ;;
  resetar)
    lote=${1:?lote}
    exigir_dono
    "$local_dir/com-trava.sh" pilha "$local_dir/pilha-edge-local.sh" fixture "$lote"
    ;;
  servir)
    # Uso: servir <funcao> [VAR=valor...]  as variáveis (interruptores fictícios) valem para o
    # Deno e para o servidor local, como na produção valem para os dois lados.
    funcao=${1:?funcao}
    shift
    exigir_dono
    porta=${FFCM_SERVIDOR_LOCAL_PORTA:-55427}
    # Integrações vão ao stub (no processo do servidor local) nos dois runtimes; com
    # FFCM_INTEGRACOES_STUB=0 não há stub e integracao-url.ts as recusa (contraprova).
    stub=
    [ "${FFCM_INTEGRACOES_STUB:-1}" = 0 ] || stub="FFCM_INTEGRACOES_STUB_URL=http://127.0.0.1:${FFCM_STUB_PORTA:-55428}"
    "$local_dir/pilha-edge-local.sh" servir "$funcao" "FFCM_APP_ORIGIN=https://localhost:$porta" $stub "$@"
    eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
    exec env "$@" $stub FFCM_APP_ORIGIN="https://localhost:$porta" FFCM_INTEGRACOES_SIMULADAS=1 \
      "$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings \
      "$local_dir/servidor-local.ts"
    ;;
  provar)
    lote=${1:?lote}
    eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
    exec "$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings \
      "$raiz/scripts/prova-paridade-edge-local.ts" "$raiz/scripts/paridade-edge/$lote.ts" "${2:-vigente}"
    ;;
  e2e)
    # Fixture zerada, build do web (o que a Netlify publica), servidor local em segundo plano,
    # Playwright `e2e-conectado` sob a trava ffcm-testes, servidor derrubado no fim.
    lote=${1:?lote}
    funcao=${2:?funcao}
    shift 2
    exigir_dono
    "$local_dir/com-trava.sh" pilha "$local_dir/pilha-edge-local.sh" fixture "$lote"
    # Complementos do e2e (ex.: agenda Google) sobre a fixture do lote; só dados fictícios.
    for complemento in "$raiz"/scripts/e2e-conectado/*.sql; do
      [ -f "$complemento" ] || continue
      docker exec -i supabase_db_ffcmapp psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
        <"$complemento" >/dev/null
    done
    # Contraprova da agenda: sem SELECT (id) em vault.secrets (como a referência de produção
    # tinha antes de 20261202150100); o grant volta no fim do e2e.
    if [ "${FFCM_E2E_AGENDA_SEM_SELECT_ID:-}" = 1 ]; then
      # Revoga de cada concedente (referência como supabase_admin, migration como postgres): o
      # PostgreSQL só aceita revogar a concessão feita pelo próprio usuário corrente.
      for concedente in $(docker exec supabase_db_ffcmapp psql -X -At -U supabase_admin -d postgres -c \
        "select distinct grantor from information_schema.column_privileges where table_schema = 'vault' and table_name = 'secrets' and column_name = 'id' and grantee = 'ffcmapp_agenda_vault_owner' and privilege_type = 'SELECT'"); do
        docker exec supabase_db_ffcmapp psql -X -q -U "$concedente" -d postgres -v ON_ERROR_STOP=1 \
          -c 'revoke select (id) on vault.secrets from ffcmapp_agenda_vault_owner' >/dev/null
      done
      [ "$(docker exec supabase_db_ffcmapp psql -X -At -U supabase_admin -d postgres -c \
        "select has_column_privilege('ffcmapp_agenda_vault_owner', 'vault.secrets', 'id', 'SELECT')")" = f ] ||
        { echo "pilha: contraprova sem efeito (select (id) segue concedido)." >&2; exit 1; }
      restaurar_grant='docker exec supabase_db_ffcmapp psql -X -q -U postgres -d postgres -c "grant select (id) on vault.secrets to ffcmapp_agenda_vault_owner" >/dev/null'
    fi
    # Identidade Google que o stub devolve: a da pessoa 2 da fixture da sessão (profissional).
    export FFCM_STUB_GOOGLE_SUB="${FFCM_STUB_GOOGLE_SUB:-google-10000000-0000-4000-8000-000000000002}"
    [ -f "$raiz/web/dist/index.html" ] || (cd "$raiz" && pnpm run -s build:web)
    porta=${FFCM_SERVIDOR_LOCAL_PORTA:-55427}
    log=$(mktemp)
    "$0" servir "$funcao" "$@" >"$log" 2>&1 &
    servidor=$!
    trap 'kill "$servidor" 2>/dev/null || :; rm -f -- "$log"; eval "${restaurar_grant:-:}"' EXIT
    for _ in $(seq 1 60); do
      grep -q 'servidor-local:' "$log" && break
      kill -0 "$servidor" 2>/dev/null || { cat "$log"; exit 1; }
      sleep 1
    done
    eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
    cd "$raiz"
    [ "${FFCM_INTEGRACOES_STUB:-1}" = 0 ] || export FFCM_INTEGRACOES_STUB_URL="http://127.0.0.1:${FFCM_STUB_PORTA:-55428}"
    FFCM_SERVIDOR_LOCAL_PORTA=$porta "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
      pnpm exec playwright test --config playwright.e2e-conectado.config.ts
    ;;
  estado)
    if [ -f "$dono_arquivo" ]; then cat "$dono_arquivo"; else echo "pilha: sem dono registrado."; fi
    docker ps --format '{{.Names}}\t{{.Status}}' | grep '_ffcmapp' || echo "pilha: nada de pé."
    ;;
  parar)
    exigir_dono
    "$local_dir/com-trava.sh" pilha "$local_dir/pilha-edge-local.sh" parar
    rm -f -- "$dono_arquivo"
    ;;
  *) echo "pilha: modo inválido: $modo" >&2; exit 64 ;;
esac
