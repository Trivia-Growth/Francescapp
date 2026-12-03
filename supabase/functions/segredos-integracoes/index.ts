import { criarRotaSegredosIntegracoes } from '../../../netlify/functions/_shared/rota-segredos-integracoes.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'segredos-integracoes';
export const caminhos = ['/api/admin/segredos-integracoes'] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaSegredosIntegracoes(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge({ nome, caminhos, atender: rota }, fonte);

const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
