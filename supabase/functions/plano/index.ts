import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/plano.ts`. */

export const nome = 'plano';
export const caminhos = [
  '/api/pacientes/:paciente_id/plano',
  '/api/pacientes/:paciente_id/plano/:objetivo_id',
  '/api/pacientes/:paciente_id/plano/:objetivo_id/historico',
  '/api/plano/reserva/consultar',
  '/api/plano/reserva',
  '/api/plano/reserva/encerrar',
  '/api/plano/reserva/reconhecer',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
