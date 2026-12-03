import { criarRotaContextoCuidado } from '../../../netlify/functions/_shared/rota-documento-paciente.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7), lote 5. A rota é a mesma que a função Netlify monta, com a
 * fotografia do isolate no lugar de `process.env` e a conexão por operação ao Supavisor (D8) no
 * lugar do pool: composição importada, não copiada (D3). */

export const nome = 'contexto-cuidado';
export const caminhos = ['/api/pacientes/:paciente_id/contexto-cuidado'] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaContextoCuidado(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge(
  { nome, caminhos, atender: (request) => rota(request) },
  fonte,
);

Deno.serve(atender);
