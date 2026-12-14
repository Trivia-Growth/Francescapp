#!/bin/sh
# Selar no checkout HTTP recomposto depois do build. Conferir na cópia Chromium.
set -eu
http=58d8fef67ffbd7a223bfeffe9fd191fb03fd0bdc
manifesto=test-results/59-2a-web-dist."$http".sha256
case "${1:-}" in
  http) printf '%s\n' "$http"; exit 0 ;;
  caminho) printf '%s\n' "$manifesto"; exit 0 ;;
  selar|conferir) ;;
  *) exit 64 ;;
esac

[ -f web/dist/index.html ] || {
  echo 'Chromium 2A: falta a cópia do novo build HTTP.' >&2
  exit 66
}
git merge-base --is-ancestor "$http" HEAD
git diff --quiet "$http" HEAD -- web/ netlify/ netlify.toml packages/ package.json pnpm-lock.yaml \
  supabase/functions/ supabase/migrations/ scripts/testar-cadastro-relato-portal-http-local.sh \
  scripts/prova-cadastro-relato-portal-http.mjs scripts/prova-cadastro-relato-portal-auth.mjs \
  scripts/prova-cadastro-relato-portal-auth.test.mjs supabase/tests/cadastro_relato_portal_http_fixture.sql
[ -z "$(git status --porcelain=v1)" ] || exit 77
[ -z "$(find web/dist -type l -print -quit)" ] || exit 77

umask 077
mkdir -p test-results
trabalho=$(mktemp -d test-results/.59-2a-inventario.XXXXXXXX)
trap 'rm -f -- "$trabalho/lista" "$trabalho/hashes"; rmdir -- "$trabalho"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# A ordenação e o formato são os do manifesto histórico, para poder recusar os mesmos bytes.
find web/dist -type f -print0 > "$trabalho/lista"
LC_ALL=C sort -z -o "$trabalho/lista" "$trabalho/lista"
xargs -0 -r -a "$trabalho/lista" sha256sum > "$trabalho/hashes"
[ -s "$trabalho/hashes" ] || exit 66
# Inventários históricos de 154 e 156 arquivos, sem o cabeçalho que indica o candidato.
case "$(sha256sum "$trabalho/hashes" | cut -d' ' -f1)" in
  7835b4e8070079655d3cd634aa8629b5bb7605288c735b1acdf7de19ff61d74e|\
  ec1b9bb85eff92ebe850e37ea24207d46138c3fd151be903e13de48070315d9c)
    echo 'Chromium 2A: o build histórico não serve para o HTTP recomposto.' >&2
    exit 77
    ;;
esac

inventario_com_candidato() {
  printf '# http=%s\n' "$http"
  cat "$trabalho/hashes"
}
if [ "$1" = selar ]; then
  [ "$(git rev-parse HEAD)" = "$http" ] || exit 77
  (set -C; inventario_com_candidato > "$manifesto")
else
  [ -f "$manifesto" ] && [ ! -L "$manifesto" ] || exit 66
  inventario_com_candidato | cmp -s - "$manifesto" || exit 77
fi
printf 'HTTP=%s arquivos=%s\n' "$http" "$(wc -l < "$trabalho/hashes")"
sha256sum "$manifesto"
