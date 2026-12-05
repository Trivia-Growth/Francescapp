#!/bin/sh
# Paridade, idempotência e revogação do lote 4 (migrar-rotas-para-edge-functions, seção 6), na
# pilha local do repositório (`pnpm run pilha subir sessao` com FFCM_PILHA_SUPAVISOR=1).
#
# Uso: scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh sh scripts/paridade-edge/lote4.sh
#
# Segura a trava da pilha (a fixture é compartilhada). Cada Edge Function sobe por
# `pilha-edge-local.sh servir` na porta da pilha (55426, nunca a 8000) e fala com o banco pelo
# Supavisor em modo transação (55425, D8); o lado Netlify usa o pool TLS do cofre, como hoje.
# Duas provas de escrita: a paridade (Netlify primeiro, repetida na Edge) e `lote4-escritas-edge.ts`
# (Edge primeiro, chaves distintas, repetida na Edge e na Netlify). O banco confere que nada
# duplicou. Mostra só falhas e o resumo; sai com 1 se qualquer passo falhar.
set -eu
case "${FFCM_PROVA_EDGE_FUNCAO:-}" in '' | api) ;; *) echo 'FFCM_PROVA_EDGE_FUNCAO aceita só api.' >&2; exit 64 ;; esac
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
pilha=scripts/local/pilha-edge-local.sh
porta=${FFCM_EDGE_PORTA:-55426}
case "$porta" in 5542[6-9] | 5543[0-9]) ;; *) echo 'lote4: porta fora da faixa 55426-55439.' >&2; exit 64 ;; esac
[ "$(docker inspect --format '{{.State.Running}}' supabase_pooler_ffcmapp 2>/dev/null)" = true ] || {
  echo 'lote4: a pilha precisa do Supavisor (FFCM_PILHA_SUPAVISOR=1 pnpm run pilha subir sessao).' >&2
  exit 1
}
eval "$($pilha ambiente)"
LOTE4_SEMENTE=$(head -c4 /dev/urandom | od -An -tx1 | tr -d ' \n')
export LOTE4_SEMENTE
log=${LOTE4_LOG:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-lote4}
mkdir -p "$log"
sql() { docker exec -i supabase_db_ffcmapp psql -X -q -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }

# Concessões de equipe criadas pelo lote 4 (pendentes, sem usuário) contaminariam a fixture comum,
# que deriva sessões de todas as concessões: sair antes de carregá-la e ao terminar.
limpar_equipe() {
  sql >/dev/null <<'SQL'
set session_replication_role = replica;
delete from identidade.concessao_equipe where id in (
  select concessao_resultado_id from operacao.reserva_concessao_equipe
  where ator_usuario_id::text like '10000000-%' and concessao_resultado_id is not null);
SQL
}
limpar_equipe
# Migrations posteriores à referência de produção (maiores que versao-maxima.txt), como em
# plano-rodar.sh e clinico.sh: o resumo da carteira e as etapas do caso dependem delas, e a
# produção já as tem. Não são idempotentes: só aplicar se a pilha ainda não as recebeu.
if [ "$(sql -c "select count(*) from pg_policies where policyname = 'orientacao_idempotencia_select'")" = 0 ]; then
  maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
  for migration in $(ls supabase/migrations/*.sql | awk -F/ -v m="$maxima" 'substr($NF,1,14) > m'); do
    sql < "$migration" >/dev/null
  done
fi
$pilha fixture sessao >/dev/null
sql < scripts/paridade-edge/lote4.sql >/dev/null
# O enriquecimento da lista decifra o e-mail do responsável pelo caso.
node --experimental-transform-types --no-warnings scripts/paridade-edge/plano-dados.ts \
  --so-equipe > "$log/equipe.sql"
sql < "$log/equipe.sql" >/dev/null

ligados="FFCM_PACIENTES_ATIVADO=true FFCM_EDICAO_PACIENTE_ATIVADA=true FFCM_CONTATO_ATIVADO=true
FFCM_LISTA_CASOS_RICA=true
FFCM_ACESSO_PACIENTE_ATIVADO=true FFCM_BARREIRA_ACESSO_ATIVADA=true FFCM_CONSULTA_VINCULOS_ATIVA=true
FFCM_CRIACAO_EQUIPE_ATIVA=true FFCM_CONSULTA_EQUIPE_ATIVA=true FFCM_BARREIRA_EQUIPE_ATIVADA=true
FFCM_CONVITE_FAMILIAR_ATIVO=true FFCM_CONTATO_ATIVADO=true
FFCM_VAULT_IDEMPOTENCIA_EQUIPE_ATIVA=fixture-idem
FFCM_VAULT_IDEMPOTENCIA_EQUIPE_REFERENCIAS=fixture-idem=ffcmapp.cifra.fixture-idem"
# D8: só o Deno usa o Supavisor em modo transação; o Node segue no PostgreSQL com TLS.
supavisor="FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA="
falhas=0
parar() {
  dono=$(ss -Hltpn "sport = :$porta" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 || :)
  [ -z "$dono" ] || kill $dono 2>/dev/null || :
  while [ -n "$(ss -Hltn "sport = :$porta")" ]; do sleep 0.2; done
}
trap 'parar; limpar_equipe' EXIT INT TERM

# servir <funcao> <ligado|desligado>: Deno da pilha na porta própria, pelo Supavisor (D8).
servir() {
  parar
  if [ "$2" = ligado ]; then extra=$ligados; else extra=; fi
  # shellcheck disable=SC2086
  FFCM_EDGE_PORTA=$porta $pilha servir "$1" $extra $supavisor >/dev/null
  i=0
  until curl -s -o /dev/null "$FFCM_PROVA_EDGE_BASE/"; do
    i=$((i + 1)); [ "$i" -lt 120 ] || { echo "lote4: $1 não subiu na :$porta"; exit 1; }
    sleep 0.5
  done
}

# fase <funcao> <ligado|desligado> <arquivo> <fase> [env...]
fase() {
  funcao=$1 estado=$2 arquivo=$3 nome=$4
  shift 4
  servir "$funcao" "$estado"
  if [ "$estado" = ligado ]; then extra=$ligados; else extra=; fi
  # shellcheck disable=SC2086
  if env $extra "$@" node --experimental-transform-types --no-warnings scripts/prova-paridade-edge-local.ts \
    "scripts/paridade-edge/$arquivo.ts" "$nome" > "$log/$arquivo-$nome.json" 2>&1; then
    echo "ok    $funcao/$nome ($(grep -o '"casos": [0-9]*' "$log/$arquivo-$nome.json"))"
  else
    falhas=$((falhas + 1)); echo "FALHA $funcao/$nome"; cat "$log/$arquivo-$nome.json"
  fi
}

# Acesso direto à Edge Function sem o rewrite assinado: sem `x-nf-sign` e com assinatura de
# outro segredo, a resposta é a de caminho desconhecido (404), nada da composição é alcançado.
direto() {
  funcao=$1 caminho=$2
  publicada=${FFCM_PROVA_EDGE_FUNCAO:-$funcao}
  sem=$(curl -s -o /dev/null -w '%{http_code}' "$FFCM_PROVA_EDGE_BASE/$publicada$caminho")
  b64() { base64 -w0 | tr '+/' '-_' | tr -d '='; }
  corpo="$(printf '{"alg":"HS256","typ":"JWT"}' | b64).$(printf '{"iss":"netlify","exp":%s,"deploy_context":"production"}' $(($(date +%s) + 60)) | b64)"
  forjada="$corpo.$(printf '%s' "$corpo" | openssl dgst -sha256 -hmac "segredo-ficticio-errado-com-32-caracteres" -binary | b64)"
  outra=$(curl -s -o /dev/null -w '%{http_code}' -H "x-nf-sign: $forjada" "$FFCM_PROVA_EDGE_BASE/$publicada$caminho")
  if [ "$sem/$outra" = 404/404 ]; then echo "ok    $funcao/direto (sem assinatura 404, assinatura forjada 404)"
  else falhas=$((falhas + 1)); echo "FALHA $funcao/direto: sem assinatura $sem, forjada $outra"; fi
}

conferir() {
  nome=$1 esperado=$2 obtido=$3
  if [ "$obtido" = "$esperado" ]; then echo "ok    banco/$nome = $obtido"
  else falhas=$((falhas + 1)); echo "FALHA banco/$nome: esperado $esperado, obtido $obtido"; fi
}
# Conteúdo da carteira da pessoa 9 nas duas plataformas (a Edge da vez é a `pacientes`).
carteira9() {
  servir pacientes ligado
  # shellcheck disable=SC2086
  env $ligados node --experimental-transform-types --no-warnings scripts/paridade-edge/lote4-carteira.ts 9 2>/dev/null
}
id() { printf '%s-0000-4000-8000-%012d' "$LOTE4_SEMENTE" "$1"; }

for f in pacientes edicao-paciente contato acesso-paciente vinculos-profissionais concessoes-equipe; do
  fase "$f" desligado "lote4-$f" desligada
done
fase pacientes ligado lote4-pacientes negativos
direto pacientes /api/pacientes
fase pacientes ligado lote4-pacientes cadastro
paciente=$(sql -c "select paciente_id from operacao.reserva_cadastro where id = '$(id 1)'")
conferir "pacientes criados pela reserva" 1 "$(sql -c "select count(*) from cadastro.paciente where id = '$paciente'")"
conferir "reservas de cadastro da execução" 1 "$(sql -c "select count(*) from operacao.reserva_cadastro where id = '$(id 1)'")"
fase pacientes ligado lote4-pacientes conferencia
fase pacientes ligado lote4-pacientes leituras
direto pacientes /api/pacientes/resumo
# A referência pode não ter a flag do plano. A prova liga as duas só durante esta fase.
chaves_etapas="'ffcm.etapas_caso.ativo', 'ffcm.plano.ativo'"
sql -c "select format('update identidade.configuracao_sistema set valor = %L::jsonb where chave = %L;', valor, chave)
  from identidade.configuracao_sistema where chave in ($chaves_etapas)" > "$log/flags-etapas.sql"
sql -c "insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
  select gen_random_uuid(), chave, 'true'::jsonb, 'booleano', 'Fixture local de paridade lote 4', 'servidor'
  from unnest(array[$chaves_etapas]) as flags(chave)
  on conflict (chave) do update set valor = excluded.valor" >/dev/null
fase pacientes ligado lote4-pacientes etapas
sql -c "delete from identidade.configuracao_sistema where chave in ($chaves_etapas)
  and rotulo = 'Fixture local de paridade lote 4'" >/dev/null
sql < "$log/flags-etapas.sql" >/dev/null
conferir "paciente na carteira da pessoa 9 antes da concessão (netlify edge)" "0 0" "$(carteira9)"
fase edicao-paciente ligado lote4-edicao-paciente antes
direto edicao-paciente "/api/pacientes/$paciente"
fase contato ligado lote4-contato negativos
fase contato ligado lote4-contato criar
direto contato "/api/pacientes/$paciente/contatos"
conferir "contatos do paciente" 2 "$(sql -c "select count(*) from cadastro.contato_paciente where paciente_id = '$paciente'")"
fase acesso-paciente ligado lote4-acesso-paciente negativos
fase acesso-paciente ligado lote4-acesso-paciente conceder
direto acesso-paciente "/api/pacientes/$paciente/acessos"
conferir "acessos concedidos" 1 "$(sql -c "select count(*) from cadastro.acesso_paciente where id = '$(id 3)' and revogada_em is null")"
fase edicao-paciente ligado lote4-edicao-paciente concedido
fase pacientes ligado lote4-pacientes concedido
conferir "paciente na carteira da pessoa 9 com o acesso (netlify edge)" "1 1" "$(carteira9)"
fase acesso-paciente ligado lote4-acesso-paciente revogar
conferir "acessos revogados" 1 "$(sql -c "select count(*) from cadastro.acesso_paciente where id = '$(id 3)' and revogada_em is not null")"
fase edicao-paciente ligado lote4-edicao-paciente revogado
fase pacientes ligado lote4-pacientes revogado
conferir "paciente na carteira da pessoa 9 logo após a revogação (netlify edge)" "0 0" "$(carteira9)"
fase vinculos-profissionais ligado lote4-vinculos-profissionais vigente
direto vinculos-profissionais "/api/pacientes/$paciente/vinculos-profissionais"
fase concessoes-equipe ligado lote4-concessoes-equipe vigente
fase concessoes-equipe ligado lote4-concessoes-equipe criar
conferir "concessões de equipe da reserva" 1 "$(sql -c "select count(*) from identidade.concessao_equipe c join operacao.reserva_concessao_equipe r on r.concessao_resultado_id = c.id where r.id = '$(id 18)'")"
direto concessoes-equipe /api/admin/concessoes-equipe
for c in convites-familiares cancelar-convite-familiar consulta-convite-familiar; do
  fase "$c" ligado lote4-convites vigente LOTE4_CONVITE="$c"
done
direto convites-familiares /api/admin/convites-familiares

# Escritas com a Edge primeiro e chaves distintas (reservas 11-18 da semente).
escritas() {
  servir "$1" ligado
  # shellcheck disable=SC2086
  if env $ligados node --experimental-transform-types --no-warnings scripts/paridade-edge/lote4-escritas-edge.ts "$2" \
    > "$log/escritas-$2.txt" 2>&1; then grep '^ok' "$log/escritas-$2.txt"
  else falhas=$((falhas + 1)); cat "$log/escritas-$2.txt"; fi
}
escritas pacientes cadastro
escritas contato contato
escritas acesso-paciente conceder
conferir "paciente Edge na carteira da pessoa 9 com o acesso (netlify edge)" "1 1" "$(servir pacientes ligado; env $ligados node --experimental-transform-types --no-warnings scripts/paridade-edge/lote4-carteira.ts 9 11 2>/dev/null)"
escritas acesso-paciente revogar
conferir "paciente Edge na carteira da pessoa 9 logo após a revogação (netlify edge)" "0 0" "$(servir pacientes ligado; env $ligados node --experimental-transform-types --no-warnings scripts/paridade-edge/lote4-carteira.ts 9 11 2>/dev/null)"
escritas concessoes-equipe equipe

if [ "${FFCM_PROVA_EDGE_FUNCAO:-}" = api ]; then
  # O portal passa a ter rewrite neste corte. A fixture clínica já tem três audiências familiares.
  limpar_equipe
  "$pilha" fixture clinico >/dev/null
  portal_anterior=$(sql -c "select valor from identidade.configuracao_sistema where chave = 'ffcm.portal_familia.ativo'")
  case "$portal_anterior" in true | false) ;; *) echo 'lote4: flag do portal ausente.' >&2; exit 1 ;; esac
  portal() {
    sql -c "update identidade.configuracao_sistema set valor = '$1'::jsonb where chave = 'ffcm.portal_familia.ativo'"
  }
  trap 'parar; portal "$portal_anterior"; limpar_equipe' EXIT INT TERM
  portal false
  fase pacientes ligado lote4-portal desligada
  portal true
  fase pacientes ligado lote4-portal vigente
  direto pacientes /api/familiar/pacientes/60000000-0000-4000-8000-000000000001/portal
fi

echo "lote4: semente $LOTE4_SEMENTE, $falhas falha(s); detalhes em $log"
[ "$falhas" -eq 0 ]
