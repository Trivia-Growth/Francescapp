import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/linha-tempo.ts`, cujo interruptor fixo está LIGADO
 * desde 13/11/2026 (FR-007): o interruptor real é `ffcm.linha_tempo.ativa`. */

export const nome = 'linha-tempo';
export const caminhos = ['/api/pacientes/:paciente_id/linha-tempo'] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
