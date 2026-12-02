import { comando, fase, id, pacienteDaExecucao, reservarNaBarreira } from './lote4-comum.ts';
import { type Lote, pessoa } from './tipos.ts';

/** Lote 4 — `acesso-paciente` (concessão e revogação de acesso profissional). Roda depois de
 * `lote4-pacientes.ts cadastro`, sobre o paciente criado ali. A reserva é preparada na barreira
 * de acesso (rota do lote 2, chamada pela Netlify) só na fase que a usa; o comando em si vai à
 * Netlify e, idêntico, à Edge (repetição após resposta perdida, 6.2). */

const paciente = (await pacienteDaExecucao()) ?? id(99);
const acesso = id(3);
const motivo = 'Motivo fictício da prova de paridade';

let geracaoConcessao = 1;
let geracaoRevogacao = 1;
if (fase === 'conceder')
  geracaoConcessao = await reservarNaBarreira('acesso', 1, {
    acao: 'conceder',
    reserva_id: id(2),
    paciente_id: paciente,
  });
if (fase === 'revogar')
  geracaoRevogacao = await reservarNaBarreira('acesso', 1, {
    acao: 'revogar',
    reserva_id: id(4),
    paciente_id: paciente,
    acesso_id: acesso,
    versao_esperada: 1,
  });

const conceder = {
  entrada: { acesso_id: acesso, usuario_id: pessoa(9), motivo },
  reserva_id: id(2),
  geracao_reserva: geracaoConcessao,
};
const revogar = {
  entrada: { versao_esperada: 1, motivo },
  reserva_id: id(4),
  geracao_reserva: geracaoRevogacao,
};

export const lote: Lote = {
  funcao: 'acesso-paciente',
  modulo: 'netlify/functions/acesso-paciente.ts',
  casos: {
    desligada: [
      {
        nome: 'conceder desligado',
        caminho: `/api/pacientes/${paciente}/acessos`,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'x'),
        corpo: JSON.stringify(conceder),
        esperado: 503,
      },
    ],
    negativos: [
      {
        nome: 'GET não existe',
        caminho: `/api/pacientes/${paciente}/acessos`,
        pessoa: 1,
        esperado: 404,
      },
      {
        nome: 'sem chave de idempotência',
        caminho: `/api/pacientes/${paciente}/acessos`,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1),
        corpo: JSON.stringify(conceder),
        esperado: 422,
      },
      {
        nome: 'paciente malformado',
        caminho: '/api/pacientes/nao-e-uuid/acessos',
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'malformado'),
        corpo: JSON.stringify(conceder),
        esperado: 422,
      },
      {
        nome: 'profissional não concede',
        caminho: `/api/pacientes/${paciente}/acessos`,
        metodo: 'POST',
        pessoa: 2,
        cabecalhos: comando(2, 'profissional'),
        corpo: JSON.stringify(conceder),
        esperado: 403,
      },
      {
        nome: 'sessão encerrada não concede',
        caminho: `/api/pacientes/${paciente}/acessos`,
        metodo: 'POST',
        pessoa: 4,
        cabecalhos: comando(4, 'encerrada'),
        corpo: JSON.stringify(conceder),
        esperado: 401,
      },
      {
        nome: 'sem reserva não concede',
        caminho: `/api/pacientes/${paciente}/acessos`,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'sem_reserva'),
        corpo: JSON.stringify({ ...conceder, reserva_id: id(8) }),
        esperado: 409,
      },
    ],
    conceder: [
      {
        nome: 'conceder (repetido na Edge com a mesma chave)',
        caminho: `/api/pacientes/${paciente}/acessos`,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'concessao'),
        corpo: JSON.stringify(conceder),
        esperado: 200,
      },
    ],
    revogar: [
      {
        nome: 'revogar (repetido na Edge com a mesma chave)',
        caminho: `/api/pacientes/${paciente}/acessos/${acesso}/revogar`,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'revogacao'),
        corpo: JSON.stringify(revogar),
        esperado: 200,
      },
    ],
  },
};
