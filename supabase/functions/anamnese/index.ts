import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/anamnese.ts`. */

export const nome = 'anamnese';
export const caminhos = [
  '/api/pacientes/:paciente_id/anamnese',
  '/api/pacientes/:paciente_id/anamnese/historico',
  '/api/anamnese/historico/disponibilidade',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
