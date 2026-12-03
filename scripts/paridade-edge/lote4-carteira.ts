/** Conta quantas vezes o paciente da execução aparece na carteira da pessoa N, lida nas DUAS
 * plataformas (Netlify em processo, Edge por HTTP assinado com a chave da regra). Imprime
 * `<netlify> <edge>`. É a prova de conteúdo de 6.3: com o acesso, 1 1; logo após a revogação, 0 0.
 * Uso: node --experimental-strip-types scripts/paridade-edge/lote4-carteira.ts <n> [reserva] */

import {
  chamarEdge,
  chamarNetlify,
  id,
  pacienteDaExecucao,
  type Resposta,
  valor,
} from './lote4-comum.ts';
import { sessao } from './tipos.ts';

const n = Number(process.argv[2]);
const reserva = process.argv[3];
const paciente =
  (reserva
    ? await valor('select paciente_id from operacao.reserva_cadastro where id = $1', [
        id(Number(reserva)),
      ])
    : await pacienteDaExecucao()) ?? '';
const pedido = { caminho: '/api/pacientes', pessoa: n, cabecalhos: { 'x-sessao': sessao(n) } };
const contar = (r: Resposta) =>
  r.status !== 200
    ? `status${r.status}`
    : (r.corpo as { dados: { itens: { id: string }[] } }).dados.itens.filter(
        (i) => i.id === paciente,
      ).length;
console.log(
  `${contar(await chamarNetlify('pacientes', pedido))} ${contar(await chamarEdge('pacientes', pedido))}`,
);
process.exit(0);
