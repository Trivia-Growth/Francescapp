# Carregado somente pelo adaptador da Agenda. O projeto e o workdir vêm do registro da posse.

conferir_pedidos_concluidos() {
  for pedido in "$recibo"/docker-*.pendente; do
    if [ -e "$pedido" ]; then
      echo 'agenda: pedido ao daemon sem conclusão comprovada; manter a posse' >&2
      return 1
    fi
  done
}

conciliar_pedidos() {
  set -- "$recibo"/docker-*.pendente
  [ -e "$1" ] || [ -e "$recibo/cancelamento-atestado.json" ] || return 0
  inventariar_projeto > "$recibo/recursos-conciliacao" || return 1
  if ! "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-docker.mjs" --conciliar \
    "$projeto" "$temporario/pilha" "$recibo/recursos-conciliacao"; then
    if [ -e "$recibo/cancelamento-atestado.json" ]; then
      echo 'agenda: cancelamento sem exec_die conciliado para o pedido observado; manter a posse' >&2
    fi
    conferir_pedidos_concluidos || :
    return 1
  fi
  conferir_pedidos_concluidos
}

inventariar_projeto() {
  filtro="label=com.supabase.cli.project=$projeto"
  containers=$(docker container ls --all --no-trunc --quiet --filter "$filtro") || return 1
  redes=$(docker network ls --no-trunc --quiet --filter "$filtro") || return 1
  volumes=$(docker volume ls --quiet --filter "$filtro") || return 1
  for id in $containers; do
    printf '%s\n' "$id" | grep -Eq '^[0-9a-f]{64}$' || return 1
    rotulos=$(docker container inspect --format \
      '{{index .Config.Labels "com.supabase.cli.project"}}|{{index .Config.Labels "com.supabase.cli.workdir"}}' "$id") || return 1
    [ "$rotulos" = "$projeto|$temporario/pilha" ] || return 1
    printf 'container %s\n' "$id"
  done
  for id in $redes; do
    printf '%s\n' "$id" | grep -Eq '^[0-9a-f]{64}$' || return 1
    rotulo=$(docker network inspect --format '{{index .Labels "com.supabase.cli.project"}}' "$id") || return 1
    [ "$rotulo" = "$projeto" ] || return 1
    printf 'network %s\n' "$id"
  done
  for id in $volumes; do
    printf '%s\n' "$id" | grep -Eq '^[a-zA-Z0-9][a-zA-Z0-9_.-]+$' || return 1
    rotulo=$(docker volume inspect --format '{{index .Labels "com.supabase.cli.project"}}' "$id") || return 1
    [ "$rotulo" = "$projeto" ] || return 1
    printf 'volume %s\n' "$id"
  done
}

remover_recursos() {
  # Só remover depois de validar todos os rótulos e persistir os IDs em recibo privado.
  inventariar_projeto > "$recibo/recursos-lote-baixa" || return 1
  if [ ! -f "$recibo/recursos-na-baixa" ]; then : > "$recibo/recursos-na-baixa" || return 1; fi
  LC_ALL=C sort -u "$recibo/recursos-na-baixa" "$recibo/recursos-lote-baixa" > "$recibo/recursos-na-baixa.tmp" || return 1
  mv -T -- "$recibo/recursos-na-baixa.tmp" "$recibo/recursos-na-baixa" || return 1
  while IFS=' ' read -r tipo id; do
    case "$tipo" in
      container) set -- container rm --force "$id" ;;
      network|volume) set -- "$tipo" rm "$id" ;;
      *) return 75 ;;
    esac
    FFCM_AGENDA_BAIXA=1 FFCM_PILHA_PROJETO="$projeto" FFCM_PILHA_DIR="$temporario/pilha" docker "$@" || return 1
  done < "$recibo/recursos-lote-baixa"
}

conferir_recursos_devolvidos() {
  atuais=$(inventariar_projeto) || return 1
  [ -z "$atuais" ] || return 1
  ids_atuais=$(docker container ls --all --no-trunc --quiet) || return 1
  redes_atuais=$(docker network ls --no-trunc --quiet) || return 1
  volumes_atuais=$(docker volume ls --quiet) || return 1
  for pedido in "$recibo"/docker-*.concluido; do
    [ -e "$pedido" ] || break
    "$FFCM_AGENDA_NODE" "$dir/agenda-reentrega-docker.mjs" --recursos-criados > "$recibo/recursos-pedidos" || return 1
    break
  done
  for registro in "$recibo/recursos-na-baixa" "$recibo/recursos-apos-subida" "$recibo/recursos-pedidos"; do
    [ -f "$registro" ] || continue
    while IFS=' ' read -r tipo id; do
      case "$tipo" in
        container) existentes=$ids_atuais ;;
        network) existentes=$redes_atuais ;;
        volume) existentes=$volumes_atuais ;;
        *) return 1 ;;
      esac
      if printf '%s\n' "$existentes" | grep -Fxq -- "$id"; then
        return 1
      fi
    done < "$registro" || return 1
  done
}
