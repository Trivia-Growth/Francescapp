#!/bin/sh
# J5 e J6: prova conectada em Deno, Auth, PostgREST e Vault locais, com capturas por perfil.
# Uso: scripts/prova-celular/compromissos-caso-conectado.sh CAMINHO_DAS_CAPTURAS
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
guard="$raiz/scripts/local/guarda-local.sh"
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec "$raiz/scripts/local/com-trava.sh" pilha "$guard" "$0" "$@"
fi
saida=${1:?Diretório de evidências}
mkdir -p "$saida"
saida=$(CDPATH= cd -- "$saida" && pwd)
export FFCM_COMPROMISSOS_CAPTURAS="$saida"
log=$(mktemp -d)
servidor=''
limpar() {
  if [ -n "$servidor" ]; then kill "$servidor" 2>/dev/null || :; wait "$servidor" 2>/dev/null || :; fi
  dono="${FFCM_PILHA_DONO:-${XDG_RUNTIME_DIR:-/tmp}/ffcm-pilha.dono}"
  if grep -Fxq "worktree=$raiz" "$dono" 2>/dev/null; then
    pnpm run pilha parar >>"$log/pilha.log" 2>&1
  fi
  echo "Compromissos conectados: logs em $log"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

pnpm run build:web >"$log/build.log" 2>&1
FFCM_PILHA_SUPAVISOR=1 pnpm run pilha subir plano >"$log/pilha.log" 2>&1
scripts/local/pilha-edge-local.sh migrar >"$log/migrations.log" 2>&1
eval "$(scripts/local/pilha-edge-local.sh ambiente)"
for tentativa in $(seq 1 90); do
  estado=$(curl -s -o /dev/null -w '%{http_code}' -H "apikey: $FFCM_SUPABASE_ANON_KEY" \
    "$FFCM_SUPABASE_URL/rest/v1/" || :)
  case "$estado" in 000 | 503) sleep 1 ;; *) break ;; esac
done

# A nova rota e a sessão usam a mesma agregadora. O cofre usa o pooler local no Deno.
scripts/local/pilha.sh servir api \
  FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=55425 FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev \
  FFCM_VAULT_DB_CA='' FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true \
  FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_PACIENTES_ATIVADO=true \
  >"$log/servidor.log" 2>&1 &
servidor=$!
for tentativa in $(seq 1 60); do
  grep -q 'servidor-local:' "$log/servidor.log" && break
  kill -0 "$servidor"
  sleep 1
done
# A agenda da equipe é servida pelo rewrite assinado do proxy.
"$guard" node --experimental-transform-types --no-warnings scripts/prova-celular/compromissos-caso-conectado.ts
