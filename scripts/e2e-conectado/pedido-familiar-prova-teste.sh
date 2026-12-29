#!/usr/bin/env bash
# Só produtores inertes. O adaptador, quando importado, não invoca pnpm.
set -eu
umask 077
source scripts/e2e-conectado/pedido-familiar-prova.sh
pasta=$(mktemp -d)
trap 'rm -rf -- "$pasta"' EXIT

ruido() {
  printf '%s\n' 'https://localhost/exemplo' 'teste@example.invalid' '{"sessao":"ficticia"}' \
    PEDIDO_390_RECUSA_ANTES_DESCONHECIDO PEDIDO_999_RECUSA_OK 'PEDIDO_390_RECUSA_OK lixo'
  echo PEDIDO_390_RECUSA_FALHOU_EMAIL >&2
}
sucesso() {
  ruido
  printf 'PEDIDO_0_%s_OK\n' FIXTURE SESSOES CHROMIUM HABILITAR
  for tela in 390 1440; do
    printf "PEDIDO_${tela}_%s_OK\n" DESLIGADO RECUSA RECIBOS_PRIVADOS ALCADAS SUBSTITUTO SEM_VINCULO \
      APROVACAO_CM COPIA_LOCAL ACEITE_UNICO TETO_AUTOR TETO_CASO VAGA_SEQUENCIAL ISOLAMENTO
  done
  echo PEDIDO_0_ENCERRAR_OK
  sleep 0.05
  printf PEDIDO_PORTAL_LINK_CONECTADO_OK
}
falha() {
  ruido
  printf '%s\n' PEDIDO_390_RECUSA_ANTES_FOCO PEDIDO_390_RECUSA_FALHOU_FOCO \
    PEDIDO_0_INFRA_FALHOU_RUNNER PEDIDO_PORTAL_LINK_CONECTADO_OK
  return 23
}
incompleto() { echo PEDIDO_390_RECUSA_OK; echo PEDIDO_PORTAL_LINK_CONECTADO_OK; }
apos_sucesso() { sucesso; return 17; }
sem_final() { echo PEDIDO_0_FIXTURE_OK; }
falso_sucesso() { falha || true; }

verificar() {
  local produtor=$1 esperado=$2 coleta=$3 final=$4 codigo=0
  prova_pedido_117 "$pasta" "$produtor" >"$pasta/resumo" 2>"$pasta/erro" || codigo=$?
  [[ $codigo == "$final" && ! -s "$pasta/erro" ]]
  grep -Fxq "runner=$esperado coletor=$coleta resultado=$final" "$pasta/saidas"
  cmp "$pasta/resumo" "$pasta/saidas"
  echo "OK $produtor runner=$esperado coletor=$coleta resultado=$final"
}
# Eventos de transporte somente. Nenhum corpo, login ou papel simulado.
eventos_cm() {
  node --input-type=module <<'JS'
import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { observarAberturaCm } from './scripts/e2e-conectado/pedido-familiar-abertura.mjs';
const page = new EventEmitter();
const origem = 'http://localhost';
const fila = '/api/pacientes/ficticio/pedidos-acesso';
const monitor = observarAberturaCm(page, {
  origem, caso:'ficticio', fila,
  registrar: (codigo) => console.log(`PEDIDO_390_ALCADAS_EVENTO_${codigo}`),
});
const req = (path, method='GET') => ({ url: () => origem + path, method: () => method });
const res = (request,status) => ({request:()=>request,status:()=>status});
page.emit('request',req(fila,'POST'));
page.emit('request',req(fila.replace('ficticio','outro')));
page.emit('request',req(fila+'?invalido=1'));
assert.equal(monitor.emitiu(),false);
page.emit('response',res(req('/api/meus-casos?paciente_id=outro'),503));
assert.equal(monitor.resposta('PAPEL'),undefined);
console.log('PEDIDO_390_ALCADAS_ANTES_NAVEGAR_CM');
const solicitacao = req(fila);
page.emit('request',solicitacao);
const retorno = res(solicitacao,503);
page.emit('response',retorno);
console.log('PEDIDO_390_ALCADAS_ANTES_SECAO_CM');
assert.equal(monitor.emitiu(),true);
assert.equal(monitor.resposta('FILA'),retorno);
monitor.fechar();
assert.equal(page.listenerCount('request')+page.listenerCount('response'),0);
console.log('PEDIDO_390_ALCADAS_EVENTO_FILA_900');
console.log('PEDIDO_390_ALCADAS_FALHOU_STATUS_FILA');
JS
}
verificar eventos_cm 0 0 65
printf '%s\n' PEDIDO_390_ALCADAS_ANTES_NAVEGAR_CM PEDIDO_390_ALCADAS_EVENTO_GET_FILA \
  PEDIDO_390_ALCADAS_EVENTO_FILA_503 PEDIDO_390_ALCADAS_ANTES_SECAO_CM \
  PEDIDO_390_ALCADAS_FALHOU_STATUS_FILA | cmp - "$pasta/marcas"
verificar sucesso 0 0 0
[[ $(wc -l <"$pasta/marcas") == 32 ]]
[[ $(tail -1 "$pasta/marcas") == PEDIDO_PORTAL_LINK_CONECTADO_OK ]]
verificar falha 23 0 23
printf '%s\n' PEDIDO_390_RECUSA_ANTES_FOCO PEDIDO_390_RECUSA_FALHOU_FOCO | cmp - "$pasta/marcas"
verificar ruido 0 74 74
[[ ! -s "$pasta/marcas" ]]
verificar incompleto 0 65 65
verificar apos_sucesso 17 0 17
verificar sem_final 0 0 65
verificar falso_sucesso 0 0 65
# Falha real de gravação do coletor, isolada no diretório deste teste.
rm "$pasta/marcas"
ln -s /dev/full "$pasta/marcas"
verificar sucesso 0 74 74
verificar falha 23 74 23
echo COLETA_INERTE_OK
