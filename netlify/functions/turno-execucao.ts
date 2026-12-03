import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaTurnoExecucao } from './_shared/rota-turno-execucao.ts';

export const config = {
  path: [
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
    // O wildcard mantém a resposta legada para sufixos que a composição recusa.
    '/api/pacientes/:paciente_id/execucao-turno/*',
  ],
};

export default criarRotaTurnoExecucao(process.env, configurarDependenciasNativas);
