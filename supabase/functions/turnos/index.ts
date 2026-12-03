import { criarRotaTurnos } from '../../../netlify/functions/_shared/rota-turnos.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'turnos';
export const caminhos = [
  '/api/pacientes/:paciente_id/turnos/abrir',
  '/api/pacientes/:paciente_id/turnos/encerrar',
  '/api/pacientes/:paciente_id/turnos/atual',
  '/api/pacientes/:paciente_id/turnos/ultimo',
  '/api/pacientes/:paciente_id/turnos/escala',
  '/api/pacientes/:paciente_id/turnos/escala/:escala_id',
  '/api/pacientes/:paciente_id/turnos/:turno_id/passagem',
  '/api/pacientes/:paciente_id/turnos/:turno_id/passagem/ciencia',
  '/api/pacientes/:paciente_id/turnos/:turno_id',
  '/api/turnos/barreira',
  '/api/turnos/barreira/reservar',
  '/api/turnos/barreira/encerrar',
  '/api/turnos/barreira/reconhecer',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaTurnos(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge({ nome, caminhos, atender: rota }, fonte);

const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
