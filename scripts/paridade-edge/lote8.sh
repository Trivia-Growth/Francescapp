#!/bin/sh
# Uso: scripts/paridade-edge/lote8.sh (controla a pilha local sob trava e a para ao sair).
set -eu
case "${FFCM_PROVA_EDGE_FUNCAO:-}" in '' | api) ;; *) echo 'FFCM_PROVA_EDGE_FUNCAO aceita só api.' >&2; exit 64 ;; esac
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
local=scripts/local
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec "$local/com-trava.sh" pilha "$local/guarda-local.sh" "$0"
fi

# Outro worktree pode ter deixado sua pilha de pé entre comandos. Nunca toma posse dela.
if docker inspect --format '{{.State.Running}}' supabase_db_ffcmapp 2>/dev/null | grep -qx true; then
  echo 'lote8: ainda há uma pilha de pé. O dono precisa pará-la primeiro.' >&2
  exit 75
fi
trabalho=$(mktemp -d "${TMPDIR:-/tmp}/ffcm-lote8.XXXXXXXX")
export FFCM_PILHA_DIR="$trabalho/pilha" FFCM_PILHA_SUPAVISOR=1
# Porta livre no loopback. Só este ensaio mata e recolhe o PID que iniciou.
FFCM_EDGE_PORTA=$(node -e "const s=require('node:net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
export FFCM_EDGE_PORTA
servidor=
parar_edge() {
  [ -z "$servidor" ] || {
    kill "$servidor" 2>/dev/null || :
    wait "$servidor" 2>/dev/null || :
    servidor=
  }
}
limpar() {
  status=$?
  parar_edge
  FFCM_EDGE_PORTA=0 pnpm run -s pilha parar || status=1
  if docker inspect --format '{{.State.Running}}' supabase_db_ffcmapp 2>/dev/null | grep -qx true; then
    echo 'lote8: banco local continuou de pé após pnpm run pilha parar.' >&2
    status=1
  fi
  rm -rf -- "$trabalho"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
pnpm run -s pilha subir plano
pilha="$local/pilha-edge-local.sh"
eval "$($pilha ambiente)"
sql() { docker exec -i supabase_db_ffcmapp psql -X -q -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }
# O dump antecede a regra de vínculo vigente. Reproduz a migration do repositório só em local.
if [ "$(sql -c "select count(*) from pg_policies where policyname = 'financeiro_owner_despesa_vinculo'")" = 0 ]; then
  sql < supabase/migrations/20261202160000_financeiro_e_aprovacao_exigem_vinculo.sql >/dev/null
fi
sql -c "update identidade.concessao_equipe set habilitado_financeiro = true where usuario_id = '10000000-0000-4000-8000-000000000002'" >/dev/null

funcoes='acessos avisos conversao-diario-tarefa estado-emocional ficha-plantao financeiro papel-declarado realizacao-compromisso segredos-integracoes substituicao-case-manager turno-execucao turnos'
estado=0
fase() {
  nome=$1
  situacao=$2
  chave=$3
  echo "$nome/$situacao"
  parar_edge
  env FFCM_CONFIGURACAO_SISTEMA_ATIVO="$chave" \
    FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 \
    FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= \
    "${DENO:-$HOME/.deno/bin/deno}" run --allow-net --allow-env --allow-read --frozen \
    --config supabase/functions/deno.json "supabase/functions/${FFCM_PROVA_EDGE_FUNCAO:-$nome}/index.ts" \
    --porta-local "$FFCM_EDGE_PORTA" > "$trabalho/deno" 2>&1 9>&- &
  servidor=$!
  tentativas=0
  until kill -0 "$servidor" 2>/dev/null && grep -q 'Listening on' "$trabalho/deno"; do
    tentativas=$((tentativas + 1))
    if ! kill -0 "$servidor" 2>/dev/null || [ "$tentativas" -ge 60 ]; then
      tail -15 "$trabalho/deno" >&2
      estado=1
      return
    fi
    sleep 0.5
  done
  if ! LOTE8_FUNCAO="$nome" FFCM_CONFIGURACAO_SISTEMA_ATIVO="$chave" \
    pnpm run -s pilha provar lote8 "$situacao" > "$trabalho/prova" 2>&1; then
    cat "$trabalho/prova" >&2
    estado=1
  else
    sed -n '/"casos":/p' "$trabalho/prova"
  fi
}
sql < scripts/paridade-edge/lote8-privilegios.sql
sql -v ativo=false < scripts/paridade-edge/lote8-flags.sql
for nome in $funcoes; do fase "$nome" desligada false; done
sql -v ativo=true < scripts/paridade-edge/lote8-flags.sql
for nome in $funcoes; do fase "$nome" vigente true; done
sql -c "update cadastro.acesso_paciente set revogada_em = now(), motivo_revogacao_cifrado = motivo_concessao_cifrado, revogado_por_usuario_id = '10000000-0000-4000-8000-000000000001' where id = '50000000-0000-4000-8000-000000000032'" >/dev/null
for nome in financeiro turno-execucao turnos; do fase "$nome" revogada true; done
efeitos=$(sql -c "select
  (select count(*) from identidade.acesso_gerenciado where operacao_id = 'e0000000-0000-4000-8000-000000000008'),
  (select count(*) from cadastro.realizacao_compromisso where evento_id = 'evento-ficticio-lote8')")
if [ "$efeitos" = '1|1' ]; then
  echo 'SQL: uma operação de acesso e uma versão do compromisso após repetição.'
else
  echo 'SQL: os efeitos da repetição divergiram.' >&2
  estado=1
fi
exit "$estado"
