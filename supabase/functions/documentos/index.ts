import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/documentos.ts` (FR-029 a FR-031). O padrão de
 * ambiente é fixo em desligado, como lá: só o banco liga `ffcm.documentos.ativo`. */

export const nome = 'documentos';
export const caminhos = [
  '/api/pacientes/:paciente_id/documentos',
  '/api/pacientes/:paciente_id/documentos/:documento_id/arquivo',
  '/api/documentos/disponibilidade',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
