#!/bin/sh
# Uso: scripts/local/guarda-local.sh <comando> [argumentos...]
#
# Trava anti-produção dos runners locais (banco, E2E, functions). Recusa com 77 (EX_NOPERM),
# sem rodar nada, quando o ambiente ou o comando apontam para fora da máquina:
#   - FFCM_SUPABASE_URL, FFCM_VAULT_DB_HOST, PGHOST, SUPABASE_DB_URL ou DATABASE_URL com host
#     que não seja localhost, *.localhost, 127.0.0.1, ::1 ou caminho de socket;
#   - qualquer variável cujo valor cite um host do Supabase (*.supabase.co / *.supabase.com);
#   - argumentos que operam o projeto remoto (--linked, --remote, --project-ref, --db-url,
#     db push, link, functions deploy, secrets, netlify deploy/env:set).
# Mensagens citam só nomes de variáveis, nunca valores. Passando a guarda, zera PGHOST,
# PGPORT, PGUSER, PGDATABASE e afins para que nada herde conexão do shell.
set -eu
if [ "$#" -lt 1 ]; then
  echo "uso: $0 <comando> [argumentos...]" >&2
  exit 64
fi

recusar() {
  echo "guarda-local: RECUSADO: $1" >&2
  exit 77
}

host_local() {
  # Aceita vazio, socket (caminho absoluto) e loopback, com ou sem esquema/porta/usuário.
  valor=$1
  case "$valor" in '' | /*) return 0 ;; esac
  host=${valor#*://}
  host=${host#*@}
  host=${host%%/*}
  host=${host%%\?*}
  case "$host" in
    \[::1\]* | ::1) return 0 ;;
  esac
  host=${host%%:*}
  # *.localhost é loopback por definição (RFC 6761); o cofre fictício usa db.localhost pelo TLS.
  case "$host" in localhost | *.localhost | 127.0.0.1) return 0 ;; esac
  return 1
}

for nome in FFCM_SUPABASE_URL FFCM_VAULT_DB_HOST PGHOST SUPABASE_DB_URL DATABASE_URL; do
  eval "valor=\${$nome:-}"
  host_local "$valor" || recusar "$nome aponta para host não local"
done

remotas=$(env | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*supabase\.co.*/\1/p')
if [ -n "$remotas" ]; then
  recusar "variável cita host do Supabase: $(echo "$remotas" | tr '\n' ' ')"
fi

anterior=
for argumento in "$@"; do
  case "$argumento" in
    --linked | --remote | --project-ref | --project-ref=* | --db-url | --db-url=*)
      recusar "argumento remoto $argumento" ;;
  esac
  case "$anterior $argumento" in
    'db push' | 'functions deploy' | 'netlify deploy' | 'supabase link' | 'supabase secrets' | 'netlify env:set')
      recusar "operação remota '$anterior $argumento'" ;;
  esac
  anterior=$(basename -- "$argumento")
done

unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
exec "$@"
