#!/bin/sh
# Paridade do lote 3 em pilha descartável com FFCM_PILHA_SUPAVISOR=1 e fixture plano.sql.
# Node usa PostgreSQL com TLS, Deno usa Supavisor em modo transação.
# Serve as funções uma por vez, com autorização vigente, revogada, escrita e interruptores
# desligados. Sai com 1 se alguma fase falhar. Rodar sob a trava da pilha:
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
resultados=$(mktemp -d "$HOME/.cache/ffcm-plano.XXXXXXXX")
export TMPDIR="$resultados"
servidor=
fixture_carregada=0
chaves_flags="'ffcm.plano.ativo','ffcm.plano.aprovador_ativo','ffcm.plano.aprovacao_objetivo_ativa',
 'ffcm.campo_extra_plano.ativo','ffcm.plano_crise.ativo','ffcm.orientacoes.ativo',
 'ffcm.encaminhamentos.ativo','ffcm.tarefas.ativas','ffcm.tarefas.escrita_ativa','ffcm.tarefas.barreira_ativa'"

encerrar_servidor() {
  if [ -n "$servidor" ]; then
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
    servidor=
  fi
}
restaurar_fixture() {
  "$pilha" fixture plano >/dev/null || return
  if [ -s "$resultados/dados.sql" ]; then
    sql < "$resultados/dados.sql" || return
  fi
}
limpar() {
  saida=$?
  encerrar_servidor
  if [ "$fixture_carregada" -eq 1 ]; then
    restaurar_fixture || saida=1
  fi
  if [ -f "$resultados/flags.sql" ]; then
    {
      cat <<SQL
begin;
set local session_replication_role = replica;
delete from identidade.configuracao_sistema
  where chave in ($chaves_flags) and rotulo = 'Fixture local de paridade lote 3';
SQL
      cat "$resultados/flags.sql"
      printf 'commit;\n'
    } | sql || saida=1
  fi
  rm -r -- "$resultados"
  exit "$saida"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

node --experimental-transform-types --no-warnings scripts/paridade-edge/plano-prova-borda.ts
fixture_carregada=1
restaurar_fixture
"$pilha" cofre
# Migrations ainda não aplicadas na referência de produção (maiores que versao-maxima.txt),
# como em clinico.sh: a pilha restaura só o esquema de referência. Sem isto, a idempotência de
# criação (#151, 20261202130000) falta no banco local e a escrita Edge recebia SEM_PERMISSAO,
# devolvido como 503 pendencia_externa. A produção já tem a migration.
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
for migration in $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m'); do
  sql < "$migration" >/dev/null
done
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
node --experimental-transform-types --no-warnings scripts/paridade-edge/plano-dados.ts > "$resultados/dados-pendentes.sql"
mv -- "$resultados/dados-pendentes.sql" "$resultados/dados.sql"
sql < "$resultados/dados.sql"
sql -c "select format('update identidade.configuracao_sistema set valor=%L::jsonb where chave=%L;', valor, chave)
 from identidade.configuracao_sistema where chave in ($chaves_flags);" > "$resultados/flags-pendentes.sql"
mv -- "$resultados/flags-pendentes.sql" "$resultados/flags.sql"
configurar_flags() {
  sql <<SQL
begin;
set local session_replication_role = replica;
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo)
select gen_random_uuid(), chave, '$1'::jsonb, 'booleano', 'Fixture local de paridade lote 3'
from unnest(array[$chaves_flags]) as flags(chave)
on conflict (chave) do update set valor = excluded.valor;
commit;
SQL
}
configurar_flags true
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
      env $interruptores node --experimental-transform-types --no-warnings scripts/paridade-edge/plano-medir.ts "$funcao"
      if node --experimental-transform-types --no-warnings scripts/paridade-edge/plano-prova-borda.ts "$funcao"; then
        printf 'ok     %-24s acesso direto sem assinatura\n' "$funcao"
      else
        falhou=1
      fi
    fi
    # shellcheck disable=SC2086
    if env $interruptores node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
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
encerrar_servidor
restaurar_fixture
for funcao in $funcoes; do
  case "$funcao" in aprovar-objetivo) continue ;; esac
  # shellcheck disable=SC2086
  servir "$funcao" $ligados
  # shellcheck disable=SC2086
  if env $ligados node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
    scripts/paridade-edge/plano-escritas.ts "$funcao" > "$resultados/$funcao-escritas.json"; then
    printf 'ok     %-24s escritas  %s casos\n' "$funcao" "$(grep -o '"casos": [0-9]*' "$resultados/$funcao-escritas.json" | grep -o '[0-9]*')"
  else
    falhou=1; printf 'FALHOU %-24s escritas\n' "$funcao"; cat "$resultados/$funcao-escritas.json"
  fi
done
configurar_flags false
# shellcheck disable=SC2086
fase desligada "$desligados" $funcoes
exit "$falhou"
