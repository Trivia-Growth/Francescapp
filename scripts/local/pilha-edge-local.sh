#!/bin/sh
# Uso: scripts/local/pilha-edge-local.sh subir <lote>   pilha + esquema de produção + fixture do lote
#      scripts/local/pilha-edge-local.sh fixture <lote> recarrega só a fixture (zera a anterior)
#      scripts/local/pilha-edge-local.sh migrar          aplica migrations após a referência descartável
#      scripts/local/pilha-edge-local.sh cofre          TLS + cofre fictício na pilha de pé (subir já faz)
#      scripts/local/pilha-edge-local.sh servir <funcao> [env extra...]  Edge Function sob Deno (FFCM_EDGE_PORTA, padrão 55426)
#      scripts/local/pilha-edge-local.sh ambiente       imprime os `export` para a prova de paridade
#      scripts/local/pilha-edge-local.sh parar
# FFCM_PILHA_SUPAVISOR=1 inclui o pooler em modo transação na porta 55425 (slot 1).
#
# Slot (FFCM_PILHA_SLOT, 1 a 4, padrão 1): o slot k desloca todas as portas em (k-1)*20 e exige
# FFCM_PILHA_PROJETO próprio (project_id da CLI, logo contêineres, rede e volume próprios). O
# slot 1 é a pilha histórica (project_id ffcmapp, portas 55421-55439). Quem escolhe o slot, guarda
# o dono e limpa no fim é scripts/local/pilha.sh; ver docs/processo/pilhas-locais.md.
#
# Pilha Supabase LOCAL para provar paridade Netlify × Edge Function (migrar-rotas-para-edge-
# functions): banco, Auth, PostgREST e Kong, com o ESQUEMA DE PRODUÇÃO de
# supabase/referencia/producao (a cadeia de migrations não aplica do zero; ver
# docs/processo/divida-cadeia-migrations.md) e a fixture fictícia scripts/paridade-edge/<lote>.sql.
# Sobe a partir de uma cópia do config.toml sem migrations, sob a trava ffcm-pilha. As chaves
# impressas por `ambiente` são as de demonstração da pilha local, nunca as de um projeto remoto.
set -eu
case "${FFCM_PROVA_EDGE_FUNCAO:-}" in '' | api) ;; *) echo 'FFCM_PROVA_EDGE_FUNCAO aceita só api.' >&2; exit 64 ;; esac
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
trabalho=${FFCM_PILHA_DIR:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha-edge}
slot=${FFCM_PILHA_SLOT:-1}
case "$slot" in [1-4]) ;; *) echo 'pilha-edge: FFCM_PILHA_SLOT vai de 1 a 4.' >&2; exit 64 ;; esac
projeto=${FFCM_PILHA_PROJETO:-ffcmapp}
case "$projeto" in *[!a-z0-9-]* | '') echo 'pilha-edge: FFCM_PILHA_PROJETO inválido.' >&2; exit 64 ;; esac
case "$slot:$projeto" in
  1:ffcmapp) ;;
  1:* | *:ffcmapp) echo 'pilha-edge: o project_id ffcmapp é só do slot 1; os demais slots têm projeto próprio.' >&2; exit 64 ;;
esac
banco=supabase_db_ffcmapp
[ "$projeto" = ffcmapp ] || banco=supabase_db_$projeto
trava=pilha
[ "$slot" = 1 ] || trava=pilha-$slot
# Faixa do Francescapp (554xx), 20 portas por slot; nunca a 8000, que outros projetos da VM usam.
desloc=$(( (slot - 1) * 20 ))
porta_api=$((55421 + desloc))
porta_db=$((55422 + desloc))
porta_edge=${FFCM_EDGE_PORTA:-$((55426 + desloc))}
case "$porta_edge" in *[!0-9]*) echo 'pilha-edge: porta inválida.' >&2; exit 64 ;; esac
modo=${1:?modo: subir|fixture|migrar|servir|ambiente|parar}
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

# Cofre local para rotas com pool (lote 5 em diante): TLS no banco com CA fictícia gerada aqui,
# papel de login do cofre com senha local, as memberships SET-only que o runtime assume e chaves
# fictícias no Vault. Nada disto é versionado: CA, chave do servidor e senha vivem em $trabalho.
cofre() {
  tls="$trabalho/tls"
  if [ ! -f "$tls/ca.crt" ]; then
    mkdir -p "$tls" && chmod 700 "$tls"
    openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=CA ficticia pilha-edge" \
      -keyout "$tls/ca.key" -out "$tls/ca.crt" 2>/dev/null
    openssl req -newkey rsa:2048 -nodes -subj "/CN=db.localhost" \
      -keyout "$tls/server.key" -out "$tls/server.csr" 2>/dev/null
    printf 'subjectAltName=DNS:db.localhost,DNS:localhost\n' > "$tls/san.ext"
    openssl x509 -req -in "$tls/server.csr" -CA "$tls/ca.crt" -CAkey "$tls/ca.key" -CAcreateserial \
      -days 30 -extfile "$tls/san.ext" -out "$tls/server.crt" 2>/dev/null
    (umask 077; head -c 24 /dev/urandom | base64 | tr '+/' '-_' > "$tls/senha-cofre")
  fi
  docker exec -u root "$banco" sh -c 'mkdir -p /var/lib/postgresql/tls && chmod 700 /var/lib/postgresql/tls'
  for arquivo in server.crt server.key; do
    docker exec -i -u root "$banco" sh -c "cat > /var/lib/postgresql/tls/$arquivo" < "$tls/$arquivo"
  done
  docker exec -u root "$banco" sh -c 'chown -R postgres:postgres /var/lib/postgresql/tls && chmod 600 /var/lib/postgresql/tls/server.key'
  sql >/dev/null <<SQL
alter system set ssl_cert_file = '/var/lib/postgresql/tls/server.crt';
alter system set ssl_key_file = '/var/lib/postgresql/tls/server.key';
alter system set ssl = on;
select pg_reload_conf();
alter role ffcmapp_vault_login password '$(cat "$tls/senha-cofre")';
SQL
  sql >/dev/null <<'SQL'
set client_min_messages = warning;
-- Memberships que o runtime assume com SET LOCAL ROLE, sem herança (como produção). Papel que o
-- esquema de produção não tem fica de fora (o runtime que o usaria falha fechado também lá).
do $$ declare papel text; begin
  foreach papel in array array['ffcmapp_vault_executor', 'ffcmapp_atestado_vault_executor',
    'ffcmapp_configuracao_leitor_executor', 'ffcmapp_admissao_executor',
    'ffcmapp_segredo_integracao_executor', 'ffcmapp_agenda_google_executor',
    'ffcmapp_avisos_aparelho_executor', 'ffcmapp_agenda_espelho_executor', 'ffcmapp_agenda_espelho_oauth_executor', 'ffcmapp_agenda_importacao_executor'] loop
    if exists (select 1 from pg_roles where rolname = papel) then
      execute format('grant %I to ffcmapp_vault_login with inherit false, set true', papel);
    end if;
  end loop;
end $$;
-- Chaves fictícias (32 bytes aleatórios), só na pilha local; a fixture não as apaga.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), nome, 'cofre local fictício')
from unnest(array['ffcmapp.cifra.fixture-v1', 'ffcmapp.cifra.fixture-hmac', 'ffcmapp.atestado.fixture-v1']) nome
where not exists (select 1 from vault.secrets s where s.name = nome);
insert into identidade.referencias_atestado_vault (referencia) values ('ffcmapp.atestado.fixture-v1')
on conflict do nothing;
SQL
}

case "$modo" in
  subir)
    lote=${1:?lote}
    if [ "${2:-}" = --so-bootstrap ]; then
      case "${FFCM_AGENDA_PERFIL:-}" in bootstrap-local|bootstrap-isolado) ;; *) exit 77 ;; esac
      [ "$slot" = 3 ] && [ "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1 ] &&
        [ "${FFCM_PILHA_BAIXA_DELEGADA:-}" = externa ] || exit 77
    fi
    rm -rf "$trabalho" && mkdir -p "$trabalho/supabase/migrations"
    # Seções [functions.*] exigem os arquivos das funções; a pilha não serve funções (servir usa Deno).
    awk '/^\[functions\./{pular=1; next} /^\[/{pular=0} !pular' "$raiz/supabase/config.toml" > "$trabalho/supabase/config.toml"
    if [ "$slot" != 1 ]; then
      # Outro project_id e todas as portas deslocadas; Studio e SMTP local desligados (não sobem).
      awk -v d="$desloc" -v p="$projeto" '
        /^project_id = /{ $0 = "project_id = \"" p "\"" }
        /^\[/{ secao = $0 }
        /^port = 554[0-9][0-9]$/{ $0 = "port = " ($3 + d) }
        /^enabled = true$/ && (secao == "[studio]" || secao == "[local_smtp]"){ $0 = "enabled = false" }
        1' "$trabalho/supabase/config.toml" > "$trabalho/supabase/config.slot"
      mv "$trabalho/supabase/config.slot" "$trabalho/supabase/config.toml"
    fi
    if [ "${FFCM_PILHA_ES256:-}" = 1 ]; then
      # Item 32: o Auth de produção assina com ES256 desde 01/12/2026. Opcional aqui porque as
      # provas de paridade ainda forjam tokens HS256 com o segredo local. Chave fictícia, gerada
      # a cada subida, só nesta pasta descartável; nunca versionada.
      (umask 077; printf '[%s]\n' "$(supabase gen signing-key --algorithm ES256 2>/dev/null | head -n 1)" \
        > "$trabalho/supabase/signing_keys.json")
      awk '{ print } /^\[auth\]$/{ print "signing_keys_path = \"./signing_keys.json\"" }' \
        "$trabalho/supabase/config.toml" > "$trabalho/supabase/config.es256"
      mv "$trabalho/supabase/config.es256" "$trabalho/supabase/config.toml"
    fi
    if [ -n "${FFCM_PILHA_JWT_EXPIRY:-}" ]; then
      # Item 32: validade curta do token para provar a renovação sem esperar uma hora.
      case "$FFCM_PILHA_JWT_EXPIRY" in *[!0-9]*) echo 'FFCM_PILHA_JWT_EXPIRY: segundos.' >&2; exit 64 ;; esac
      awk -v s="$FFCM_PILHA_JWT_EXPIRY" '{ print } /^\[auth\]$/{ print "jwt_expiry = " s }' \
        "$trabalho/supabase/config.toml" > "$trabalho/supabase/config.exp"
      mv "$trabalho/supabase/config.exp" "$trabalho/supabase/config.toml"
    fi
    excluidos=studio,realtime,storage-api,imgproxy,mailpit,postgres-meta,vector,logflare,edge-runtime
    if [ "${FFCM_PILHA_SUPAVISOR:-}" != 1 ]; then excluidos="$excluidos,supavisor"; fi
    (cd "$trabalho" && "$local_dir/com-trava.sh" "$trava" supabase start --ignore-health-check \
      -x "$excluidos") >/dev/null
    if [ "${2:-}" = --so-bootstrap ]; then exit 0; fi
    referencia="$raiz/supabase/referencia/producao"
    existentes=$(sql -At -c "select rolname from pg_roles")
    # Papéis citados pelo dump e ausentes da imagem, como base-producao os cria.
    grep -oE '(OWNER TO|TO|FROM) "[a-z_][a-z0-9_]*"' "$referencia/schema.sql" | grep -oE '"[a-z_0-9]+"' | tr -d '"' | sort -u |
      grep -vxF -e public -e "$existentes" | while read -r papel; do
        case "$papel" in *_login) atributo=login ;; *) atributo=nologin ;; esac
        echo "create role \"$papel\" $atributo noinherit;"
      # Como postgres, como em produção (as migrations os criaram como postgres): no PG16+ o
      # criador recebe ADMIN automático, que as migrations usam para conceder SET a si mesmas.
      done | docker exec -i "$banco" psql -X -q -U postgres -d postgres -v ON_ERROR_STOP=1 >/dev/null
    sql < "$referencia/schema.sql" > "$trabalho/restauracao.log" 2>&1 || {
      grep -m5 ERROR "$trabalho/restauracao.log"; exit 1; }
    sql < "$referencia/complemento.sql" >/dev/null
    # Grants em vault/extensions/auth/storage que o dump de esquema não traz (sem eles as
    # funções SECURITY DEFINER que leem o cofre falham).
    sql < "$referencia/privilegios-externos.sql" >/dev/null
    cofre
    sql -c "revoke all on public.usuario from anon, authenticated;" >/dev/null
    fixture "$lote"
    echo "pilha-edge: de pé no slot $slot (API 127.0.0.1:$porta_api, projeto $projeto)."
    ;;
  fixture) fixture "${1:?lote}" ;;
  migrar)
    eval "detida=\${FFCM_TRAVA_DETIDA_$(printf '%s' "$trava" | tr 'a-z-' 'A-Z_'):-}"
    if [ "$detida" != 1 ]; then
      exec "$local_dir/com-trava.sh" "$trava" "$local_dir/guarda-local.sh" "$0" migrar
    fi
    # A pilha deste diretório precisa ter sido restaurada da referência nesta execução.
    if [ "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$banco")" != "$trabalho" ]; then
      echo 'pilha-edge: migrations exigem a pilha descartável deste diretório.' >&2
      exit 75
    fi
    maxima=$(cat "$raiz/supabase/referencia/producao/versao-maxima.txt")
    for arquivo in "$raiz"/supabase/migrations/*.sql; do
      nome=${arquivo##*/}
      [ "${nome%%_*}" -gt "$maxima" ] || continue
      sql < "$arquivo" >/dev/null
    done
    sql -c "notify pgrst, 'reload schema'" >/dev/null
    ;;
  cofre) cofre; echo "pilha-edge: TLS e cofre fictício aplicados." ;;
  ambiente)
    status_env=$(cd "$trabalho" && supabase status -o env 2>/dev/null) || exit 1
    printf '%s\n' "$status_env" | awk -F= '
      $1=="ANON_KEY"{gsub(/"/,"",$2); if($2 !~ /^[a-zA-Z0-9_.-]+$/) exit 1; print "export FFCM_SUPABASE_ANON_KEY=" $2}
      $1=="JWT_SECRET"{gsub(/"/,"",$2); if($2 !~ /^[a-zA-Z0-9_./+=-]+$/) exit 1; print "export FFCM_PROVA_JWT_SECRET=" $2}
      $1=="SERVICE_ROLE_KEY"{gsub(/"/,"",$2); if($2 !~ /^[a-zA-Z0-9_.-]+$/) exit 1; print "export FFCM_PROVA_SERVICE_ROLE_KEY=" $2}'
    [ -f "$trabalho/assinatura" ] || (umask 077; head -c 36 /dev/urandom | base64 | tr '+/' '-_' > "$trabalho/assinatura")
    echo "export FFCM_PROXY_ASSINATURA_MESTRA=$(cat "$trabalho/assinatura")"
    echo "export FFCM_SUPABASE_URL=http://127.0.0.1:$porta_api"
    # Pilha ES256 (FFCM_PILHA_ES256=1): as sessões fictícias das provas assinam com a chave dela.
    if [ -f "$trabalho/supabase/signing_keys.json" ]; then
      echo "export FFCM_PROVA_CHAVE_ES256='$trabalho/supabase/signing_keys.json'"
    fi
    if [ "$slot" != 1 ]; then
      echo "export FFCM_PILHA_SLOT=$slot FFCM_PILHA_PROJETO=$projeto FFCM_PILHA_DIR='$trabalho'"
    fi
    echo "export FFCM_APP_ORIGIN=http://localhost:5173"
    echo "export FFCM_PROVA_EDGE_BASE=http://127.0.0.1:$porta_edge"
    if [ -f "$trabalho/tls/ca.crt" ]; then
      echo "export FFCM_VAULT_DB_HOST=db.localhost FFCM_VAULT_DB_PORT=$porta_db FFCM_VAULT_DB_NAME=postgres"
      echo "export FFCM_VAULT_DB_USER=ffcmapp_vault_login FFCM_VAULT_DB_PASSWORD=$(cat "$trabalho/tls/senha-cofre")"
      echo "export FFCM_VAULT_DB_CA='$(cat "$trabalho/tls/ca.crt")'"
      echo "export FFCM_VAULT_CIFRA_KEY_ID=fixture-v1 FFCM_VAULT_ATESTADO_KEY_ID=fixture-v1"
      echo "export FFCM_VAULT_CIFRA_REFERENCIAS=fixture-v1=ffcmapp.cifra.fixture-v1"
      echo "export FFCM_VAULT_HMAC_REFERENCIA=ffcmapp.cifra.fixture-hmac"
    fi
    ;;
  servir)
    funcao=${1:?funcao}; shift
    pid=$(ss -Hltpn "sport = :$porta_edge" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 || :)
    [ -z "$pid" ] || { kill "$pid"; sleep 1; }
    eval "$("$0" ambiente)"
    # Deno CLI, não o Edge Runtime: os dois lados precisam do mesmo FFCM_SUPABASE_URL, porque o
    # nome do cookie do Supabase deriva do host. O runtime publicado é provado no deploy preview.
    set -- "$@" nohup "${DENO:-$HOME/.deno/bin/deno}" run --allow-net --allow-env --allow-read \
      --config supabase/functions/deno.json
    # FFCM_PROVA_EDGE_FUNCAO=api serve a agregadora no lugar da função de domínio (design E11).
    [ "${FFCM_PROVA_EDGE_FUNCAO:-}" != api ] || funcao=api
    case "$funcao" in
      barreira-acesso|barreira-contato|barreira-equipe|barreira-tarefa)
        set -- "$@" scripts/paridade-edge/barreiras-servir.ts "$funcao" "$porta_edge" ;;
      *) set -- "$@" "supabase/functions/$funcao/index.ts" --porta-local "$porta_edge" ;;
    esac
    cd "$raiz" && env "$@" > "$trabalho/deno-$funcao-$porta_edge.log" 2>&1 9>&- &
    sleep 6; tail -1 "$trabalho/deno-$funcao-$porta_edge.log"
    ;;
  parar)
    pid=$(ss -Hltpn "sport = :$porta_edge" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 || :)
    [ -z "$pid" ] || kill "$pid"
    # Só para o projeto deste slot: diretório com config de outro project_id fica intocado.
    if [ "$(sed -n 's/^project_id = "\(.*\)"$/\1/p' "$trabalho/supabase/config.toml" 2>/dev/null)" = "${banco#supabase_db_}" ]; then
      (cd "$trabalho" && supabase stop --no-backup) >/dev/null 2>&1 || :
    fi
    echo "pilha-edge: parada."
    ;;
  *) echo "pilha-edge: modo inválido: $modo" >&2; exit 64 ;;
esac
