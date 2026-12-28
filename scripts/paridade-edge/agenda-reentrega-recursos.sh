# Carregado somente pelo adaptador da Agenda. O projeto e o workdir vêm do registro da posse.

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
  inventariar_projeto > "$recibo/recursos-na-baixa.tmp" || return 1
  mv -T -- "$recibo/recursos-na-baixa.tmp" "$recibo/recursos-na-baixa" || return 1
  while IFS=' ' read -r tipo id; do
    case "$tipo" in
      container) docker container rm --force "$id" ;;
      network) docker network rm "$id" ;;
      volume) docker volume rm "$id" ;;
      *) return 75 ;;
    esac || return 1
  done < "$recibo/recursos-na-baixa"
}

conferir_recursos_devolvidos() {
  atuais=$(inventariar_projeto) || return 1
  [ -z "$atuais" ] || return 1
  ids_atuais=$(docker container ls --all --no-trunc --quiet) || return 1
  for registro in "$recibo/recursos-na-baixa" "$recibo/recursos-apos-subida"; do
    [ -f "$registro" ] || continue
    while IFS=' ' read -r tipo id; do
      if [ "$tipo" = container ] && printf '%s\n' "$ids_atuais" | grep -Fxq -- "$id"; then
        return 1
      fi
    done < "$registro" || return 1
  done
}
