#!/bin/sh
# Uso: scripts/pr-pronto.sh [argumentos do gh pr ready]
#
# Ativa o PR (tira de draft) só quando `pnpm run verificar:pr` passou neste mesmo commit: o
# selo precisa ser o HEAD, a árvore precisa estar limpa e o HEAD precisa estar publicado no
# branch remoto. Sem isso, recusa e não chama o gh.
set -eu
cd "$(git rev-parse --show-toplevel)"
head=$(git rev-parse HEAD)
selo=$(git rev-parse --git-path ffcm-selo)
recusar() {
  echo "pr-pronto: RECUSADO: $1" >&2
  exit 1
}
[ -z "$(git status --porcelain)" ] || recusar "há alterações não commitadas."
[ -f "$selo" ] || recusar "sem selo; rode pnpm run verificar:pr."
[ "$(cat "$selo")" = "$head" ] || recusar "o selo é de $(cut -c1-12 "$selo"), não do HEAD $(echo "$head" | cut -c1-12); rode pnpm run verificar:pr."
remoto=$(git rev-parse '@{upstream}' 2>/dev/null) || recusar "branch sem upstream; faça push antes."
[ "$remoto" = "$head" ] || recusar "o HEAD não é o que está no remoto; faça push antes."
exec gh pr ready "$@"
