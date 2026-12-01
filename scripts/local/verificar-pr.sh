#!/bin/sh
# Uso: scripts/local/verificar-pr.sh   (pnpm run verificar:pr)
#
# Testes afetados pelo diff contra origin/main, rodados neste servidor antes de ativar o PR:
#   1. Vitest `related` sobre os arquivos alterados (maxWorkers 4 do vitest.config.ts);
#   2. Playwright: os .pw.ts alterados, ou todos quando muda web/, a prova de celular ou a
#      configuração do Vite/Playwright, numa porta livre (outro worktree pode estar na 5174);
#   3. provas SQL afetadas (scripts/local/verificar-banco.sh), cada uma no próprio cluster.
# Vitest e Playwright rodam sob a trava ffcm-testes; o banco, sob ffcm-banco. Tudo passa pela
# guarda anti-produção. Se tudo passar, grava o selo do HEAD em $(git rev-parse --git-path
# ffcm-selo), que scripts/pr-pronto.sh exige antes de `gh pr ready`.
#
# Exige árvore limpa: o selo prova o commit, não alterações soltas.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
cd "$raiz"

if [ -n "$(git status --porcelain)" ]; then
  echo "verificar:pr: há alterações não commitadas; o selo vale para um commit." >&2
  exit 1
fi
head=$(git rev-parse HEAD)
selo=$(git rev-parse --git-path ffcm-selo)
rm -f -- "$selo"
base=$(git merge-base origin/main HEAD)
alterados=$(git diff --name-only --diff-filter=d "$base" HEAD)
if [ -z "$alterados" ]; then
  echo "verificar:pr: nenhum arquivo alterado contra origin/main." >&2
  exit 1
fi

# Cada etapa roda mesmo se a anterior falhar: o relatório mostra tudo o que quebrou de uma vez.
falhas=
etapa() {
  nome=$1
  shift
  "$@" || falhas="$falhas $nome"
}

echo "verificar:pr: Vitest dos arquivos afetados."
# shellcheck disable=SC2086
etapa vitest "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
  pnpm exec vitest related --run --passWithNoTests $alterados

FFCM_PROVA_CELULAR_PORTA=$(node -e "const s=require('node:net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
export FFCM_PROVA_CELULAR_PORTA
pw=$(printf '%s\n' $alterados | grep '\.pw\.ts$' || :)
if printf '%s\n' $alterados | grep -qE '^(web/|scripts/prova-celular|playwright\.config\.ts|scripts/prova-celular-vite)'; then
  pw=todos
fi
if [ "$pw" = todos ]; then
  echo "verificar:pr: Playwright completo (mudou web/ ou a prova de celular)."
  etapa playwright "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
    pnpm exec playwright test --config playwright.config.ts
elif [ -n "$pw" ]; then
  echo "verificar:pr: Playwright dos cenários alterados."
  # shellcheck disable=SC2086
  etapa playwright "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
    pnpm exec playwright test --config playwright.config.ts $pw
else
  echo "verificar:pr: nenhum cenário Playwright afetado."
fi

etapa banco "$local_dir/verificar-banco.sh"

if [ -n "$falhas" ]; then
  echo "verificar:pr: FALHOU em:$falhas. Selo não gravado." >&2
  exit 1
fi

[ "$(git rev-parse HEAD)" = "$head" ] && [ -z "$(git status --porcelain)" ] || {
  echo "verificar:pr: o HEAD ou a árvore mudaram durante a verificação; rode de novo." >&2
  exit 1
}
echo "$head" >"$selo"
echo "verificar:pr: selo gravado para $head."
