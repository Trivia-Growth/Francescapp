#!/bin/sh
# Paridade Netlify × Edge do lote 5 (conteúdo clínico) na pilha local, função por função.
# Uso: scripts/local/com-trava.sh pilha scripts/local/guarda-local.sh sh scripts/paridade-edge/clinico.sh [funcao...]
# Requer a pilha de pé com TLS/cofre (pilha-edge-local.sh subir clinico, ou fixture clinico + cofre).
set -eu
raiz=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
pilha="$raiz/scripts/local/pilha-edge-local.sh"
cd "$raiz"
sql() { docker exec -i supabase_db_ffcmapp psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }

interruptores() { # variáveis de ambiente que ligam a função (padrão de última instância)
  case "$1" in
    anamnese) echo FFCM_ANAMNESE_ATIVADA FFCM_HISTORICO_ANAMNESE_ATIVADO ;;
    diario) echo FFCM_DIARIO_ATIVADO ;;
    saude) echo FFCM_SAUDE_ATIVADA ;;
    linha-tempo) echo FFCM_LINHA_TEMPO_ATIVA ;;
    contexto-cuidado) echo FFCM_CONTEXTO_CUIDADO_ATIVADO ;;
    rede-cuidado) echo FFCM_REDE_CUIDADO_ATIVADA ;;
    pendencias) echo FFCM_PENDENCIAS_ATIVADAS ;;
    documentos) echo ;; # só o banco liga (ffcm.documentos.ativo), como na rota Netlify
  esac
}

documentos_no_banco() { # $1 = true|false
  sql >/dev/null <<SQL
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
values (gen_random_uuid(), 'ffcm.documentos.ativo', '$1'::jsonb, 'booleano', 'Documentos (fixture local)', 'servidor')
on conflict (chave) do update set valor = excluded.valor;
SQL
}

limpar() {
  pid=$(ss -ltnp 2>/dev/null | grep ':8000 ' | grep -o 'pid=[0-9]*' | cut -d= -f2 || :)
  [ -z "$pid" ] || kill "$pid"
  sql -c "delete from identidade.configuracao_sistema where chave = 'ffcm.documentos.ativo'" >/dev/null
}

funcoes=${*:-anamnese diario saude linha-tempo contexto-cuidado rede-cuidado pendencias documentos}
gravou_diario=false
"$pilha" fixture clinico >/dev/null
eval "$("$pilha" ambiente)"
trap limpar EXIT
falhou=0
for funcao in $funcoes; do
  for fase in ligada desligada; do
    valor=false; [ "$fase" = ligada ] && valor=true
    vars=""; for v in $(interruptores "$funcao"); do vars="$vars $v=$valor"; done
    [ "$funcao" = documentos ] && documentos_no_banco "$valor"
    # shellcheck disable=SC2086
    # 9>&-: o Deno em segundo plano não herda o descritor da trava (senão a segura depois do fim).
    "$pilha" servir "$funcao" $vars >/dev/null 9>&-
    if [ "$fase" = ligada ]; then
      # Primeira requisição do processo Deno novo, cinco quentes e recusa de acesso direto.
      # shellcheck disable=SC2086
      if ! env $vars node --experimental-strip-types --no-warnings \
        scripts/paridade-edge/clinico-cifra.ts "$funcao" medir; then falhou=1; fi
    fi
    # shellcheck disable=SC2086
    if ! env $vars node --experimental-strip-types --no-warnings scripts/prova-paridade-edge-local.ts \
      "scripts/paridade-edge/clinico-$funcao.ts" "$fase"; then falhou=1; fi
    if [ "$fase" = ligada ]; then
      case "$funcao" in
        saude|contexto-cuidado)
          # shellcheck disable=SC2086
          if ! env $vars node --experimental-strip-types --no-warnings \
            scripts/paridade-edge/clinico-cifra.ts "$funcao"; then falhou=1; fi
          ;;
        diario|linha-tempo)
          if [ "$funcao" = diario ] || [ "$gravou_diario" = true ]; then
            # A linha do tempo lê as duas evoluções já gravadas pelo diário neste ensaio.
            # shellcheck disable=SC2086
            if env $vars node --experimental-strip-types --no-warnings \
              scripts/paridade-edge/clinico-cifra.ts "$funcao" audiencia; then
              [ "$funcao" != diario ] || gravou_diario=true
            else
              falhou=1
            fi
          fi
          ;;
      esac
    fi
  done
done
exit "$falhou"
