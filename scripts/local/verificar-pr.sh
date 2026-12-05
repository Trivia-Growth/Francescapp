#!/bin/sh
# Uso: scripts/local/verificar-pr.sh   (pnpm run verificar:pr)
#
# Testes afetados pelo diff contra origin/main, rodados neste servidor antes de ativar o PR:
#   1. Vitest `related` sobre os arquivos alterados (maxWorkers 4 do vitest.config.ts);
#   2. Playwright: os .pw.ts alterados, ou todos quando muda web/, a prova de celular ou a
#      configuração do Vite/Playwright, numa porta livre (outro worktree pode estar na 5174);
#   3. typecheck do Deno quando muda supabase/functions (Edge Functions) ou código compartilhado;
#   4. provas SQL afetadas (scripts/local/verificar-banco.sh), cada uma no próprio cluster;
#   5. provas afetadas de TLS e persistência, com PostgreSQL nativo no PATH.
# Vitest e typecheck do Deno passam pelo semáforo de JS pesado (com-vez-js.sh: até 2 juntos na
# VM, espera com a CPU pressionada, Vitest com 4 workers);
# Playwright (navegador pesado) roda sob a trava ffcm-testes; o banco, sob ffcm-banco. Tudo passa pela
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
# Estas duas provas em scripts/ exigem clusters descartáveis próprios. Seus drivers
# (test-tls-cofre.mjs e test-saida-prova-experimento.mjs) preparam as fixtures antes de
# chamar o Vitest; a coleta geral disparada por package.json não tem essas fixtures.
# shellcheck disable=SC2086
etapa vitest "$local_dir/com-vez-js.sh" "$local_dir/guarda-local.sh" \
  pnpm exec vitest related --run --passWithNoTests \
  --exclude scripts/test-tls-cofre.test.ts \
  --exclude scripts/test-persistencia-postgres-experimento.test.ts $alterados

FFCM_PROVA_CELULAR_PORTA=$(node -e "const s=require('node:net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
export FFCM_PROVA_CELULAR_PORTA
# Só cenários da prova de celular (dublês de API). Os de scripts/e2e-conectado dependem da pilha
# Supabase compartilhada e rodam por `pnpm run e2e:conectado`, com o dono da pilha.
pw=$(printf '%s\n' $alterados | grep '^scripts/prova-celular/.*\.pw\.ts$' || :)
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

# Edge Functions (Deno): o typecheck do Deno é o que o Vitest não pega (imports npm:, deno.json).
if printf '%s\n' $alterados | grep -qE '^(supabase/functions/|netlify/functions/_shared/encaminhamento-api\.ts|packages/)'; then
  echo "verificar:pr: typecheck do Deno (mudou supabase/functions ou código compartilhado)."
  [ -d "$HOME/.deno/bin" ] && PATH="$HOME/.deno/bin:$PATH"
  etapa deno pnpm run typecheck:deno
fi

etapa banco "$local_dir/verificar-banco.sh"

# TLS do cofre e persistência/revogação falam TCP com clusters no loopback: precisam do
# PostgreSQL nativo, porque o contêiner de `pg.sh` roda sem rede. A VM não tem binários nativos;
# a prova roda SEMPRE no job verificar-banco da CI (PostgreSQL 17 nativo), que é obrigatório
# para o merge. Aqui ela roda só se houver binários nativos no PATH; sem eles, o selo avisa onde
# a prova acontece em vez de reprovar por falta de ferramenta.
provas_nativas=
if printf '%s\n' "$alterados" | grep -qE '(^scripts/(local/verificar-pr\.sh|test-tls-cofre[.-])|/(cofre-vault|pool-cofre|configurar-cofre-experimental)|^supabase/tests/fundacao_tls_cofre_fixture\.sql$)'; then
  provas_nativas="$provas_nativas tls-cofre:scripts/test-tls-cofre.mjs"
fi
if printf '%s\n' "$alterados" | grep -qE '(^scripts/(local/verificar-pr\.sh|test-(saida-prova-experimento|persistencia-postgres-experimento)\.)|/persistencia-postgres-experimento\.ts$|^supabase/tests/fundacao_(saida_(prova|concorrente)|renovacao_prova_integrada|autorizacao_renovacao)_experimento\.sql$|^supabase/tests/fundacao_adapter_renovacao_fixture\.sql$)'; then
  provas_nativas="$provas_nativas persistencia:scripts/test-saida-prova-experimento.mjs"
fi
for prova in $provas_nativas; do
  nome=${prova%%:*}
  if command -v initdb >/dev/null 2>&1; then
    echo "verificar:pr: prova nativa $nome."
    etapa "$nome" "$local_dir/com-trava.sh" banco "$local_dir/guarda-local.sh" node --test "${prova#*:}"
  else
    echo "verificar:pr: prova nativa $nome sem PostgreSQL nativo aqui; roda no job verificar-banco da CI."
  fi
done

# Integrações no Deno (runtime das Edge): rápido, sem banco; roda quando mexem no ponto único da
# URL, nos clientes de Google/OpenRouter ou no stub.
if printf '%s\n' "$alterados" | grep -qE '(integracao-url|stub-integracoes|integracoes-contrato|agenda-google-(oauth|leitura|escrita|revogacao)|google-(jwks|id-token|drive)|openrouter)'; then
  echo "verificar:pr: contrato das integrações no Deno."
  [ -d "$HOME/.deno/bin" ] && PATH="$HOME/.deno/bin:$PATH"
  etapa integracoes deno test --allow-net=127.0.0.1 --allow-env --allow-read \
    --config supabase/functions/deno.json scripts/local/integracoes-contrato.deno.ts
fi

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
