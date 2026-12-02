#!/bin/sh
# Paridade do lote 3 em pilha descartável com FFCM_PILHA_SUPAVISOR=1 e fixture plano.sql.
# Node usa PostgreSQL com TLS, Deno usa Supavisor em modo transação.
# As nove funções são servidas uma por vez nas fases vigente, revogada e desligada. Mostra só as
# falhas; sai com 1 se alguma fase falhar. Rodar sob a trava da pilha:
#   scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh scripts/paridade-edge/plano-rodar.sh
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
pilha=scripts/local/pilha-edge-local.sh
funcoes=${FFCM_LOTE3_FUNCOES:-"plano aprovador-plano aprovar-objetivo campo-extra-plano habilitacao-plano-crise plano-crise orientacao encaminhamento tarefas-cuidado"}
ligados="FFCM_PLANO_ATIVADO=true FFCM_APROVADOR_PLANO_ATIVO=true FFCM_APROVAR_OBJETIVO_PLANO_ATIVO=true FFCM_CAMPO_EXTRA_PLANO_ATIVO=true FFCM_PLANO_CRISE_ATIVO=true FFCM_ORIENTACOES_ATIVADO=true FFCM_ENCAMINHAMENTOS_ATIVADO=true FFCM_TAREFAS_ATIVADAS=true FFCM_TAREFAS_ESCRITA_ATIVADA=true FFCM_BARREIRA_TAREFA_ATIVADA=true"
desligados=$(echo "$ligados" | sed 's/=true/=false/g')
sql() { docker exec -i supabase_db_ffcmapp psql -X -q -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }
if [ "$(docker inspect --format '{{.State.Running}}' supabase_pooler_ffcmapp 2>/dev/null)" != true ]; then
  echo 'A pilha descartável do Francescapp deve estar de pé com o Supavisor em :55425.' >&2
  exit 1
fi
falhou=0
resultados=$(mktemp -d)
servidor=
encerrar_servidor() {
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
    servidor=
  fi
}
trap 'encerrar_servidor; rm -r -- "$resultados"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

node --experimental-strip-types scripts/paridade-edge/plano-prova-borda.ts
"$pilha" fixture plano
"$pilha" cofre
eval "$("$pilha" ambiente)"

# O esquema de referência é restaurado após o PostgREST iniciar.
tentativas=0
until curl -fs --max-time 2 -o /dev/null -H "apikey: $FFCM_SUPABASE_ANON_KEY" \
  "$FFCM_SUPABASE_URL/rest/v1/"; do
  if [ "$tentativas" -ge 75 ]; then
    echo 'PostgREST local ainda não carregou o esquema api.' >&2
    exit 1
  fi
  tentativas=$((tentativas + 1))
  sleep 1
done
porta=${FFCM_EDGE_PORTA:-55426}
case "$porta" in
  5542[6-9]|5543[0-9]) ;;
  *) echo 'Escolha uma porta local do Francescapp entre 55426 e 55439.' >&2; exit 64 ;;
esac
if [ -n "$(ss -H -ltn "sport = :$porta")" ]; then
  echo "A porta local $porta já está ocupada." >&2
  exit 1
fi
export FFCM_PROVA_EDGE_BASE="http://127.0.0.1:$porta"
node --experimental-strip-types scripts/paridade-edge/plano-dados.ts > "$resultados/dados.sql"
sql < "$resultados/dados.sql"
sql < scripts/paridade-edge/plano-autorizacao.sql >/dev/null
printf 'ok     sessão familiar e grants diretos no banco local\n'

servir() {
  funcao_servida=$1
  shift
  encerrar_servidor
  log="$resultados/$funcao_servida.log"
  env FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
    FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= "$@" "${DENO:-$HOME/.deno/bin/deno}" run --frozen --allow-net --allow-env --allow-read \
    --config supabase/functions/deno.json scripts/paridade-edge/plano-servir.ts \
    "$funcao_servida" "$porta" > "$log" 2>&1 9>&- &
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

fase() { # fase interruptores [funções]
  nome=$1; interruptores=$2; shift 2
  for funcao in "$@"; do
    grep -q "^    $nome: \[" "scripts/paridade-edge/plano-$funcao.ts" || continue
    # shellcheck disable=SC2086
    servir "$funcao" $interruptores
    if [ "$nome" = vigente ]; then
      # shellcheck disable=SC2086
      env $interruptores node --experimental-strip-types scripts/paridade-edge/plano-medir.ts "$funcao"
      if node --experimental-strip-types scripts/paridade-edge/plano-prova-borda.ts "$funcao"; then
        printf 'ok     %-24s acesso direto sem assinatura\n' "$funcao"
      else
        falhou=1
      fi
    fi
    # shellcheck disable=SC2086
    if env $interruptores node --experimental-strip-types scripts/prova-paridade-edge-local.ts \
      "scripts/paridade-edge/plano-$funcao.ts" "$nome" > "$resultados/$funcao-$nome.json"; then
      printf 'ok     %-24s %-9s %s casos\n' "$funcao" "$nome" "$(grep -o '"casos": [0-9]*' "$resultados/$funcao-$nome.json" | grep -o '[0-9]*')"
    else
      falhou=1; printf 'FALHOU %-24s %s\n' "$funcao" "$nome"; cat "$resultados/$funcao-$nome.json"
    fi
  done
}

# shellcheck disable=SC2086
fase vigente "$ligados" $funcoes
# Revogação com efeito imediato: os acessos da família U6 e do profissional U2 a P31.
sql -c "update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
  revogado_por_usuario_id='10000000-0000-4000-8000-000000000001',
  motivo_revogacao_cifrado='{\"formato\":1,\"key_id\":\"fixture\",\"nonce\":\"fixture\",\"ciphertext\":\"fixture\",\"tag\":\"fixture\"}'
  where id in ('50000000-0000-4000-8000-000000000036','50000000-0000-4000-8000-000000000032')" >/dev/null
# shellcheck disable=SC2086
fase revogada "$ligados" $funcoes
# shellcheck disable=SC2086
fase desligada "$desligados" $funcoes
"$pilha" fixture plano >/dev/null
exit "$falhou"
