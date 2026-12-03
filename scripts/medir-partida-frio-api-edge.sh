#!/bin/sh
# Mede a partida a frio da agregadora `api` contra as funções de domínio no Edge Runtime do
# Supabase LOCAL (design E11), pelo método de 1.4: recriar o processo do Edge Runtime garante
# isolate novo; a primeira subida também compila o módulo, as seguintes já têm o cache de código.
#
# Uso: scripts/medir-partida-frio-api-edge.sh [repeticoes]   (padrão 3)
#
# Sobe só o contêiner do Edge Runtime (porta 55481, sem banco) com uma cópia de
# supabase/functions, netlify/functions/_shared e packages/, sob a trava ffcm-pilha e a guarda
# anti-produção, e o remove ao sair. Segredo de assinatura e
# origem são fictícios e gerados aqui; nenhum pedido leva sessão nem toca dado.
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$raiz"
local=scripts/local
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec "$local/com-trava.sh" pilha "$local/guarda-local.sh" "$0" "$@"
fi
repeticoes=${1:-3}
case "$repeticoes" in '' | *[!0-9]*) echo 'repetições inválidas' >&2; exit 64 ;; esac
imagem=public.ecr.aws/supabase/edge-runtime:v1.79.5
conteiner=ffcm-partida-edge
volume=ffcm-partida-edge-cache
docker rm -f "$conteiner" >/dev/null 2>&1 || :
docker volume rm "$volume" >/dev/null 2>&1 || :
# Prefixo próprio: limpezas de /tmp/ffcm-* de outras frentes não esvaziam a montagem.
trabalho=$(mktemp -d "${TMPDIR:-/tmp}/medicao-api-edge.XXXXXXXX")
limpar() {
  status=$?
  # FFCM_PARTIDA_LOG=<arquivo> guarda o log do runtime (sem segredo: só erros de worker).
  [ -z "${FFCM_PARTIDA_LOG:-}" ] || docker logs "$conteiner" > "$FFCM_PARTIDA_LOG" 2>&1 || :
  docker rm -f "$conteiner" >/dev/null 2>&1 || :
  docker volume rm "$volume" >/dev/null 2>&1 || :
  rm -rf -- "$trabalho"
  exit "$status"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Cópia do código que as funções importam (caminhos relativos preservados) e a função de medição.
mkdir -p "$trabalho/netlify/functions" "$trabalho/supabase"
cp -R supabase/functions "$trabalho/supabase/functions"
cp -R netlify/functions/_shared "$trabalho/netlify/functions/_shared"
tar -C . --exclude=node_modules -cf - packages | tar -C "$trabalho" -xf -
mkdir -p "$trabalho/supabase/functions/medir-partida-frio"
cp scripts/edge-partida-frio.ts "$trabalho/supabase/functions/medir-partida-frio/index.ts"
mkdir -p "$trabalho/principal"
cp scripts/edge-partida-frio-principal.ts "$trabalho/principal/index.ts"

(umask 077; head -c 36 /dev/urandom | base64 | tr '+/' '-_' > "$trabalho/assinatura")
FFCM_PROXY_ASSINATURA_MESTRA=$(cat "$trabalho/assinatura")
FFCM_APP_ORIGIN=http://localhost:5173
export FFCM_PROXY_ASSINATURA_MESTRA FFCM_APP_ORIGIN FFCM_MEDIR_BASE=http://127.0.0.1:55481

# Mesma imagem que a CLI usa, política per_worker, um único bind mount de diretório (somente
# leitura) e um volume próprio para o cache do Deno. FFCM_AUTH_ATIVADO liga só a leitura da
# sessão (sem cookie, 401 sem rede); as demais rotas respondem sem banco (configuração ausente),
# depois de importar a composição.
subir() {
  docker rm -f "$conteiner" >/dev/null 2>&1 || :
  docker volume rm "$volume" >/dev/null 2>&1 || :
  docker run -d --name "$conteiner" -p 127.0.0.1:55481:9000 \
    -v "$trabalho:$trabalho:ro" -v "$volume:/root/.cache/deno" \
    -e FFCM_PARTIDA_FUNCOES="$trabalho/supabase/functions" \
    -e FFCM_PROXY_ASSINATURA_MESTRA -e FFCM_APP_ORIGIN -e FFCM_AUTH_ATIVADO=true \
    "$imagem" start --main-service "$trabalho/principal" --port 9000 --policy per_worker >/dev/null
}

pronto() {
  # Função inexistente: o serviço principal responde 404 sem subir worker de usuário.
  tentativas=0
  until [ "$(curl -s -o /dev/null -w '%{http_code}' -m 2 "$FFCM_MEDIR_BASE/functions/v1/prontidao-inexistente")" = 404 ]; do
    tentativas=$((tentativas + 1)); [ "$tentativas" -lt 240 ] || { docker logs --tail 20 "$conteiner" >&2; echo 'Edge Runtime não respondeu.' >&2; exit 1; }
    sleep 0.5
  done
}
reiniciar() { docker restart "$conteiner" >/dev/null; pronto; }
driver() { node --experimental-transform-types --no-warnings scripts/medir-partida-frio-api-edge.ts "$@"; }

# Primeira subida de cada lado com contêiner e cache do Deno novos: inclui compilar o módulo.
echo "# primeira subida (contêiner e cache novos: módulos ainda não compilados)"
for modo in dominio api; do subir; pronto; driver visao "$modo"; done
i=1
while [ "$i" -le "$repeticoes" ]; do
  echo "# repetição $i (contêiner recriado: isolates novos, cache de código quente)"
  for modo in dominio api; do
    reiniciar; driver sessao "$modo"
    reiniciar; driver visao "$modo"
    driver visao "$modo" | sed 's/^/quente: /'
  done
  reiniciar; driver concorrencia fria
  reiniciar; driver concorrencia quente
  i=$((i + 1))
done
