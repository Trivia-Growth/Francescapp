import { de, negativosDeIdentidade } from './plano-comum.ts';
import type { Lote } from './tipos.ts';

const caminho = '/api/admin/aprovador-plano';

/** Lote 3, função `aprovador-plano` (administração do plano). Fixture em `plano.sql`. */
export const lote: Lote = {
  funcao: 'aprovador-plano',
  modulo: 'netlify/functions/aprovador-plano.ts',
  casos: {
    vigente: [
      de(1, 'administrador lista', caminho, 200),
      de(2, 'profissional não é administrador', caminho, 403),
      de(6, 'família não é administradora', caminho, 403),
      de(1, 'consulta na URL', `${caminho}?x=1`, 404),
      de(1, 'gravar sem corpo', caminho, 422, { metodo: 'POST' }),
      de(1, 'método não previsto', caminho, 404, { metodo: 'DELETE' }),
      ...negativosDeIdentidade(caminho),
    ],
    desligada: [de(1, 'interruptor desligado', caminho, 503)],
  },
};
