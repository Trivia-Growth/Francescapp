import { criarRotaCancelarConviteFamiliar } from '../../../netlify/functions/_shared/rota-cancelar-convite-familiar.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';

/** Edge Function de domínio (D7), lote 4. A rota é a mesma que a função Netlify monta, com a
 * fotografia do isolate no lugar de `process.env`: composição importada, não copiada (D3). */

export const nome = 'cancelar-convite-familiar';
export const caminhos = ['/api/admin/convites-familiares/cancelamento'] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaCancelarConviteFamiliar(fonte);

export const atender = criarFuncaoEdge(
  {
    nome,
    caminhos,
    atender: (request) => rota(request),
  },
  fonte,
);

Deno.serve(atender);
