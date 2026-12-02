import { de, inexistente, malformado, negativosDeIdentidade, paciente } from './plano-comum.ts';
import type { Lote } from './tipos.ts';

const base = `/api/pacientes/${paciente}/encaminhamentos`;
const disponibilidade = '/api/encaminhamentos/disponibilidade';

/** Lote 3, função `encaminhamento`. Fixture em `plano.sql`. */
export const lote: Lote = {
  funcao: 'encaminhamento',
  modulo: 'netlify/functions/encaminhamento.ts',
  casos: {
    vigente: [
      de(1, 'administrador lê', base, 200),
      de(2, 'profissional lê', base, 200),
      de(6, 'família com acesso', base, 200),
      de(7, 'família sem acesso (outro caso)', base, 403),
      de(1, 'paciente inexistente', `/api/pacientes/${inexistente}/encaminhamentos`, 403),
      de(1, 'paciente malformado', `/api/pacientes/${malformado}/encaminhamentos`, 422),
      de(1, 'gravar sem corpo', base, 422, { metodo: 'POST' }),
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
