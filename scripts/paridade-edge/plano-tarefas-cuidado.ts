import { de, inexistente, malformado, negativosDeIdentidade, paciente } from './plano-comum.ts';
import type { Lote } from './tipos.ts';

const base = `/api/pacientes/${paciente}/tarefas`;

/** Lote 3, função `tarefas-cuidado`. Fixture em `plano.sql`. */
export const lote: Lote = {
  funcao: 'tarefas-cuidado',
  modulo: 'netlify/functions/tarefas-cuidado.ts',
  casos: {
    vigente: [
      de(1, 'administrador não exerce tarefa do profissional', base, 403),
      de(2, 'profissional lê', base, 200),
      de(6, 'família vinculada sem permissão de tarefa', base, 403),
      de(7, 'família sem acesso (outro caso)', base, 403),
      de(1, 'paciente inexistente', `/api/pacientes/${inexistente}/tarefas`, 403),
      de(1, 'paciente malformado', `/api/pacientes/${malformado}/tarefas`, 422),
      de(1, 'criar sem corpo', base, 422, { metodo: 'POST' }),
      de(1, 'método não previsto', base, 404, { metodo: 'DELETE' }),
      de(2, 'disponibilidade', `${base}/disponibilidade`, 200),
      de(
        1,
        'disponibilidade de paciente malformado',
        `/api/pacientes/${malformado}/tarefas/disponibilidade`,
        422,
      ),
      ...negativosDeIdentidade(base),
      ...negativosDeIdentidade(`${base}/disponibilidade`),
    ],
    revogada: [de(2, 'profissional com acesso revogado', base, 403)],
    desligada: [de(1, 'interruptor desligado', base, 503)],
  },
};
