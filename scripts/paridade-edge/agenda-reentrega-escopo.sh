# Supervisor fora do escopo. O recibo e o PID filho pertencem a esta execução.
ler_escopo() {
  IFS= read -r unidade < "$recibo/escopo-nome" || return 1
  [[ "$unidade" =~ ^ffcm-agenda-[a-f0-9]{16}\.scope$ ]] || return 1
  uid=$(/usr/bin/id -u) || return 1
  cgroup="/user.slice/user-$uid.slice/user@$uid.service/app.slice/$unidade"
}

posse_do_recibo() {
  ler_escopo && /usr/bin/grep -Fxq "worktree=$raiz" "$recibo/recibo-em-curso" &&
    /usr/bin/grep -Fxq "manifesto=$FFCM_AGENDA_MANIFESTO_SHA" "$recibo/recibo-em-curso" || return 1
  if [ -e "$dono" ]; then
    /usr/bin/grep -Fxq 'baixa=externa' "$dono" &&
      /usr/bin/grep -Fxq "recibo=$recibo" "$dono" &&
      /usr/bin/grep -Fxq "worktree=$raiz" "$dono" &&
      /usr/bin/grep -Fxq "escopo=$unidade" "$dono"
  else
    test ! -e "$recibo/clone-registrado"
  fi
}

entrar_escopo() {
  ler_escopo
  test "$unidade" = "$FFCM_AGENDA_ESCOPO"
  test "$(/usr/bin/sed -n 's/^0:://p' "/proc/$$/cgroup")" = "$cgroup"
  (set -C; printf '%s\n' "$cgroup" > "$recibo/escopo-atestado")
  /usr/bin/systemctl --user show --property=InvocationID --value "$unidade" > "$recibo/escopo-invocacao"
  test ! -e "$recibo/cancelar-ensaio"
}

lancar_escopo() {
  ler_escopo
  conferir_trava
  export FFCM_AGENDA_ESCOPO="$unidade"
  # systemd-run --scope passa o fd físico ao comando. Não fechar fd 9 antes do registro.
  /usr/bin/systemd-run --user --scope --quiet --collect --expand-environment=no --slice=app.slice \
    --unit="$unidade" --property=KillMode=control-group --property=TimeoutStopSec=3s \
    --property=RuntimeMaxSec=900s "$@" > "$recibo/execucao.log" 2>&1 &
  lancador=$!
}

conferir_trava() {
  local descritor lock
  descritor=$(/usr/bin/stat -Lc '%d:%i' /proc/$$/fd/9) &&
    lock=$(/usr/bin/stat -Lc '%d:%i' "$trava") &&
    test "$descritor" = "$lock" && /usr/bin/flock -n 9
}

instalar_cancelamento() {
  trap finalizar EXIT
  trap receber_hup HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
}

receber_hup() {
  if [ "${FFCM_AGENDA_MODO:-}" = bootstrap-cancelamento ] && [ -s "$recibo/cancelamento-atestado.json" ]; then
    (set -C; /usr/bin/date +%s%N > "$recibo/cancelamento-hup") || exit 1
  fi
  exit 129
}

drenar() {
  : > "$recibo/cancelar-ensaio" || return 1
  ler_escopo || return 1
  # O lançador direto ainda pode estar negociando a criação da unidade. Aguardar sua saída
  # antes da última consulta; a primeira instrução dentro do escopo confere o cancelamento.
  if [ -n "$lancador" ]; then
    kill -TERM "$lancador" 2>/dev/null || :
  fi
  for tentativa in 1 2; do
    estado=$(/usr/bin/systemctl --user show --property=ActiveState --value "$unidade") || return 1
    case "$estado" in
      inactive|failed) ;;
      *)
        if [ -s "$recibo/escopo-invocacao" ]; then
          atual=$(/usr/bin/systemctl --user show --property=InvocationID --value "$unidade") || return 1
          test "$atual" = "$(cat "$recibo/escopo-invocacao")" || return 1
        fi
        /usr/bin/timeout 7 /usr/bin/systemctl --user stop "$unidade" || return 1 ;;
    esac
    if [ -n "$lancador" ]; then
      for espera in {1..15}; do
        if ! kill -0 "$lancador" 2>/dev/null; then break; fi
        /usr/bin/sleep 0.1
      done
      kill -KILL "$lancador" 2>/dev/null || :
      wait "$lancador" || :
      lancador=
    fi
  done
  estado=$(/usr/bin/systemctl --user show --property=ActiveState --value "$unidade") || return 1
  case "$estado" in inactive|failed) ;; *) return 1 ;; esac
  if [ -d "/sys/fs/cgroup$cgroup" ]; then
    /usr/bin/grep -Fxq 'populated 0' "/sys/fs/cgroup$cgroup/cgroup.events" || return 1
  fi
  /usr/bin/date -Ins > "$recibo/escopo-drenado"
}
