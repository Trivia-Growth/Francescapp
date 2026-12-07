import { expect, it } from 'vitest';
import {
  compilarRelatorio,
  type ItemPublicavel,
  montarMensagens,
} from '../../../netlify/functions/_shared/relatorio-mensal-redacao.ts';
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
      registrado: '2026-12-05',
      texto: 'Comunicação: Sessão fictícia com cartões de rotina.',
    },
  ]);
});

it('atendimento do mês anterior registrado no mês entra neste mês com a própria data', () => {
  const itens: ItemPublicavel[] = [
    { tipo: 'evolucao', data: '2026-11-30', registrado: '2026-12-01', texto: 'atrasado' },
    { tipo: 'evolucao', data: '2026-12-31', registrado: '2027-01-02', texto: 'do-mes-seguinte' },
  ];
  const compilado = compilarRelatorio('2026-12-01', itens);
  const [, usuario] = montarMensagens('2026-12-01', itens);
  expect(compilado).toContain('30/11');
  expect(compilado).toContain('atrasado');
  expect(compilado).not.toContain('do-mes-seguinte');
  expect(usuario?.content).toContain('- 2026-11-30 |');
  expect(usuario?.content).not.toContain('do-mes-seguinte');
});
