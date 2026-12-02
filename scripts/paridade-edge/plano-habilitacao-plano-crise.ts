import { de, negativosDeIdentidade } from './plano-comum.ts';
import type { Lote } from './tipos.ts';

const caminho = '/api/admin/habilitacao-plano-crise';

/** Lote 3, função `habilitacao-plano-crise` (administração do plano). Fixture em `plano.sql`. */
export const lote: Lote = {
  funcao: 'habilitacao-plano-crise',
  modulo: 'netlify/functions/habilitacao-plano-crise.ts',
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
