import { criarRotaTurnoExecucao } from '../../../netlify/functions/_shared/rota-turno-execucao.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'turno-execucao';
export const caminhos = [
  '/api/pacientes/:paciente_id/execucao-turno',
  '/api/pacientes/:paciente_id/execucao-turno/anexos',
  '/api/pacientes/:paciente_id/execucao-turno/anexos/:anexo_id',
  '/api/pacientes/:paciente_id/execucao-turno/catalogo',
  '/api/pacientes/:paciente_id/execucao-turno/consentimento',
  '/api/pacientes/:paciente_id/execucao-turno/familiares',
  '/api/pacientes/:paciente_id/execucao-turno/fundamento',
  '/api/pacientes/:paciente_id/execucao-turno/localizacao',
  '/api/pacientes/:paciente_id/execucao-turno/localizacao/pdf',
  '/api/pacientes/:paciente_id/execucao-turno/medicacao/concessoes',
  '/api/pacientes/:paciente_id/execucao-turno/medicacao/prescricoes-vigentes',
  '/api/pacientes/:paciente_id/execucao-turno/ocorrencia/converter',
  '/api/pacientes/:paciente_id/execucao-turno/pdf',
  '/api/pacientes/:paciente_id/execucao-turno/reconciliar',
  '/api/pacientes/:paciente_id/execucao-turno/reconhecer',
  '/api/pacientes/:paciente_id/execucao-turno/relatorio',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaTurnoExecucao(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge({ nome, caminhos, atender: rota }, fonte);

const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
