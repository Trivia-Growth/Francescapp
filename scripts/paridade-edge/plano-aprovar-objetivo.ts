import { de, negativosDeIdentidade } from './plano-comum.ts';
import type { Lote } from './tipos.ts';

const caminho = '/api/plano/aprovar-objetivo';

const pedido = {
  metodo: 'POST',
  corpo: JSON.stringify({ registro_id: '61000000-0000-4000-8000-000000000031' }),
  cabecalhos: {
    origin: 'http://localhost:5173',
    'content-type': 'application/json',
    'x-chave-idempotencia': 'fixture-aprovar-objetivo',
  },
};

/** Lote 3, função `aprovar-objetivo` (só POST). A aprovação repetida é idempotente. */
export const lote: Lote = {
  funcao: 'aprovar-objetivo',
  modulo: 'netlify/functions/aprovar-objetivo.ts',
  casos: {
    vigente: [
      de(1, 'aprovar sem corpo', caminho, 422, { metodo: 'POST' }),
      de(1, 'GET não previsto', caminho, 404),
      de(1, 'administrador aprova o objetivo', caminho, 200, pedido),
      de(2, 'profissional sem concessão de aprovador', caminho, 403, pedido),
      de(1, 'origem incompatível com o site', caminho, 422, {
        ...pedido,
        cabecalhos: { ...pedido.cabecalhos, origin: 'http://localhost:5174' },
      }),
      de(6, 'família não aprova objetivo', caminho, 403, pedido),
      ...negativosDeIdentidade(caminho, pedido),
    ],
    desligada: [de(1, 'interruptor desligado', caminho, 503, { metodo: 'POST' })],
  },
};
