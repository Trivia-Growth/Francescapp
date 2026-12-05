import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). */

export const nome = 'preautorizacoes-familiares';
export const caminhos = ['/api/admin/preautorizacoes-familiares'] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
