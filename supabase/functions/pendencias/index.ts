import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/pendencias.ts`. */

export const nome = 'pendencias';
export const caminhos = [
  '/api/pacientes/:paciente_id/pendencias',
  '/api/pacientes/:paciente_id/pendencias/acordo',
  '/api/pacientes/:paciente_id/pendencias/tratativa',
  '/api/pendencias/disponibilidade',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
