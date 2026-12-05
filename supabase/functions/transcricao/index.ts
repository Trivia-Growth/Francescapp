import { criarRotaTranscricao } from '../../../netlify/functions/_shared/rota-transcricao.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';

/** Edge Function de domínio (D7), lote 6. A rota é a mesma que a função Netlify monta, com a
 * fotografia do isolate no lugar de `process.env` e a conexão por operação ao Supavisor (D8) no lugar do pool: composição importada, não copiada (D3). */

export const nome = 'transcricao';
export const caminhos = [
  '/api/pacientes/:paciente_id/transcricoes',
  '/api/pacientes/:paciente_id/transcricoes/:audio_id',
  '/api/transcricao/disponibilidade',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaTranscricao(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge(
  {
    nome,
    caminhos,
    atender: (request) => rota(request),
  },
  fonte,
);

// A pilha de paridade pode usar uma porta própria no loopback (`pilha-edge-local.sh servir`).
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
