#!/usr/bin/env bash
# Execute na raiz do checkout local de servidor com Node 22 e dependências já instaladas.
set -eu
build=$(realpath "$1")
receita=$(dirname "$(realpath "$0")")
test -r "$build/index.html"
test ! -e web/dist && test ! -L web/dist
export TMPDIR=$(realpath "$2")
case "$TMPDIR" in "$HOME"/.cache/ffcm-fatia1.*) ;; *) exit 64 ;; esac
export FFCM_PILHA_DIR="$TMPDIR/pilha" FFCM_EDGE_PORTA=56866
guarda="$(pwd)/scripts/local/guarda-local.sh"
if [ "${FFCM_TRAVA_DETIDA_PILHA:-}" != 1 ]; then
  exec scripts/local/com-trava.sh pilha "$guarda" "$0" "$build" "$TMPDIR"
fi

umask 077
test ! -e "$FFCM_PILHA_DIR"
harness="$TMPDIR/harness/scripts/local"
mkdir -p "$harness"
cp scripts/local/com-trava.sh "$harness/"
python3 -c '
import pathlib, shlex, sys

origem = pathlib.Path("scripts/local/pilha-edge-local.sh").read_text()
origem = origem.replace(
    "raiz=$(CDPATH= cd -- \"$local_dir/../..\" && pwd)",
    "raiz=" + shlex.quote(str(pathlib.Path.cwd())),
)
origem = origem.replace("banco=supabase_db_ffcmapp", "banco=supabase_db_ffcmfatia1lab")
origem = origem.replace("554", "568").replace(
    "> \"$trabalho/supabase/config.toml\"",
    "| sed \"s/ffcmapp/ffcmfatia1lab/; s/554/568/g\" > \"$trabalho/supabase/config.toml\"",
)
origem = origem.replace(
    "supabase start --ignore-health-check",
    "supabase start --network-id ffcm-fatia1-lab --ignore-health-check",
)
pathlib.Path(sys.argv[1]).write_text(origem)
' "$harness/pilha-edge-local.sh"
chmod 700 "$harness/pilha-edge-local.sh"

"$guarda" docker network create --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 ffcm-fatia1-lab >/dev/null
limpar() {
  if [ -L web/dist ] && [ "$(readlink web/dist)" = "$build" ]; then unlink web/dist; fi
  if [ -d "$FFCM_PILHA_DIR" ]; then
    (cd "$FFCM_PILHA_DIR" && "$guarda" supabase stop --no-backup) >> "$TMPDIR/parada.log" 2>&1 || :
  fi
  "$guarda" docker network rm ffcm-fatia1-lab >> "$TMPDIR/parada.log" 2>&1 || :
}
trap limpar EXIT
ln -s "$build" web/dist
"$guarda" "$harness/pilha-edge-local.sh" subir sessao > "$TMPDIR/subida.log" 2>&1
test "$(docker port supabase_db_ffcmfatia1lab 5432/tcp)" = '127.0.0.1:56822'
test "$(docker port supabase_kong_ffcmfatia1lab 8000/tcp)" = '127.0.0.1:56821'
for migration in supabase/migrations/20261202*.sql; do
  printf '%s\n' "$migration" >> "$TMPDIR/migrations.log"
  "$guarda" docker exec -i supabase_db_ffcmfatia1lab \
    psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
    < "$migration" >> "$TMPDIR/migrations.log" 2>&1
done
"$guarda" docker exec supabase_db_ffcmfatia1lab \
  psql -Xq -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload schema'"
eval "$("$harness/pilha-edge-local.sh" ambiente)"
export FFCM_APP_ORIGIN=http://localhost:56827 FFCM_INTEGRACOES_SIMULADAS=1 FFCM_LISTA_CASOS_RICA=true
export FFCM_AUTH_ATIVADO=true FFCM_AUTH_INTERNO_ATIVADO=true FFCM_AUTH_FAMILIAR_ATIVADO=true
export FFCM_PACIENTES_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true
export FFCM_CONSULTA_PACIENTE_FAMILIAR=true FFCM_ANAMNESE_ATIVADA=true
scripts/local/com-trava.sh playwright "$guarda" node --experimental-transform-types \
  "$receita/casos-francescato-conectado.mjs" chromium
