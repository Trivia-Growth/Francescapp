import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de domínio (D7). Transporte migra, regra não (D3): a composição continua
 * sendo a mesma `criarEntradaConfiguracaoSistemaNativa` de `netlify/functions/_shared`,
 * importada, nunca copiada. A única diferença em relação a `netlify/functions/
 * configuracao-sistema.ts` é de onde vem o ambiente: `process.env` no processo Node, a
 * fotografia do isolate aqui. Ordem dos gates, códigos e cabeçalhos são literais. */

export const nome = 'configuracao-sistema';
export const caminhos = ['/api/admin/configuracao-sistema'] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
