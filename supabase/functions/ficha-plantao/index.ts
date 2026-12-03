import { criarRotaFichaPlantao } from '../../../netlify/functions/_shared/rota-ficha-plantao.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'ficha-plantao';
export const caminhos = [
  '/api/pacientes/:paciente_id/ficha-plantao',
  '/api/pacientes/:paciente_id/ficha-plantao/pendencias',
  '/api/pacientes/:paciente_id/ficha-plantao/pendencias/resolucao',
  '/api/pacientes/:paciente_id/turnos/:turno_id/ficha-plantao',
  '/api/pacientes/:paciente_id/turnos/:turno_id/ficha-plantao/rascunho',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaFichaPlantao(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge({ nome, caminhos, atender: rota }, fonte);

const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
