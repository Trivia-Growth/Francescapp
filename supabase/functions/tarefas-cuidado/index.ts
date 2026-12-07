import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/tarefas-cuidado.ts`. */

export const nome = 'tarefas-cuidado';
export const caminhos = [
  '/api/pacientes/:paciente_id/tarefas',
  '/api/pacientes/:paciente_id/tarefas/disponibilidade',
  '/api/pacientes/:paciente_id/tarefas/responsaveis',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
