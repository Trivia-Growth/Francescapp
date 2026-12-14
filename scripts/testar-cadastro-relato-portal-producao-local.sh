#!/bin/sh
# [TESTE] Executar somente em janela, contra a referência descartável, sem dados reais.
set -eu
cd "$(dirname "$0")/.."
modo=${1:-todas}
case "$modo:$#" in
  todas:0 | todas:1 | positivo:1 | rollback:1) ;;
  *) echo "uso: $0 [todas|positivo|rollback]" >&2; exit 64 ;;
esac

maxima=$(cat supabase/referencia/producao/versao-maxima.txt)
imagem=${IMAGEM:-public.ecr.aws/supabase/postgres:17.12.0.002}
# Na CI a imagem ainda não está no runner; o docker run do ensaio também a baixaria.
docker image inspect "$imagem" >/dev/null 2>&1 || docker pull -q "$imagem" >/dev/null ||
  { echo 'CADASTRO_RELATO_PORTAL_IMAGEM_LOCAL_AUSENTE' >&2; exit 69; }

rodar() {
  fase=$1
  shift
  alvo=0
  for arquivo in supabase/migrations/*.sql; do
    nome=${arquivo##*/}
    versao=${nome%%_*}
    [ "$versao" -gt "$maxima" ] || continue
    if [ "$versao" = 20261219700000 ]; then
      alvo=1
      set -- "$@" supabase/tests/cadastro_relato_portal_bancada.sql
      if [ "$fase" = rollback ]; then
        set -- "$@" supabase/tests/cadastro_relato_portal_rollback.sql
        break
      fi
      set -- "$@" supabase/tests/cadastro_relato_portal_aplicacao.sql
    else
      set -- "$@" "$arquivo"
    fi
  done
  [ "$alvo" = 1 ] || { echo 'CADASTRO_RELATO_PORTAL_MIGRATION_PENDENTE_AUSENTE' >&2; exit 1; }
  if [ "$fase" = positivo ]; then
    set -- "$@" supabase/tests/cadastro_relato_portal_autorizacao.sql \
      supabase/tests/cadastro_relato_portal_concorrencia.sql
    marcas='CATALOGO AUTORIZACAO GERENCIADA RETENCAO CONCORRENCIA'
  else
    marcas=ROLLBACK
  fi
  inicio=$(date +%s)
  resultado=$(CONTEINER=ffcm-ensaio-crp-$fase-$$ MANTER=0 PAPEL_ENSAIO=postgres IMAGEM="$imagem" \
    scripts/local/guarda-local.sh bash scripts/ensaiar-esquema-producao-local.sh \
    ensaiar supabase/referencia/producao "$@" 2>&1) || {
      codigo=$?
      printf '%s\n' "$resultado" >&2
      exit "$codigo"
    }
  for marca in $marcas; do
    prova="CADASTRO_RELATO_PORTAL_${marca}_OK"
    printf '%s\n' "$resultado" | grep -Eq "NOTICE:[[:space:]]+$prova$" ||
      { echo "MARCA_AUSENTE: $prova" >&2; exit 1; }
    printf '%s\n' "$prova"
  done
  printf 'Cadastro e relato %s concluído em %ss.\n' "$fase" "$(( $(date +%s) - inicio ))"
}

case "$modo" in
  todas) rodar positivo; rodar rollback ;;
  *) rodar "$modo" ;;
esac
