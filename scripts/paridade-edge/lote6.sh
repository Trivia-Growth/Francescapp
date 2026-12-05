#!/bin/sh
# Paridade HTTP e provas de integração no Deno, pela pilha Supabase local do Francescapp.
# A execução detém ffcm-pilha da subida até a limpeza, com chaves e usuários fictícios.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
local_dir=scripts/local
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec "$local_dir/com-trava.sh" pilha "$local_dir/guarda-local.sh" sh "$0" "$@"
fi

if docker inspect --format '{{.State.Running}}' supabase_db_ffcmapp 2>/dev/null | grep -qx true; then
  echo 'lote6: a pilha já está em uso. Consulte pnpm run pilha estado.' >&2
  exit 75
fi
if [ -n "$(ss -Hltn 'sport = :55426 or sport = :55428')" ]; then
  echo 'lote6: porta Edge ou do simulador em uso.' >&2
  exit 75
fi

mkdir -p "$raiz/tmp"
trabalho=$(mktemp -d "$raiz/tmp/lote6.XXXXXX")
export FFCM_PILHA_DIR="$trabalho/pilha"
export FFCM_EDGE_PORTA=55426
export FFCM_PILHA_SUPAVISOR=1
export FFCM_INTEGRACOES_REAIS_LOCAL=0
stub_pid=
parar_stub() {
  if [ -n "$stub_pid" ]; then
    kill "$stub_pid" 2>/dev/null || :
    wait "$stub_pid" 2>/dev/null || :
    stub_pid=
  fi
}
limpar() {
  parar_stub
  pnpm run pilha parar >/dev/null 2>&1 || :
  rm -rf -- "$trabalho"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
pnpm run pilha subir plano
sql() {
  docker exec -i supabase_db_ffcmapp psql -X -q -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"
}
# A referência usada por subir ainda é anterior a essas migrations já versionadas.
# Aplica somente as que afetam a prova, no banco descartável criado acima.
for migration in supabase/migrations/20261202150000_*.sql \
  supabase/migrations/20261202150100_*.sql \
  supabase/migrations/20261202160000_*.sql \
  supabase/migrations/20261202180000_*.sql \
  supabase/migrations/20261202190000_*.sql \
  supabase/migrations/20261203100000_*.sql
do
  sql < "$migration" >/dev/null
  echo "lote6: aplicada à pilha local: $(basename "$migration")"
done
sql < scripts/e2e-conectado/agenda.sql >/dev/null
sql < scripts/paridade-edge/lote6-fixture.sql >/dev/null
eval "$("$local_dir/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN=https://localhost:55427
export FFCM_INTEGRACOES_STUB_URL=http://127.0.0.1:55428
export FFCM_STUB_GOOGLE_SUB=google-10000000-0000-4000-8000-000000000002
export FFCM_STUB_AGENDA_PERDER_RESPOSTA=1
export FFCM_TRANSCRICAO_ATIVA=true FFCM_EXPORTACAO_ATIVA=true
sql -c "notify pgrst, 'reload schema';"
tentativas=0
until curl --silent --fail --output /dev/null \
  --header "apikey: $FFCM_SUPABASE_ANON_KEY" \
  --header "Authorization: Bearer $FFCM_SUPABASE_ANON_KEY" --header 'Accept-Profile: api' \
  "$FFCM_SUPABASE_URL/rest/v1/"; do
  tentativas=$((tentativas + 1))
  [ "$tentativas" -lt 60 ] || { echo 'lote6: PostgREST não carregou o esquema api.' >&2; exit 1; }
  sleep 1
done

iniciar_stub() {
  parar_stub
  FFCM_STUB_TRANSCRICAO_FALHAR=$1 node --experimental-transform-types --no-warnings \
    scripts/local/stub-integracoes.ts 55428 > "$trabalho/stub.log" 2>&1 9>&- &
  stub_pid=$!
  tentativas=0
  until curl --silent --fail --output /dev/null "$FFCM_INTEGRACOES_STUB_URL/__chamadas"; do
    tentativas=$((tentativas + 1))
    [ "$tentativas" -lt 30 ] && kill -0 "$stub_pid" 2>/dev/null || {
      cat "$trabalho/stub.log" >&2
      exit 1
    }
    sleep 0.2
  done
}
servir() {
  # Apenas o Deno usa o Supavisor em modo transação. Node mantém o pool TLS da composição atual.
  "$local_dir/pilha-edge-local.sh" servir "$1" \
    "FFCM_APP_ORIGIN=$FFCM_APP_ORIGIN" FFCM_VAULT_DB_HOST=127.0.0.1 \
    FFCM_VAULT_DB_PORT=55425 FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA=
  direto=$(curl --silent --output /dev/null --write-out '%{http_code}' "$FFCM_PROVA_EDGE_BASE/$1$2")
  [ "$direto" = 404 ] || { echo "lote6: sem assinatura em $1 retornou $direto" >&2; exit 1; }
}
falhas=0
provar() {
  if ! node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
    "scripts/paridade-edge/lote6-$1.ts" "$2"; then
    falhas=$((falhas + 1))
  fi
}
conferir() {
  if [ "$2" = "$3" ]; then
    echo "lote6: $1 = $3"
  else
    echo "lote6: $1 esperava $2, obteve $3" >&2
    falhas=$((falhas + 1))
  fi
}
transcricoes() {
  curl --silent --fail "$FFCM_INTEGRACOES_STUB_URL/__chamadas" |
    jq '[.[] | select(.metodo=="POST" and .caminho=="/openrouter/api/v1/audio/transcriptions")] | length'
}

iniciar_stub 0
servir agenda-google /api/agenda/google/conexao
provar agenda-google vigente
conferir 'escritas na Agenda confirmadas por reconsulta' 2 \
  "$(sql -c "select count(*) from identidade.agenda_google_escrita where estado='confirmada'")"
conferir 'credenciais remanescentes ao desconectar e reconectar' 0 \
  "$(sql -c 'select count(*) from identidade.agenda_google_vault_vinculo where segredo_id is not null')"
conferir 'segredos de renovação órfãos' 0 \
  "$(sql -c "select count(*) from vault.secrets where description='Credencial da agenda Google (FFCMApp)'")"

servir transcricao /api/transcricao/disponibilidade
provar transcricao vigente
conferir 'POSTs no provedor (duas transcrições autorizadas)' 2 "$(transcricoes)"
conferir 'áudios gravados' 2 "$(sql -c 'select count(*) from cadastro.audio_transcricao')"
iniciar_stub 1
provar transcricao falha
conferir 'um POST por pedido com resposta perdida' 2 "$(transcricoes)"
conferir 'áudios após falha no provedor' 2 "$(sql -c 'select count(*) from cadastro.audio_transcricao')"

paciente=/api/pacientes/40000000-0000-4000-8000-000000000031
servir exportacoes "$paciente/exportacoes"
provar exportacoes vigente
conferir 'exportações depois de repetir a criação' 1 "$(sql -c 'select count(*) from cadastro.exportacao_caso')"
conferir 'entregas depois de repetir a confirmação' 1 "$(sql -c 'select count(*) from cadastro.exportacao_entrega')"
sql -c "
  update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
    revogado_por_usuario_id=concedido_por_usuario_id, motivo_revogacao_cifrado=motivo_concessao_cifrado
    where id='50000000-0000-4000-8000-000000000032';
"
provar exportacoes revogada
servir transcricao /api/transcricao/disponibilidade
provar transcricao revogada
conferir 'POSTs no provedor após revogação do vínculo' 2 "$(transcricoes)"
sql -c "delete from auth.sessions where id='20000000-0000-4000-8000-000000000002';"
servir agenda-google /api/agenda/google/conexao
provar agenda-google revogada
[ "$falhas" -eq 0 ] || { echo "lote6: $falhas fase(s) ou verificação(ões) falharam." >&2; exit 1; }
echo 'lote6: paridade sem divergência. A pilha será parada agora.'
