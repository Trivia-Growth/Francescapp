#!/bin/sh
# Uso: scripts/prova-celular/contatos-complexidade-conectada.sh DIRETORIO_DE_EVIDENCIAS
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$raiz"
mkdir -p "${1:?Diretório das capturas}"
FFCM_SUPERVISAO_CAPTURAS=$(CDPATH= cd -- "$1" && pwd)
export FFCM_SUPERVISAO_CAPTURAS FFCM_PILHA_SUPAVISOR=1 FFCM_PILHA_COFRE=pooler
export FFCM_LOCAL_EDGE=/api/admin/configuracao-sistema
scripts/local/com-vez-js.sh pnpm run -s build:web >"$FFCM_SUPERVISAO_CAPTURAS/build.log" 2>&1

exec scripts/local/pilha.sh rodar clinico -- sh -c '
  set -eu
  saida=$FFCM_SUPERVISAO_CAPTURAS
  scripts/local/pilha-edge-local.sh migrar >"$saida/migrations.log" 2>&1
  scripts/local/pilha.sh servir api \
    FFCM_AUTH_ATIVADO=true FFCM_PACIENTES_ATIVADO=true FFCM_DIARIO_ATIVADO=true \
    FFCM_TAREFAS_ATIVADAS=true FFCM_TAREFAS_ESCRITA_ATIVADA=true FFCM_BARREIRA_TAREFA_ATIVADA=true \
    FFCM_LINHA_TEMPO_ATIVA=true FFCM_CONFIGURACAO_SISTEMA_ATIVO=true \
    FFCM_AUTH_FAMILIAR_ATIVADO=true FFCM_FAMILIAR_PACIENTES_ATIVO=true FFCM_CONSULTA_PACIENTE_FAMILIAR=true \
    >"$saida/servidor.log" 2>&1 &
  servidor=$!
  trap "kill $servidor 2>/dev/null || :" EXIT
  for tentativa in $(seq 1 60); do
    grep -q "servidor-local:" "$saida/servidor.log" && break
    kill -0 "$servidor"
    sleep 1
  done
  grep -q "servidor-local:" "$saida/servidor.log"
  scripts/local/com-trava.sh testes scripts/local/guarda-local.sh \
    node --experimental-transform-types --no-warnings scripts/prova-celular/contatos-complexidade-conectada.ts
'
