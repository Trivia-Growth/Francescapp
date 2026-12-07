import { expect, it } from 'vitest';
import { decifrarPacote } from '../api/relatorio-mensal.ts';

/** Item 35, defeito A3 (caderno v2, CM-08): a IA escreveu "No dia 5 de dezembro" para um
 * atendimento de 04/12 registrado em 05/12. A data do item enviado à IA é a do atendimento
 * (conteúdo decifrado), não a do registro. Dados fictícios; a cifra é um dublê. */
const id = '11111111-1111-4111-8111-111111111111';
const envelope = {
  formato: 1 as const,
  key_id: 'teste',
  nonce: 'bm9uY2U',
  ciphertext: 'Y2lmcmE',
  tag: 'dGFn',
};

it('evolução registrada no dia seguinte leva à IA a data do atendimento', async () => {
  const itens = await decifrarPacote(
    id,
    {
      competencia: '2026-12-01',
      evolucoes: [
        {
          diario_registro_id: id,
          registro_id: id,
          versao: 1,
          // 05/12 09:30 em São Paulo: o dia do registro.
          instante: '2026-12-05T12:30:00Z',
          conteudo: envelope,
        },
      ],
      turnos: [],
      objetivos: [],
      publicacoes: [],
    },
    {
      decifrar: async () =>
        JSON.stringify({
          data: '2026-12-04',
          area: 'Comunicação',
          atividade: 'Sessão fictícia com cartões de rotina.',
        }),
    },
  );
  expect(itens).toEqual([
    {
      tipo: 'evolucao',
      data: '2026-12-04',
      texto: 'Comunicação: Sessão fictícia com cartões de rotina.',
    },
  ]);
});
