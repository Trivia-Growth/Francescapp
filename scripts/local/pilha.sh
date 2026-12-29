#!/bin/sh
# Uso: scripts/local/pilha.sh rodar <lote> [--] <comando...>  pilha DESCARTÁVEL num slot livre:
#                                         sobe, roda o comando com o ambiente da pilha, para e limpa
#      scripts/local/pilha.sh subir <lote>      pilha persistente + esquema de produção + fixture
#      scripts/local/pilha.sh resetar <lote>    volta a fixture ao estado inicial, < 1 s
#      scripts/local/pilha.sh servir <funcao> [VAR=valor...]  Deno da Edge + servidor local de uma origem + stub de integrações
#      scripts/local/pilha.sh provar <lote>     paridade Netlify × Edge do lote
#      scripts/local/pilha.sh e2e <lote> <funcao> [VAR=valor...]  Playwright e2e-conectado (pnpm run e2e:conectado)
#      scripts/local/pilha.sh ambiente          os `export` da pilha deste worktree (eval "$(...)")
#      scripts/local/pilha.sh estado            slots, donos, o que está de pé e a memória
#      scripts/local/pilha.sh parar
#
# A VM sustenta até FFCM_PILHAS_MAX pilhas Supabase locais ao mesmo tempo (padrão 3, máximo 4),
# uma por worktree, cada uma num SLOT: portas deslocadas em (slot-1)*20 na faixa 554xx, project_id
# próprio (slot 1: ffcmapp, a pilha histórica; demais: ffcmapp-<slug do worktree>) e diretório
# próprio. Um slot está ocupado enquanto alguém detém a trava dele (ffcm-pilha para o slot 1,
# ffcm-pilha-<k> para os demais) ou enquanto há um dono registrado com a pilha de pé. Pilha nova
# só sobe com MemAvailable >= FFCM_PILHA_MEM_MIN_MB (4096) e pressão de memória PSI (some avg10)
# <= FFCM_PILHA_PSI_MAX (10); swap ocupado sozinho não bloqueia (sem PSI: swap > 80 % junto com
# MemAvailable < 8 GB);
# sem slot ou sem memória, espera a vez até FFCM_TRAVA_ESPERA segundos (900) e sai com 75.
# O worktree que já tem pilha volta sempre para o mesmo slot; outro worktree não reseta nem
# derruba a pilha alheia sem FFCM_PILHA_FORCAR=1 com FFCM_PILHA_SLOT (combinado antes com o dono).
# Guia: docs/processo/pilhas-locais.md.
set -eu
local_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
raiz=$(CDPATH= cd -- "$local_dir/../.." && pwd)
runtime=${XDG_RUNTIME_DIR:-/tmp}
# Adaptadores delimitados e contraprovas de posse (scripts/local/test-pilha-slots.mjs).
edge=${FFCM_PILHA_EDGE_SCRIPT:-$local_dir/pilha-edge-local.sh}
maximo=${FFCM_PILHAS_MAX:-3}
case "$maximo" in [1-4]) ;; *) echo "pilha: FFCM_PILHAS_MAX vai de 1 a 4 (20 portas por slot na faixa 554xx)." >&2; exit 64 ;; esac
case "${FFCM_PILHA_SLOT:-1}" in [1-4]) ;; *) echo "pilha: FFCM_PILHA_SLOT vai de 1 a 4." >&2; exit 64 ;; esac
slug=$(basename "$raiz" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9]/-/g' | cut -c1-20)-$(printf '%s' "$raiz" | cksum | awk '{printf "%04x", $1 % 65536}')
# Temporários em disco: /tmp e $XDG_RUNTIME_DIR são tmpfs e gastam RAM.
tmp_base=$HOME/.cache/ffcm-tmp/$slug
modo=${1:?modo: rodar|subir|resetar|servir|provar|e2e|ambiente|estado|parar}
shift

trava_de() { if [ "$1" = 1 ]; then echo pilha; else echo "pilha-$1"; fi; }
marcador_de() { printf 'FFCM_TRAVA_DETIDA_%s' "$(trava_de "$1" | tr 'a-z-' 'A-Z_')"; }
dono_de() { if [ "$1" = 1 ]; then echo "${FFCM_PILHA_DONO:-$runtime/ffcm-pilha.dono}"; else echo "$runtime/ffcm-pilha-$1.dono"; fi; }
campo() { sed -n "s/^$1=//p" "$2" 2>/dev/null || :; }
# O slot entra no nome: dois slots do mesmo worktree nunca compartilham contêineres nem volumes.
projeto_novo() { if [ "$1" = 1 ]; then echo ffcmapp; else echo "ffcmapp-$slug-s$1"; fi; }
desloc_de() { echo $(( ($1 - 1) * 20 )); }

# Projeto e diretório da pilha registrada no slot (o dono do slot 1 de antes não gravava).
projeto_de() { p=$(campo projeto "$(dono_de "$1")"); [ -n "$p" ] || p=$(projeto_novo "$1"); echo "$p"; }
dir_de() {
  d=$(campo dir "$(dono_de "$1")")
  if [ -z "$d" ] && [ "$1" = 1 ]; then d=${FFCM_PILHA_DIR:-$runtime/ffcm-pilha-edge}; fi
  [ -n "$d" ] || d=$tmp_base/pilha-$1
  echo "$d"
}
de_pe() { docker ps --format '{{.Names}}' | grep -qx "supabase_db_$(projeto_de "$1")"; }

# 0 = ocupado por outro worktree; 1 = livre; 2 = abandonado (dono de `rodar` morto) a limpar.
estado_do_slot() {
  arquivo=$(dono_de "$1")
  [ -f "$arquivo" ] || return 1
  # A Agenda só pode liberar esta posse após conferir a baixa pelo próprio recibo.
  [ -z "$(campo baixa "$arquivo")" ] || return 0
  pid=$(campo pid "$arquivo")
  if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then return 2; fi
  [ "$(campo worktree "$arquivo")" != "$raiz" ] || return 1
  if [ "${FFCM_PILHA_FORCAR:-}" = 1 ] && [ "${FFCM_PILHA_SLOT:-}" = "$1" ]; then return 1; fi
  [ -z "$pid" ] || return 0
  de_pe "$1" && return 0
  return 1
}

portas_livres() {
  inicio=$((55421 + $(desloc_de "$1")))
  ouvintes=$(ss -Hltn "( sport >= :$inicio and sport <= :$((inicio + 7)) )" 2>/dev/null) || return 1
  [ -z "$ouvintes" ]
}

. "$local_dir/memoria-local.sh"

# Slot com dono deste worktree, salvo `rodar` morto (esse é limpo como abandonado).
meu_slot() {
  for k in 1 2 3 4; do
    [ "$(campo worktree "$(dono_de "$k")")" = "$raiz" ] || continue
    pid=$(campo pid "$(dono_de "$k")")
    if [ -z "$(campo baixa "$(dono_de "$k")")" ] && [ -n "$pid" ]; then
      kill -0 "$pid" 2>/dev/null || continue
    fi
    echo "$k"; return 0
  done
}

# Processos de um `rodar` morto: os que herdaram o TMPDIR exclusivo dele (rodar.XXXXXXXX). Um pid
# reciclado não tem esse ambiente, então nada alheio é atingido.
encerrar_do_rodar() {
  for e in /proc/[0-9]*/environ; do
    p=${e%/environ}; p=${p#/proc/}
    [ "$p" != "$$" ] || continue
    tr '\0' '\n' <"$e" 2>/dev/null | grep -qxF "TMPDIR=$1" && kill -TERM "$p" 2>/dev/null || :
  done
}

# Pilha de `rodar` cujo processo morreu (SIGKILL, VM reiniciada) não segura o slot para sempre.
limpar_abandonada() {
  arquivo=$(dono_de "$1")
  echo "pilha: slot $1 abandonado por $(campo worktree "$arquivo") (pid $(campo pid "$arquivo") morto); limpando." >&2
  d=$(campo dir "$arquivo")
  case "$d" in "$HOME"/.cache/ffcm-tmp/*/rodar.*/pilha) encerrar_do_rodar "$(dirname -- "$d")" ;; esac
  "$local_dir/guarda-local.sh" supabase stop --project-id "$(projeto_de "$1")" --no-backup >/dev/null 2>&1 || :
  case "$d" in
    "$HOME"/.cache/ffcm-tmp/*/rodar.*/pilha) rm -rf -- "$(dirname -- "$d")" ;;
    "$HOME"/.cache/ffcm-tmp/*) rm -rf -- "$d" ;;
  esac
  rm -f -- "$arquivo"
}

# Dono de outro worktree que não é um `rodar` comprovadamente morto (pid ausente ou vivo).
dono_alheio_persistente() {
  arquivo=$(dono_de "$1")
  [ -f "$arquivo" ] && [ "$(campo worktree "$arquivo")" != "$raiz" ] || return 1
  pid=$(campo pid "$arquivo")
  [ -z "$pid" ] || kill -0 "$pid" 2>/dev/null
}

# Escolhe e TRAVA um slot (descritor 9, herdado pelo que rodar depois): o deste worktree, senão o
# primeiro livre com portas livres e memória para mais uma pilha. Espera a vez como com-trava.sh.
reservar() {
  limite=$(( $(date +%s) + ${FFCM_TRAVA_ESPERA:-900} ))
  avisado=
  decisao="sem checagem (slot já de pé ou assumido)"
  proprio=$(meu_slot)
  # Quem chama já detendo a trava de um slot (ex.: provas que seguram ffcm-pilha e chamam
  # `pnpm run pilha subir`) quer exatamente aquele slot.
  fixo=${FFCM_PILHA_SLOT:-}
  for k in 1 2 3 4; do
    eval "detida=\${$(marcador_de "$k"):-}"
    [ -n "$fixo" ] || [ "$detida" != 1 ] || fixo=$k
  done
  if [ -n "$fixo" ] && [ -n "$proprio" ] && [ "$fixo" != "$proprio" ]; then
    echo "pilha: pedido o slot $fixo, mas este worktree já tem pilha no slot $proprio; pare-a antes." >&2
    exit 64
  fi
  while :; do
    motivo="os $maximo slots estão ocupados"
    # Primeiro os slots sem dono alheio registrado; só depois os de dono parado ou abandonado,
    # para não atropelar a frente que está entre um `parar` e o próximo `subir`.
    for passe in 1 2; do
      for k in 1 2 3 4; do
        [ "$k" -le "$maximo" ] || [ "$k" = "$proprio" ] || continue
        [ "$passe" = 2 ] || ! dono_alheio_persistente "$k" || continue
        [ -z "$fixo" ] || [ "$k" = "$fixo" ] || continue
        [ -z "$proprio" ] || [ "$k" = "$proprio" ] || continue
        eval "detida=\${$(marcador_de "$k"):-}"
        if [ "$detida" != 1 ]; then
          exec 9>>"$runtime/ffcm-$(trava_de "$k").lock"
          flock -n 9 || { exec 9>&-; continue; }
        fi
        livre=0
        estado_do_slot "$k" || livre=$?
        if [ "$livre" = 2 ]; then limpar_abandonada "$k"; livre=1; fi
        if [ "$livre" = 1 ]; then
          if [ "$k" = "$proprio" ] && de_pe "$k"; then slot=$k; break 3; fi
        if [ "${FFCM_PILHA_FORCAR:-}" = 1 ] && [ "$k" = "$fixo" ] && de_pe "$k"; then
          # Assumir = parar a pilha registrada (pelo project_id dela) e subir a própria no lugar.
          echo "pilha: FFCM_PILHA_FORCAR: parando a pilha $(projeto_de "$k") do slot $k." >&2
          "$local_dir/guarda-local.sh" supabase stop --project-id "$(projeto_de "$k")" --no-backup >/dev/null 2>&1 || :
          rm -f -- "$(dono_de "$k")"
          slot=$k; break 3
        fi
          if ! portas_livres "$k"; then
            motivo="portas do slot $k em uso fora do registro"
          elif memoria_ok; then
            decisao=$(memoria_texto); slot=$k; break 3
          else
            motivo="memória insuficiente para outra pilha ($(memoria_texto))"
          fi
        fi
        [ "$detida" = 1 ] || exec 9>&-
      done
    done
    if [ "$(date +%s)" -ge "$limite" ]; then
      echo "pilha: OCUPADO: $motivo; desisti após ${FFCM_TRAVA_ESPERA:-900}s. Veja pnpm run pilha estado." >&2
      exit 75
    fi
    [ -n "$avisado" ] || { echo "pilha: $motivo; esperando a vez." >&2; avisado=1; }
    sleep "${FFCM_PILHA_INTERVALO:-10}"
  done
  eval "$(marcador_de "$slot")=1; export $(marcador_de "$slot")"
}

# Ambiente que pilha-edge-local.sh e os filhos usam para falar com a pilha do slot.
usar_slot() {
  slot=$1
  desloc=$(desloc_de "$slot")
  FFCM_PILHA_SLOT=$slot
  FFCM_PILHA_PROJETO=${2:-$(projeto_de "$slot")}
  FFCM_PILHA_DIR=${3:-$(dir_de "$slot")}
  FFCM_EDGE_PORTA=${FFCM_EDGE_PORTA:-$((55426 + desloc))}
  porta=${FFCM_SERVIDOR_LOCAL_PORTA:-$((55427 + desloc))}
  FFCM_STUB_PORTA=${FFCM_STUB_PORTA:-$((55428 + desloc))}
  export FFCM_PILHA_SLOT FFCM_PILHA_PROJETO FFCM_PILHA_DIR FFCM_EDGE_PORTA FFCM_STUB_PORTA
}

slot_atual() {
  if [ -n "${FFCM_PILHA_SLOT:-}" ]; then echo "$FFCM_PILHA_SLOT"; return; fi
  k=$(meu_slot)
  echo "${k:-1}"
}

exigir_dono() {
  arquivo=$(dono_de "$slot")
  [ -z "$(campo baixa "$arquivo")" ] || {
    echo "pilha: slot $slot tem baixa externa pendente; retome pelo recibo." >&2
    exit 75
  }
  [ -f "$arquivo" ] && de_pe "$slot" || return 0
  dono=$(campo worktree "$arquivo")
  [ "$dono" = "$raiz" ] || [ "${FFCM_PILHA_FORCAR:-}" = 1 ] || {
    echo "pilha: slot $slot em uso por $dono ($(campo desde "$arquivo"), lote $(campo lote "$arquivo"))." >&2
    echo "pilha: combine com o dono; FFCM_PILHA_FORCAR=1 FFCM_PILHA_SLOT=$slot assume a pilha." >&2
    exit 75
  }
}

registrar() {
  arquivo=$(dono_de "$slot")
  pid_registro=${2:-}
  # Mantém também o formato de posse persistente entendido pelos runners anteriores.
  if [ "${FFCM_PILHA_BAIXA_DELEGADA:-0}" = externa ]; then pid_registro=; fi
  printf 'worktree=%s\nlote=%s\ndesde=%s\nslot=%s\nprojeto=%s\ndir=%s\n%s%s' "$raiz" "$1" \
    "$(date -Iseconds)" "$slot" "$FFCM_PILHA_PROJETO" "$FFCM_PILHA_DIR" "${pid_registro:+pid=$pid_registro
}" "${3:+comando=$3
}" >"$arquivo.$$"
  if [ "${FFCM_PILHA_BAIXA_DELEGADA:-0}" = externa ]; then
    printf 'baixa=externa\nrecibo=%s\nescopo=%s\n' "$FFCM_AGENDA_REENTREGA_RECIBO" "$FFCM_AGENDA_ESCOPO" >> "$arquivo.$$"
  elif [ "${FFCM_PILHA_BAIXA_DELEGADA:-0}" = 1 ]; then
    printf 'baixa=delegada\n' >> "$arquivo.$$"
  fi
  mv -T -- "$arquivo.$$" "$arquivo"
}

case "$modo" in
  rodar)
    lote=${1:?lote}
    shift
    [ "${1:-}" != -- ] || shift
    [ "$#" -gt 0 ] || { echo "pilha: rodar <lote> [--] <comando...>" >&2; exit 64; }
    # Portas herdadas do shell podiam ser de outro slot (e o `parar` mata quem escuta nelas).
    unset FFCM_EDGE_PORTA FFCM_SERVIDOR_LOCAL_PORTA FFCM_STUB_PORTA
    if [ "${FFCM_PILHA_BAIXA_DELEGADA:-0}" = externa ]; then
      slot=3
      arquivo=$(dono_de "$slot")
      test "${FFCM_PILHA_SLOT:-}" = 3 && test "${FFCM_TRAVA_DETIDA_PILHA_3:-}" = 1 &&
        descritor=$(stat -Lc '%d:%i' /proc/$$/fd/9) && lock=$(stat -Lc '%d:%i' "$runtime/ffcm-pilha-3.lock") &&
        test "$descritor" = "$lock" &&
        flock -n 9 && grep -Fxq 'fase=reservado' "$arquivo" && grep -Fxq 'baixa=externa' "$arquivo" &&
        grep -Fxq "worktree=$raiz" "$arquivo" && grep -Fxq "recibo=$FFCM_AGENDA_REENTREGA_RECIBO" "$arquivo" &&
        grep -Fxq "escopo=$FFCM_AGENDA_ESCOPO" "$arquivo" && portas_livres "$slot" || exit 75
      decisao='reserva externa conferida sob a trava'
    else
      if [ -n "$(meu_slot)" ]; then
        echo "pilha: este worktree já tem pilha no slot $(meu_slot) (persistente ou outro rodar); use-a ou pare-a." >&2
        exit 64
      fi
      reservar
    fi
    mkdir -p "$tmp_base"
    TMPDIR=$(mktemp -d "$tmp_base/rodar.XXXXXXXX")
    export TMPDIR
    usar_slot "$slot" "$(projeto_novo "$slot")" "$TMPDIR/pilha"
    filho=
    limpar() {
      status=$?
      trap - EXIT INT TERM
      # O `rodar` está vivo: o grupo do comando (setsid) ainda é dele, Deno com nohup junto.
      # Sem `--`: o kill do dash recusa `kill -TERM -- -<pgid>` ("Illegal number") e o grupo ficava vivo.
      [ -z "$filho" ] || kill -TERM "-$filho" 2>/dev/null || :
      [ "${FFCM_PILHA_BAIXA_DELEGADA:-0}" != externa ] || exit "$status"
      if [ "${FFCM_PILHA_BAIXA_DELEGADA:-0}" = 1 ] && [ "$edge" != "$local_dir/pilha-edge-local.sh" ]; then
        # O adaptador declara e valida a posse dos recursos antes de removê-los.
        "$edge" parar || { [ "$status" -ne 0 ] || status=1; exit "$status"; }
      else
        "$edge" parar >/dev/null 2>&1 || :
        # Subida que falhou no meio pode ter deixado contêineres sem config no diretório.
        if de_pe "$slot"; then
          "$local_dir/guarda-local.sh" supabase stop --project-id "$FFCM_PILHA_PROJETO" --no-backup >/dev/null 2>&1 || :
        fi
      fi
      rm -f -- "$(dono_de "$slot")"
      rm -rf -- "$TMPDIR"
      exit "$status"
    }
    trap limpar EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    # Registrado antes de subir: se este processo morrer, o próximo vê o pid morto e limpa.
    registrar "$lote" "$$"
    inicio=$(date +%s)
    "$local_dir/guarda-local.sh" "$edge" subir "$lote" >"$TMPDIR/subida.log" 2>&1 &
    wait "$!" || { tail -n 20 "$TMPDIR/subida.log" >&2; exit 1; }
    exportacoes=$("$edge" ambiente) || exit 1
    eval "$exportacoes"
    export FFCM_SERVIDOR_LOCAL_PORTA="$porta"
    echo "pilha: slot $slot ($FFCM_PILHA_PROJETO, API $FFCM_SUPABASE_URL) de pé em $(( $(date +%s) - inicio ))s; memória na decisão: $decisao." >&2
    # Em segundo plano para o sinal chegar ao trap sem esperar o comando terminar.
    # Sessão própria: o trap (ou quem limpar um `rodar` morto) encerra o grupo inteiro.
    if [ "${FFCM_PILHA_BAIXA_DELEGADA:-0}" = externa ]; then
      setsid "$local_dir/guarda-local.sh" "$@" &
    else
      setsid "$local_dir/guarda-local.sh" "$@" 9>&- &
    fi
    filho=$!
    registrar "$lote" "$$" "$filho"
    status=0
    wait "$filho" || status=$?
    # O grupo continua sendo encerrado no trap: Deno ou nohup deixados pelo comando saem junto.
    exit "$status"
    ;;
  subir)
    lote=${1:?lote}
    reservar
    if [ "$(campo worktree "$(dono_de "$slot")")" = "$raiz" ]; then
      usar_slot "$slot"
    elif [ "$slot" = 1 ]; then
      usar_slot 1 ffcmapp "${FFCM_PILHA_DIR:-$runtime/ffcm-pilha-edge}"
    else
      usar_slot "$slot" "$(projeto_novo "$slot")" "${FFCM_PILHA_DIR:-$tmp_base/pilha-$slot}"
    fi
    # Registrado antes: subida que falhar no meio ainda é parada por `pnpm run pilha parar`.
    registrar "$lote"
    "$local_dir/guarda-local.sh" "$edge" subir "$lote" || {
      de_pe "$slot" || rm -f -- "$(dono_de "$slot")"
      exit 1
    }
    registrar "$lote"
    echo "pilha: slot $slot registrado para $raiz."
    ;;
  resetar)
    lote=${1:?lote}
    usar_slot "$(slot_atual)"
    exigir_dono
    "$local_dir/com-trava.sh" "$(trava_de "$slot")" "$edge" fixture "$lote"
    ;;
  servir)
    # Uso: servir <funcao> [VAR=valor...]  as variáveis (interruptores fictícios) valem para o
    # Deno e para o servidor local, como na produção valem para os dois lados.
    funcao=${1:?funcao}
    shift
    usar_slot "$(slot_atual)"
    exigir_dono
    # FFCM_PILHA_COFRE=pooler: cofre pelo pooler do slot (subido com FFCM_PILHA_SUPAVISOR=1), como
    # a Edge exige; vale para os dois lados. Variáveis passadas depois da função prevalecem.
    if [ "${FFCM_PILHA_COFRE:-}" = pooler ]; then
      set -- FFCM_VAULT_DB_HOST=127.0.0.1 FFCM_VAULT_DB_PORT=$((55425 + desloc)) \
        FFCM_VAULT_DB_USER=ffcmapp_vault_login.pooler-dev FFCM_VAULT_DB_CA= "$@"
    fi
    origem=http://localhost:$porta
    [ "${FFCM_APP_ORIGIN:-}" != "https://localhost:$porta" ] || origem=https://localhost:$porta
    # Integrações vão ao stub (no processo do servidor local) nos dois runtimes; com
    # FFCM_INTEGRACOES_STUB=0 não há stub e integracao-url.ts as recusa (contraprova).
    stub=
    [ "${FFCM_INTEGRACOES_STUB:-1}" = 0 ] || stub="FFCM_INTEGRACOES_STUB_URL=http://127.0.0.1:$FFCM_STUB_PORTA"
    "$edge" servir "$funcao" "FFCM_APP_ORIGIN=$origem" $stub "$@"
    eval "$("$edge" ambiente)"
    exec env "$@" $stub FFCM_APP_ORIGIN="$origem" FFCM_SERVIDOR_LOCAL_PORTA="$porta" \
      FFCM_INTEGRACOES_SIMULADAS=1 "$local_dir/guarda-local.sh" node --experimental-transform-types \
      --no-warnings "$local_dir/servidor-local.ts"
    ;;
  provar)
    lote=${1:?lote}
    usar_slot "$(slot_atual)"
    eval "$("$edge" ambiente)"
    exec "$local_dir/guarda-local.sh" node --experimental-transform-types --no-warnings \
      "$raiz/scripts/prova-paridade-edge-local.ts" "$raiz/scripts/paridade-edge/$lote.ts" "${2:-vigente}"
    ;;
  e2e)
    # Fixture zerada, build do web (o que a Netlify publica), servidor local em segundo plano,
    # Playwright `e2e-conectado` sob a trava ffcm-testes (navegador pesado), servidor derrubado.
    lote=${1:?lote}
    funcao=${2:?funcao}
    shift 2
    usar_slot "$(slot_atual)"
    # O e2e inteiro sob a trava do slot (a contraprova da agenda mexe em grants do banco).
    eval "detida=\${$(marcador_de "$slot"):-}"
    if [ "$detida" != 1 ]; then
      exec "$local_dir/com-trava.sh" "$(trava_de "$slot")" "$local_dir/guarda-local.sh" "$0" e2e "$lote" "$funcao" "$@"
    fi
    exigir_dono
    "$local_dir/com-trava.sh" "$(trava_de "$slot")" "$edge" fixture "$lote"
    # Complementos do e2e (ex.: agenda Google) sobre a fixture do lote; só dados fictícios.
    for complemento in "$raiz"/scripts/e2e-conectado/*.sql; do
      [ -f "$complemento" ] || continue
      docker exec -i "supabase_db_$FFCM_PILHA_PROJETO" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
        <"$complemento" >/dev/null
    done
    # Identidade Google que o stub devolve: a da pessoa 2 da fixture da sessão (profissional).
    export FFCM_STUB_GOOGLE_SUB="${FFCM_STUB_GOOGLE_SUB:-google-10000000-0000-4000-8000-000000000002}"
    [ -f "$raiz/web/dist/index.html" ] || (cd "$raiz" && pnpm run -s build:web)
    servidor=
    log=
    concedentes=
    grant_agenda() {
      docker exec "supabase_db_$FFCM_PILHA_PROJETO" psql -X -q -U "$1" -d postgres -v ON_ERROR_STOP=1 -c "$2" >/dev/null
    }
    limpar_e2e() {
      resultado=$?
      [ -z "$servidor" ] || kill "$servidor" 2>/dev/null || :
      [ -z "$log" ] || rm -f -- "$log"
      for concedente in $concedentes; do
        grant_agenda "$concedente" 'grant select (id) on vault.secrets to ffcmapp_agenda_vault_owner' || resultado=1
      done
      exit "$resultado"
    }
    trap limpar_e2e EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM HUP
    if [ "${FFCM_E2E_AGENDA_SEM_SELECT_ID:-}" = 1 ]; then
      # Revoga apenas os grants locais da coluna id e restaura cada concessão na saída.
      concedentes=$(docker exec "supabase_db_$FFCM_PILHA_PROJETO" psql -X -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c \
        "select distinct grantor from information_schema.column_privileges where table_schema = 'vault' and table_name = 'secrets' and column_name = 'id' and grantee = 'ffcmapp_agenda_vault_owner' and privilege_type = 'SELECT'")
      [ -n "$concedentes" ] || { echo 'pilha: não há grant de id para a contraprova.' >&2; exit 1; }
      for concedente in $concedentes; do
        grant_agenda "$concedente" 'revoke select (id) on vault.secrets from ffcmapp_agenda_vault_owner'
      done
      [ "$(docker exec "supabase_db_$FFCM_PILHA_PROJETO" psql -X -At -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c \
        "select has_column_privilege('ffcmapp_agenda_vault_owner', 'vault.secrets', 'id', 'SELECT')")" = f ] ||
        { echo 'pilha: contraprova sem efeito (select (id) segue concedido).' >&2; exit 1; }
    fi
    mkdir -p "$tmp_base"
    log=$(mktemp "$tmp_base/servidor.XXXXXXXX")
    FFCM_APP_ORIGIN="https://localhost:$porta" FFCM_SERVIDOR_LOCAL_PORTA=$porta "$0" servir "$funcao" "$@" >"$log" 2>&1 9>&- &
    servidor=$!
    for _ in $(seq 1 60); do
      grep -q 'servidor-local:' "$log" && break
      kill -0 "$servidor" 2>/dev/null || { cat "$log"; exit 1; }
      sleep 1
    done
    eval "$("$edge" ambiente)"
    cd "$raiz"
    [ "${FFCM_INTEGRACOES_STUB:-1}" = 0 ] || export FFCM_INTEGRACOES_STUB_URL="http://127.0.0.1:$FFCM_STUB_PORTA"
    FFCM_SERVIDOR_LOCAL_PORTA=$porta "$local_dir/com-trava.sh" testes "$local_dir/guarda-local.sh" \
      pnpm exec playwright test --config playwright.e2e-conectado.config.ts
    ;;
  ambiente)
    usar_slot "$(slot_atual)"
    "$edge" ambiente
    echo "export FFCM_PILHA_SLOT=$slot FFCM_PILHA_PROJETO=$FFCM_PILHA_PROJETO FFCM_PILHA_DIR='$FFCM_PILHA_DIR'"
    echo "export FFCM_EDGE_PORTA=$FFCM_EDGE_PORTA FFCM_SERVIDOR_LOCAL_PORTA=$porta"
    ;;
  estado)
    echo "pilha: até $maximo slots; $(memoria_texto)."
    for k in 1 2 3 4; do
      arquivo=$(dono_de "$k")
      [ "$k" -le "$maximo" ] || [ -f "$arquivo" ] || continue
      if [ -f "$arquivo" ]; then
        situacao=parada
        de_pe "$k" && situacao="de pé"
        echo "slot $k (API :$((55421 + $(desloc_de "$k")))): $(campo worktree "$arquivo"), lote $(campo lote "$arquivo"), desde $(campo desde "$arquivo"), $situacao$(p=$(campo pid "$arquivo"); [ -z "$p" ] || echo ", descartável (pid $p)")"
      else
        echo "slot $k (API :$((55421 + $(desloc_de "$k")))): livre"
      fi
    done
    docker ps --format '{{.Names}}\t{{.Status}}' | grep '_ffcmapp' || echo "pilha: nenhum contêiner ffcmapp de pé."
    ;;
  parar)
    usar_slot "$(slot_atual)"
    exigir_dono
    "$local_dir/com-trava.sh" "$(trava_de "$slot")" "$edge" parar
    # Contêineres sem config no diretório (subida interrompida): pelo project_id, que é deste slot.
    if de_pe "$slot"; then
      "$local_dir/guarda-local.sh" supabase stop --project-id "$FFCM_PILHA_PROJETO" --no-backup >/dev/null 2>&1 || :
    fi
    rm -f -- "$(dono_de "$slot")"
    case "$FFCM_PILHA_DIR" in "$HOME"/.cache/ffcm-tmp/*) rm -rf -- "$FFCM_PILHA_DIR" ;; esac
    ;;
  *) echo "pilha: modo inválido: $modo" >&2; exit 64 ;;
esac
