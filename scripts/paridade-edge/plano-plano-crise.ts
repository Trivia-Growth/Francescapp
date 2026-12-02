import { de, inexistente, malformado, negativosDeIdentidade, paciente } from './plano-comum.ts';
import type { Lote } from './tipos.ts';

const base = `/api/pacientes/${paciente}/plano-crise`;
const disponibilidade = '/api/plano-crise/disponibilidade';

/** Lote 3, função `plano-crise`. Fixture em `plano.sql`. */
export const lote: Lote = {
  funcao: 'plano-crise',
  modulo: 'netlify/functions/plano-crise.ts',
  casos: {
    vigente: [
      de(1, 'administrador lê', base, 200),
      de(2, 'profissional lê', base, 200),
      de(6, 'família vinculada sem permissão de crise', base, 403),
      de(7, 'família sem acesso (outro caso)', base, 403),
      de(1, 'paciente inexistente', `/api/pacientes/${inexistente}/plano-crise`, 403),
      de(1, 'paciente malformado', `/api/pacientes/${malformado}/plano-crise`, 422),
      de(1, 'método não previsto para gravação', base, 404, { metodo: 'POST' }),
      de(1, 'aprovação sem corpo', `${base}/aprovacao`, 422, { metodo: 'POST' }),
      de(
        1,
        'aprovação com paciente malformado',
        `/api/pacientes/${malformado}/plano-crise/aprovacao`,
        422,
        { metodo: 'POST' },
      ),
      de(1, 'método não previsto', base, 404, { metodo: 'DELETE' }),
      { nome: 'disponibilidade pública', caminho: disponibilidade, esperado: 200 },
      { nome: 'disponibilidade com consulta', caminho: `${disponibilidade}?x=1`, esperado: 503 },
      { nome: 'disponibilidade em POST', caminho: disponibilidade, metodo: 'POST', esperado: 503 },
      ...negativosDeIdentidade(base),
    ],
    revogada: [de(6, 'família com acesso revogado', base, 403)],
    desligada: [
      de(1, 'interruptor desligado', base, 503),
      { nome: 'disponibilidade desligada', caminho: disponibilidade, esperado: 200 },
    ],
  },
};
