import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/habilitacao-plano-crise.ts`. */

export const nome = 'habilitacao-plano-crise';
export const caminhos = ['/api/admin/habilitacao-plano-crise'] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
