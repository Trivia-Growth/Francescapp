#!/bin/sh
# Paridade, idempotência e revogação do lote 4 (migrar-rotas-para-edge-functions, seção 6), na
# pilha local de `scripts/local/pilha-edge-local.sh` já de pé com o cofre (TLS) aplicado.
#
# Uso: scripts/local/com-trava.sh pilha sh scripts/paridade-edge/lote4.sh
#
# Segura a trava da pilha (a fixture comum é compartilhada). Serve cada Edge Function sob Deno
# numa porta própria (LOTE4_PORTA, padrão 55428, na faixa do Francescapp; nunca a 8000, que é da Sinergica), roda as
# fases em ordem e confere no banco que a repetição na Edge não duplicou nada. Mostra só falhas e
# o resumo; sai com 1 se qualquer passo falhar. Nenhuma credencial é impressa.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
deno=${DENO:-$HOME/.deno/bin/deno}
porta=${LOTE4_PORTA:-55428}
eval "$(scripts/local/pilha-edge-local.sh ambiente)"
export FFCM_PROVA_EDGE_BASE="http://127.0.0.1:$porta"
LOTE4_SEMENTE=$(head -c4 /dev/urandom | od -An -tx1 | tr -d ' \n')
export LOTE4_SEMENTE
log=${LOTE4_LOG:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-lote4}
mkdir -p "$log"
sql() { docker exec -i supabase_db_ffcmapp psql -X -q -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }

scripts/local/pilha-edge-local.sh fixture sessao >/dev/null
sql < scripts/paridade-edge/lote4.sql >/dev/null

ligados="FFCM_PACIENTES_ATIVADO=true FFCM_EDICAO_PACIENTE_ATIVADA=true FFCM_CONTATO_ATIVADO=true
FFCM_ACESSO_PACIENTE_ATIVADO=true FFCM_BARREIRA_ACESSO_ATIVADA=true FFCM_CONSULTA_VINCULOS_ATIVA=true
FFCM_CRIACAO_EQUIPE_ATIVA=true FFCM_CONSULTA_EQUIPE_ATIVA=true FFCM_BARREIRA_EQUIPE_ATIVADA=true
FFCM_CONVITE_FAMILIAR_ATIVO=true"
falhas=0
pid=
# Para o Deno da porta, pelo dono da porta (um `servir` dentro de subshell não deixa o pid aqui).
parar() {
  dono=$(ss -ltnp 2>/dev/null | grep "127.0.0.1:$porta " | grep -o 'pid=[0-9]*' | cut -d= -f2 || :)
  [ -z "$dono" ] || kill $dono 2>/dev/null || :
  while ss -ltn 2>/dev/null | grep -q "127.0.0.1:$porta "; do sleep 0.2; done
  pid=
}
trap parar EXIT INT TERM

# servir <funcao> <ligado|desligado>
servir() {
  parar
  if [ "$2" = ligado ]; then extra=$ligados; else extra=; fi
  # shellcheck disable=SC2086
  env $extra DENO_SERVE_ADDRESS="tcp:127.0.0.1:$porta" "$deno" run --allow-net --allow-env --allow-read \
    --config supabase/functions/deno.json "supabase/functions/$1/index.ts" > "$log/deno-$1.log" 2>&1 &
  pid=$!
  i=0
  until curl -s -o /dev/null "$FFCM_PROVA_EDGE_BASE/"; do
    i=$((i + 1)); [ "$i" -lt 120 ] || { echo "lote4: $1 não subiu (ver $log/deno-$1.log)"; exit 1; }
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
  if env $extra "$@" node --experimental-strip-types scripts/prova-paridade-edge-local.ts \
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
  sem=$(curl -s -o /dev/null -w '%{http_code}' "$FFCM_PROVA_EDGE_BASE/$funcao$caminho")
  b64() { base64 -w0 | tr '+/' '-_' | tr -d '='; }
  corpo="$(printf '{"alg":"HS256","typ":"JWT"}' | b64).$(printf '{"iss":"netlify","exp":%s,"deploy_context":"production"}' $(($(date +%s) + 60)) | b64)"
  forjada="$corpo.$(printf '%s' "$corpo" | openssl dgst -sha256 -hmac "segredo-ficticio-errado-com-32-caracteres" -binary | b64)"
  outra=$(curl -s -o /dev/null -w '%{http_code}' -H "x-nf-sign: $forjada" "$FFCM_PROVA_EDGE_BASE/$funcao$caminho")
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
  env $ligados node --experimental-strip-types scripts/paridade-edge/lote4-carteira.ts 9 2>/dev/null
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
direto concessoes-equipe /api/admin/concessoes-equipe
for c in convites-familiares cancelar-convite-familiar consulta-convite-familiar; do
  fase "$c" ligado lote4-convites vigente LOTE4_CONVITE="$c"
done
direto convites-familiares /api/admin/convites-familiares

echo "lote4: semente $LOTE4_SEMENTE, $falhas falha(s); detalhes em $log"
[ "$falhas" -eq 0 ]
