import { comando, fase, id, pacienteDaExecucao, reservarNaBarreira } from './lote4-comum.ts';
import type { Lote } from './tipos.ts';

/** Lote 4 — `contato` (criação de contato do paciente, idempotente e reservada). Roda depois de
 * `lote4-pacientes.ts cadastro`. A reserva é preparada na barreira de contato (lote 2) só na
 * fase `criar`; o comando vai à Netlify e, idêntico, à Edge (6.2). */

const paciente = (await pacienteDaExecucao()) ?? id(99);
const geracao =
  fase === 'criar'
    ? await reservarNaBarreira('contato', 1, { reserva_id: id(5), paciente_id: paciente })
    : 1;
const criar = {
  entrada: { tipo: 'email', valor: 'contato.lote4@example.test' },
  reserva_id: id(5),
  geracao_reserva: geracao,
};
const caminho = `/api/pacientes/${paciente}/contatos`;

export const lote: Lote = {
  funcao: 'contato',
  modulo: 'netlify/functions/contato.ts',
  casos: {
    desligada: [
      {
        nome: 'criação desligada',
        caminho,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'contato'),
        corpo: JSON.stringify(criar),
        esperado: 503,
      },
    ],
    negativos: [
      { nome: 'GET não existe', caminho, pessoa: 1, esperado: 404 },
      {
        nome: 'sem chave de idempotência',
        caminho,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1),
        corpo: JSON.stringify(criar),
        esperado: 422,
      },
      {
        nome: 'profissional sem acesso',
        caminho,
        metodo: 'POST',
        pessoa: 2,
        cabecalhos: comando(2, 'contato_profissional'),
        corpo: JSON.stringify(criar),
        esperado: 403,
      },
      {
        nome: 'sessão encerrada',
        caminho,
        metodo: 'POST',
        pessoa: 4,
        cabecalhos: comando(4, 'contato_encerrada'),
        corpo: JSON.stringify(criar),
        esperado: 401,
      },
    ],
    criar: [
      {
        nome: 'criar contato (repetido na Edge com a mesma chave)',
        caminho,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'contato'),
        corpo: JSON.stringify(criar),
        esperado: 200,
      },
    ],
  },
};
