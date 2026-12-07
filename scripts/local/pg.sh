#!/bin/sh
# Uso: scripts/local/pg.sh <comando> [argumentos...]
#      scripts/local/pg.sh scripts/testar-avisos-local.sh
#
# Roda um comando que espera os binários do PostgreSQL (initdb, pg_ctl, psql, createdb) no
# PATH. Se o host tiver PostgreSQL nativo, usa-o; senão sobe (uma vez) o contêiner de
# ferramentas `ffcm-pg` com a mesma imagem de produção (public.ecr.aws/supabase/postgres
# 17.12.0.002, que traz pg_cron 1.6.4, supabase_vault e btree_gist) e põe na frente do PATH os
# atalhos de scripts/local/bin, que executam os binários dentro dele.
#
# Cada suíte continua criando o próprio cluster descartável (initdb em /tmp): papéis,
# superusuário e parâmetros de postmaster não vazam entre suítes. O contêiner fica sem rede
# (--network none), monta $HOME só para leitura e /tmp no mesmo caminho (algumas provas exigem
# o socket em /tmp/ffcm-*), e só ocupa memória enquanto há clusters de pé. No Docker rootless o
# root do contêiner é o usuário do host; dono e permissões ficam em bin/_pg-no-conteiner.
#
# Tudo passa pela guarda anti-produção (guarda-local.sh).
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
[ "$#" -ge 1 ] || { echo "uso: $0 <comando> [argumentos...]" >&2; exit 64; }

if [ "${FFCM_PG_NATIVO:-}" != 1 ] && { [ "${FFCM_PG_NATIVO:-}" = 0 ] || ! command -v initdb >/dev/null 2>&1; }; then
  imagem=${FFCM_PG_IMAGEM:-public.ecr.aws/supabase/postgres:17.12.0.002}
  conteiner=${FFCM_PG_CONTEINER:-ffcm-pg}
  # Teto de memória do contêiner compartilhado: com 3g, duas rodadas simultâneas (ou uma rodada
  # com várias suítes pesadas) estouravam o limite e o OOM killer matava clusters de outras
  # suítes ("server closed the connection", "terminated by signal 9"). Só ocupa RAM enquanto há
  # clusters de pé.
  memoria=${FFCM_PG_MEMORIA:-8g}
  # Suítes em paralelo chegam aqui juntas: só uma cria o contêiner.
  exec 8>>"${XDG_RUNTIME_DIR:-/tmp}/ffcm-pg-conteiner.lock"
  flock 8
  # TMPDIR em disco (fora do /tmp, que é tmpfs na VM) também precisa de escrita no contêiner:
  # é onde as suítes criam os clusters. Montagem diferente da atual recria o contêiner.
  temporario=$(CDPATH= cd -- "${TMPDIR:-/tmp}" 2>/dev/null && pwd -P || echo /tmp)
  case "$temporario" in /tmp | /tmp/*) extra= ;; *) extra=$temporario ;; esac
  atual=$(docker inspect -f '{{.Config.Image}} {{.State.Running}} {{index .Config.Labels "ffcm.tmpdir"}}' "$conteiner" 2>/dev/null || :)
  if [ "$atual" != "$imagem true $extra" ]; then
    docker rm -f "$conteiner" >/dev/null 2>&1 || :
    # shellcheck disable=SC2046
    docker run -d --name "$conteiner" --init --network none --user 0 \
      --memory "$memoria" --memory-swap "$memoria" --cpus 6 --shm-size 1g --label "ffcm.tmpdir=$extra" \
      -v "$HOME:$HOME:ro" -v /tmp:/tmp $( [ -z "$extra" ] || printf -- '-v %s:%s' "$extra" "$extra") \
      --entrypoint sleep "$imagem" infinity >/dev/null
    # O grupo 0 do contêiner é o grupo do usuário no host: com ele o servidor atravessa $HOME
    # (0750) e lê os SQL do projeto em pg_read_file, como um PostgreSQL nativo leria.
    docker exec -u 0 "$conteiner" usermod -aG root postgres
  fi
  # Contêiner já de pé com outro teto: ajusta sem recriar (recriar mataria clusters de quem roda).
  docker update --memory "$memoria" --memory-swap "$memoria" "$conteiner" >/dev/null 2>&1 || :
  exec 8>&-
  PATH="$local_dir/bin:$PATH"
  export PATH FFCM_PG_CONTEINER="$conteiner"
fi

exec "$local_dir/guarda-local.sh" "$@"
