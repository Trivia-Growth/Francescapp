#!/bin/sh
# Reserve a pilha compartilhada com a coordenação antes de executar.
# Uso: scripts/paridade-edge/barreiras-rodar.sh (pilha livre e descartável).
# Node usa PostgreSQL com TLS e Deno usa Supavisor em modo transação.
set -eu
case "${FFCM_PROVA_EDGE_FUNCAO:-}" in '' | api) ;; *) echo 'FFCM_PROVA_EDGE_FUNCAO aceita só api.' >&2; exit 64 ;; esac
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ] || [ "${1:-}" != --sob-guarda ]; then
  exec scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh \
    "$raiz/scripts/paridade-edge/barreiras-rodar.sh" --sob-guarda
fi

pilha=scripts/local/pilha-edge-local.sh
banco=supabase_db_ffcmapp
dono=${FFCM_PILHA_DONO:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha.dono}
porta=${FFCM_EDGE_PORTA:-55426}
case "$porta" in
  5542[6-9]|5543[0-9]) ;;
  *) echo 'Escolha uma porta local do Francescapp entre 55426 e 55439.' >&2; exit 64 ;;
esac
if [ -e "$dono" ] || docker ps -a --format '{{.Names}}' | grep -q '^supabase_.*_ffcmapp$' ||
  [ -n "$(ss -H -ltn "( sport >= :55421 and sport <= :55425 ) or sport = :$porta")" ]; then
  echo 'A pilha compartilhada ou as portas do Francescapp estão ocupadas.' >&2
  exit 75
fi

umask 077
resultados=$(mktemp -d "$HOME/.cache/ffcm-barreiras.XXXXXXXX")
export TMPDIR="$resultados" FFCM_PILHA_DIR="$resultados/pilha" FFCM_PILHA_SUPAVISOR=1
export FFCM_ACESSO_PACIENTE_ATIVADO=true FFCM_BARREIRA_ACESSO_ATIVADA=true FFCM_CONTATO_ATIVADO=true
export FFCM_BARREIRA_EQUIPE_ATIVADA=true FFCM_TAREFAS_ATIVADAS=true FFCM_TAREFAS_ESCRITA_ATIVADA=true
export FFCM_BARREIRA_TAREFA_ATIVADA=true
servidor=

sql() { docker exec -i "$banco" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }

encerrar_servidor() {
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
    servidor=
  fi
}

limpar() {
  saida=$?
  encerrar_servidor
  # Restaura a pilha livre do início. Só remove contêineres iniciados por este roteiro.
  if docker ps -a --filter "label=com.supabase.cli.workdir=$FFCM_PILHA_DIR" --format '{{.Names}}' | grep -q '^supabase_.*_ffcmapp$'; then
    pnpm run -s pilha parar || saida=1
    if docker ps -a --format '{{.Names}}' | grep -q '^supabase_.*_ffcmapp$'; then
      echo 'A pilha do ensaio ainda tem contêineres.' >&2
      exit 1
    fi
  fi
  rm -r -- "$resultados"
  exit "$saida"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

pnpm run -s pilha subir sessao
if [ "$(docker inspect --format '{{.State.Running}}' supabase_pooler_ffcmapp)" != true ]; then
  echo 'Supavisor local indisponível na porta 55425.' >&2
  exit 1
fi
"$pilha" migrar
sql < scripts/paridade-edge/barreiras.sql
eval "$("$pilha" ambiente)"
export FFCM_APP_ORIGIN=http://localhost:55427 FFCM_PROVA_EDGE_BASE="http://127.0.0.1:$porta"

tentativas=0
until curl -fs --noproxy '*' --max-time 2 -o /dev/null -H "apikey: $FFCM_SUPABASE_ANON_KEY" "$FFCM_SUPABASE_URL/rest/v1/"; do
  if [ "$tentativas" -ge 75 ]; then
    echo 'PostgREST local ainda não carregou o esquema api.' >&2
    exit 1
  fi
  tentativas=$((tentativas + 1))
  sleep 1
done

servir() {
  encerrar_servidor
  log="$resultados/$1.log"
  env FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
    FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= \
    "${DENO:-$HOME/.deno/bin/deno}" run --frozen --allow-net --allow-env --allow-read \
    --config supabase/functions/deno.json scripts/paridade-edge/barreiras-servir.ts \
    "$1" "$porta" >"$log" 2>&1 9>&- &
  servidor=$!
  tentativas=0
  until grep -q "^Listening on $FFCM_PROVA_EDGE_BASE/" "$log"; do
    if ! kill -0 "$servidor" 2>/dev/null || [ "$tentativas" -ge 60 ]; then
      cat "$log" >&2
      exit 1
    fi
    tentativas=$((tentativas + 1))
    sleep 0.5
  done
}

provar() {
  printf '%s %s\n' "$1" "$2"
  FFCM_PROVA_BARREIRA="$1" node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
    scripts/paridade-edge/barreiras.ts "$2"
}

rotas='acesso:acessos contato:contatos equipe:equipe tarefa:tarefas'
for item in $rotas; do
  funcao="barreira-${item%:*}"
  servir "$funcao"
  status=$(curl -sS --noproxy '*' --max-time 7 -o /dev/null -w '%{http_code}' \
    "$FFCM_PROVA_EDGE_BASE/${FFCM_PROVA_EDGE_FUNCAO:-$funcao}/api/${item#*:}/barreira")
  if [ "$status" != 404 ]; then
    printf '%s direto sem assinatura: HTTP %s, esperava 404.\n' "$funcao" "$status" >&2
    exit 1
  fi
  provar "$funcao" vigente
  provar "$funcao" escrita
done

# O último listener é o de tarefa. A negativa preserva as duas reservas já comprovadas.
sql -c "update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
  revogado_por_usuario_id='10000000-0000-4000-8000-000000000001',
  motivo_revogacao_cifrado=motivo_concessao_cifrado
  where id='51000000-0000-4000-8000-000000000001';"
provar barreira-tarefa sem_acesso
sql < scripts/paridade-edge/barreiras-autorizacao.sql
printf '%s\n' 'SQL direto: autorização, reservas, recibos, época final e 48 eventos de escrita confirmados.'

sql -c "delete from auth.sessions where id in
  ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002');"
for item in $rotas; do
  funcao="barreira-${item%:*}"
  servir "$funcao"
  provar "$funcao" revogada
done
