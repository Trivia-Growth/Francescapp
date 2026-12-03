import { comando, id } from './lote4-comum.ts';
import type { Caso, Lote } from './tipos.ts';

/** Lote 4 — as três rotas do convite familiar. Hoje todas têm o gate fixo
 * `integracaoComprovada = false`: respondem `servico_indisponivel` antes de qualquer outra
 * coisa, com o interruptor de ambiente ligado ou não. A paridade prova que a Edge preserva esse
 * gate literal (nenhuma porta se abre por acidente). `LOTE4_CONVITE` escolhe a rota. */

const rotas = {
  'convites-familiares': {
    caminho: '/api/admin/convites-familiares',
    metodo: 'POST',
    corpo: { paciente_id: id(99) },
  },
  'cancelar-convite-familiar': {
    caminho: '/api/admin/convites-familiares/cancelamento',
    metodo: 'POST',
    corpo: { convite_id: id(97), tentativa_id: id(96) },
  },
  'consulta-convite-familiar': {
    caminho: `/api/admin/convites-familiares/consulta?convite=${id(97)}&tentativa=${id(96)}`,
    metodo: 'GET',
    corpo: undefined,
  },
} as const;
const funcao = (process.env.LOTE4_CONVITE ?? 'convites-familiares') as keyof typeof rotas;
const rota = rotas[funcao];
const caso = (nome: string, n: number | undefined, extra: Partial<Caso> = {}): Caso => ({
  nome,
  caminho: rota.caminho,
  metodo: rota.metodo,
  ...(n === undefined ? {} : { pessoa: n, cabecalhos: comando(n) }),
  ...(rota.corpo === undefined ? {} : { corpo: JSON.stringify(rota.corpo) }),
  esperado: 503,
  ...extra,
});

export const lote: Lote = {
  funcao,
  modulo: `netlify/functions/${funcao}.ts`,
  casos: {
    vigente: [
      caso('administrador', 1),
      caso('profissional', 2),
      caso('sem sessão', undefined),
      caso('método trocado', 1, {
        metodo: rota.metodo === 'GET' ? 'POST' : 'GET',
        corpo: undefined,
      }),
    ],
  },
};
