import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/encaminhamento.ts`, inclusive a disponibilidade pública. */

export const nome = 'encaminhamento';
export const caminhos = [
  '/api/pacientes/:paciente_id/encaminhamentos',
  '/api/encaminhamentos/disponibilidade',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
