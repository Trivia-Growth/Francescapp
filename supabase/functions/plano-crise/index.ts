import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/plano-crise.ts`, inclusive a disponibilidade pública. */

export const nome = 'plano-crise';
export const caminhos = [
  '/api/pacientes/:paciente_id/plano-crise',
  '/api/pacientes/:paciente_id/plano-crise/aprovacao',
  '/api/plano-crise/disponibilidade',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
