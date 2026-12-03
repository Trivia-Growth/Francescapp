#!/bin/sh
# Paridade Netlify × Edge do lote 5 (conteúdo clínico) na pilha local, função por função.
# Node conecta ao PostgreSQL por TLS direto; o Deno usa o Supavisor em modo transação (D8), sem
# pool no isolate. Rodar sob a trava da pilha, com ela de pé e FFCM_PILHA_SUPAVISOR=1:
#   scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh sh scripts/paridade-edge/clinico.sh [funcao...]
# O histórico de anamnese fica desligado (fora do lote 5, entrega própria).
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
pilha="$raiz/scripts/local/pilha-edge-local.sh"
cd "$raiz"
sql() { docker exec -i supabase_db_ffcmapp psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }

if [ "$(docker inspect --format '{{.State.Running}}' supabase_pooler_ffcmapp 2>/dev/null)" != true ]; then
  echo 'A pilha descartável do Francescapp deve estar de pé com o Supavisor em :55425 (FFCM_PILHA_SUPAVISOR=1).' >&2
  exit 1
fi
# Faixa do Francescapp; nunca a 8000, que outros projetos da VM usam.
porta=${FFCM_EDGE_PORTA:-55426}
case "$porta" in
  5542[6-9]|5543[0-9]) ;;
  *) echo 'Escolha uma porta local do Francescapp entre 55426 e 55439.' >&2; exit 64 ;;
esac
export FFCM_EDGE_PORTA="$porta"
# Deno pelo pooler em modo transação, como o isolate publicado (D8).
d8="FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA="

interruptores() { # variáveis de ambiente que ligam a função (padrão de última instância)
  case "$1" in
    anamnese) echo FFCM_ANAMNESE_ATIVADA ;; # histórico fica desligado (fora do lote 5)
    diario) echo FFCM_DIARIO_ATIVADO ;;
    saude) echo FFCM_SAUDE_ATIVADA ;;
    linha-tempo) echo FFCM_LINHA_TEMPO_ATIVA ;;
    contexto-cuidado) echo FFCM_CONTEXTO_CUIDADO_ATIVADO ;;
    rede-cuidado) echo FFCM_REDE_CUIDADO_ATIVADA ;;
    pendencias) echo FFCM_PENDENCIAS_ATIVADAS ;;
    documentos) echo ;; # só o banco liga (ffcm.documentos.ativo), como na rota Netlify
  esac
}

documentos_no_banco() { # $1 = valor JSON
  sql -v "valor=$1" >/dev/null <<'SQL'
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
values (gen_random_uuid(), 'ffcm.documentos.ativo', :'valor'::jsonb, 'booleano', 'Documentos (fixture local)', 'servidor')
on conflict (chave) do update set valor = excluded.valor;
SQL
}

deno_pid=
encerrar_deno() {
  [ -n "$deno_pid" ] || return 0
  kill "$deno_pid" 2>/dev/null || :
  wait "$deno_pid" 2>/dev/null || :
  deno_pid=
}
documentos_alterado=false
limpar() {
  encerrar_deno
  if [ "$documentos_alterado" = true ]; then
    if [ -n "$documentos_anterior" ]; then
      documentos_no_banco "$documentos_anterior"
    else
      sql -c "delete from identidade.configuracao_sistema where chave = 'ffcm.documentos.ativo'" >/dev/null
    fi
  fi
}

# Entrypoint real sob Deno; o wrapper do lote 3 só troca o bind para 127.0.0.1:$porta (as funções
# chamam Deno.serve sem porta, que cairia na 8000).
servir() { # funcao [VAR=valor...]
  funcao_servida=$1; shift
  encerrar_deno
  log="${TMPDIR:-/tmp}/ffcm-clinico-deno-$funcao_servida.log"
  # 9>&-: o Deno em segundo plano não herda o descritor da trava (senão a segura depois do fim).
  env "$@" "${DENO:-$HOME/.deno/bin/deno}" run --frozen --allow-net --allow-env --allow-read \
    --config supabase/functions/deno.json scripts/paridade-edge/plano-servir.ts \
    "$funcao_servida" "$porta" > "$log" 2>&1 9>&- &
  deno_pid=$!
  tentativas=0
  until grep -q "^Listening on http://127.0.0.1:$porta/" "$log"; do
    if ! kill -0 "$deno_pid" 2>/dev/null || [ "$tentativas" -ge 60 ]; then
      cat "$log" >&2
      exit 1
    fi
    tentativas=$((tentativas + 1)); sleep 0.5
  done
}

if [ -n "$(ss -H -ltn "sport = :$porta")" ]; then
  echo "A porta local $porta já está ocupada." >&2
  exit 1
fi
funcoes=${*:-anamnese diario saude linha-tempo contexto-cuidado rede-cuidado pendencias documentos}
gravou_diario=false
"$pilha" cofre >/dev/null
# Migrations ainda não aplicadas em produção (maiores que versao-maxima.txt), como o base-producao
# faz: a pilha restaura só o esquema de referência. Use uma pilha recém-subida.
# Nesta pilha o supabase_admin criou os papéis restaurados. É o executor local
# capaz de aplicar migrations que precisam conceder temporariamente esses papéis.
maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
for migration in $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m'); do
  sql < "$migration" >/dev/null
  printf 'ok     migration %s\n' "${migration##*/}"
done
"$pilha" fixture clinico >/dev/null
eval "$("$pilha" ambiente)"
trap limpar EXIT
# O esquema de referência é restaurado depois que o PostgREST inicia; sem esperar o cache do
# esquema `api`, as primeiras chamadas caem em 503 (como no lote 3).
tentativas=0
until curl -fs --max-time 2 -o /dev/null -H "apikey: $FFCM_SUPABASE_ANON_KEY" "$FFCM_SUPABASE_URL/rest/v1/"; do
  if [ "$tentativas" -ge 75 ]; then echo 'PostgREST local ainda não carregou o esquema api.' >&2; exit 1; fi
  tentativas=$((tentativas + 1)); sleep 1
done
falhou=0
rodar() { # rótulo, comando...
  rotulo=$1; shift
  if "$@"; then ultimo=0; printf 'ok     %s\n' "$rotulo"; else ultimo=1; falhou=1; printf 'FALHOU %s\n' "$rotulo"; fi
}
for funcao in $funcoes; do
  if [ "$funcao" = documentos ] && [ "$documentos_alterado" = false ]; then
    documentos_anterior=$(sql -At -c "select valor from identidade.configuracao_sistema where chave = 'ffcm.documentos.ativo'")
    documentos_alterado=true
  fi
  for fase in ligada desligada; do
    valor=false; [ "$fase" = ligada ] && valor=true
    vars=""; for v in $(interruptores "$funcao"); do vars="$vars $v=$valor"; done
    [ "$funcao" = documentos ] && documentos_no_banco "$valor"
    # shellcheck disable=SC2086
    servir "$funcao" $d8 $vars
    if [ "$fase" = ligada ]; then
      # Primeira requisição do processo Deno novo, cinco quentes e recusa de acesso direto.
      # shellcheck disable=SC2086
      rodar "$funcao medida e acesso direto" env $vars node --experimental-transform-types --no-warnings \
        scripts/paridade-edge/clinico-cifra.ts "$funcao" medir
    fi
    # shellcheck disable=SC2086
    rodar "$funcao $fase" env $vars node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
      "scripts/paridade-edge/clinico-$funcao.ts" "$fase"
    if [ "$fase" = ligada ]; then
      case "$funcao" in
        saude|contexto-cuidado)
          # shellcheck disable=SC2086
          rodar "$funcao cifra" env $vars node --experimental-transform-types --no-warnings \
            scripts/paridade-edge/clinico-cifra.ts "$funcao"
          ;;
        diario|linha-tempo)
          if [ "$funcao" = diario ] || [ "$gravou_diario" = true ]; then
            # A linha do tempo lê as duas evoluções já gravadas pelo diário neste ensaio.
            # shellcheck disable=SC2086
            rodar "$funcao audiência" env $vars node --experimental-transform-types --no-warnings \
              scripts/paridade-edge/clinico-cifra.ts "$funcao" audiencia
            [ "$ultimo" = 1 ] || [ "$funcao" != diario ] || gravou_diario=true
          else
            echo 'AVISO  linha-tempo audiência não rodou: exige diario antes na mesma execução' >&2
          fi
          ;;
      esac
      case "$funcao" in
        anamnese|diario|saude|contexto-cuidado|rede-cuidado|pendencias|documentos)
          # shellcheck disable=SC2086
          rodar "$funcao escritas" env $vars node --experimental-transform-types --no-warnings \
            scripts/prova-paridade-edge-local.ts scripts/paridade-edge/clinico-escritas.ts "$funcao"
          ;;
      esac
    fi
  done
done
exit "$falhou"
