#!/bin/sh
# Uso: scripts/local/pilha-edge-local.sh subir <lote>   pilha + esquema de produção + fixture do lote
#      scripts/local/pilha-edge-local.sh fixture <lote> recarrega só a fixture (zera a anterior)
#      scripts/local/pilha-edge-local.sh servir <funcao> [env extra...]  Edge Function sob Deno :8000
#      scripts/local/pilha-edge-local.sh ambiente       imprime os `export` para a prova de paridade
#      scripts/local/pilha-edge-local.sh parar
#
# Pilha Supabase LOCAL para provar paridade Netlify × Edge Function (migrar-rotas-para-edge-
# functions): banco, Auth, PostgREST e Kong, com o ESQUEMA DE PRODUÇÃO de
# supabase/referencia/producao (a cadeia de migrations não aplica do zero; ver
# docs/processo/divida-cadeia-migrations.md) e a fixture fictícia scripts/paridade-edge/<lote>.sql.
# Sobe a partir de uma cópia do config.toml sem migrations, sob a trava ffcm-pilha. As chaves
# impressas por `ambiente` são as de demonstração da pilha local, nunca as de um projeto remoto.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
trabalho=${FFCM_PILHA_DIR:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha-edge}
banco=supabase_db_ffcmapp
modo=${1:?modo: subir|fixture|servir|ambiente|parar}
shift

sql() { docker exec -i "$banco" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }

fixture() {
  arquivo="$raiz/scripts/paridade-edge/${1:?lote}.sql"
  [ -f "$arquivo" ] || { echo "pilha-edge: fixture ausente: $arquivo" >&2; exit 64; }
  # Zera o que uma fixture anterior deixou: só linhas fictícias (@example.test e ids 10000000-/20000000-/30000000-).
  # A trilha de auditoria é só de inserção por gatilho; na pilha local descartável a limpeza da
  # fixture desliga gatilhos só nesta sessão (session_replication_role), nunca fora dela.
  sql >/dev/null <<'SQL'
set session_replication_role = replica;
delete from auditoria.evento where ator_usuario_id::text like '10000000-%' or objeto_id::text like '20000000-%';
delete from identidade.sessao where session_id::text like '20000000-%';
delete from identidade.concessao_equipe where id::text like '30000000-%';
delete from public.usuario where id::text like '10000000-%';
delete from auth.sessions where user_id::text like '10000000-%';
delete from auth.identities where user_id::text like '10000000-%';
delete from auth.users where email like '%@example.test';
delete from identidade.configuracao_auth_nativo where dominio_workspace = 'example.test';
delete from vault.secrets where description = 'fixture local fictícia';
SQL
  sql < "$arquivo" >/dev/null
  echo "pilha-edge: fixture $1 carregada."
}

case "$modo" in
  subir)
    lote=${1:?lote}
    rm -rf "$trabalho" && mkdir -p "$trabalho/supabase/migrations"
    # Seções [functions.*] exigem os arquivos das funções; a pilha não serve funções (servir usa Deno).
    awk '/^\[functions\./{pular=1; next} /^\[/{pular=0} !pular' "$raiz/supabase/config.toml" > "$trabalho/supabase/config.toml"
    (cd "$trabalho" && "$local_dir/com-trava.sh" pilha supabase start --ignore-health-check \
      -x studio,realtime,storage-api,imgproxy,mailpit,postgres-meta,vector,logflare,supavisor,edge-runtime) >/dev/null
    referencia="$raiz/supabase/referencia/producao"
    existentes=$(sql -At -c "select rolname from pg_roles")
    # Papéis citados pelo dump e ausentes da imagem, como base-producao os cria.
    grep -oE '(OWNER TO|TO|FROM) "[a-z_][a-z0-9_]*"' "$referencia/schema.sql" | grep -oE '"[a-z_0-9]+"' | tr -d '"' | sort -u |
      grep -vxF -e public -e "$existentes" | while read -r papel; do
        case "$papel" in *_login) atributo=login ;; *) atributo=nologin ;; esac
        echo "create role \"$papel\" $atributo noinherit;"
      done | sql >/dev/null
    sql < "$referencia/schema.sql" > "$trabalho/restauracao.log" 2>&1 || {
      grep -m5 ERROR "$trabalho/restauracao.log"; exit 1; }
    sql < "$referencia/complemento.sql" >/dev/null
    # Grants em vault/extensions/auth/storage que o dump de esquema não traz (sem eles as
    # funções SECURITY DEFINER que leem o cofre falham).
    sql < "$referencia/privilegios-externos.sql" >/dev/null
    sql -c "revoke all on public.usuario from anon, authenticated;" >/dev/null
    fixture "$lote"
    echo "pilha-edge: de pé (API 127.0.0.1:55421)."
    ;;
  fixture) fixture "${1:?lote}" ;;
  ambiente)
    (cd "$trabalho" && supabase status -o env 2>/dev/null) | awk -F= '
      $1=="ANON_KEY"{gsub(/"/,"",$2); print "export FFCM_SUPABASE_ANON_KEY=" $2}
      $1=="JWT_SECRET"{gsub(/"/,"",$2); print "export FFCM_PROVA_JWT_SECRET=" $2}'
    [ -f "$trabalho/assinatura" ] || (umask 077; head -c 36 /dev/urandom | base64 | tr '+/' '-_' > "$trabalho/assinatura")
    echo "export FFCM_PROXY_ASSINATURA=$(cat "$trabalho/assinatura")"
    echo "export FFCM_SUPABASE_URL=http://127.0.0.1:55421"
    echo "export FFCM_APP_ORIGIN=http://localhost:5173"
    echo "export FFCM_PROVA_EDGE_BASE=http://127.0.0.1:8000"
    ;;
  servir)
    funcao=${1:?funcao}; shift
    pid=$(ss -ltnp 2>/dev/null | grep ':8000 ' | grep -o 'pid=[0-9]*' | cut -d= -f2 || :)
    [ -z "$pid" ] || { kill "$pid"; sleep 1; }
    eval "$("$0" ambiente)"
    # Deno CLI, não o Edge Runtime: os dois lados precisam do mesmo FFCM_SUPABASE_URL, porque o
    # nome do cookie do Supabase deriva do host. O runtime publicado é provado no deploy preview.
    cd "$raiz" && env "$@" nohup "${DENO:-$HOME/.deno/bin/deno}" run --allow-net --allow-env --allow-read \
      --config supabase/functions/deno.json "supabase/functions/$funcao/index.ts" > "$trabalho/deno-$funcao.log" 2>&1 &
    sleep 6; tail -1 "$trabalho/deno-$funcao.log"
    ;;
  parar)
    pid=$(ss -ltnp 2>/dev/null | grep ':8000 ' | grep -o 'pid=[0-9]*' | cut -d= -f2 || :)
    [ -z "$pid" ] || kill "$pid"
    (cd "$trabalho" && supabase stop --no-backup) >/dev/null 2>&1 || :
    echo "pilha-edge: parada."
    ;;
  *) echo "pilha-edge: modo inválido: $modo" >&2; exit 64 ;;
esac
