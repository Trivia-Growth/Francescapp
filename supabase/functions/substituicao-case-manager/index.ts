import { criarRotaSubstituicaoCaseManager } from '../../../netlify/functions/_shared/rota-substituicao-case-manager.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'substituicao-case-manager';
export const caminhos = [
  '/api/pacientes/substituicao-case-manager/disponibilidade',
  '/api/pacientes/:paciente_id/substituicao-case-manager',
  '/api/pacientes/:paciente_id/substituicao-case-manager/encerramento',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaSubstituicaoCaseManager(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge({ nome, caminhos, atender: rota }, fonte);

const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
