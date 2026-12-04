import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/orientacao.ts`, inclusive a disponibilidade pública. */

export const nome = 'orientacao';
export const caminhos = [
  '/api/pacientes/:paciente_id/orientacoes',
  '/api/orientacoes/disponibilidade',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
