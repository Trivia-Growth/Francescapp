import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaConversaoDiarioTarefa } from './_shared/rota-conversao-diario-tarefa.ts';

export const config = { path: '/api/pacientes/:paciente_id/diario/:origem_id/conversao-tarefa' };

export default criarRotaConversaoDiarioTarefa(process.env, configurarDependenciasNativas);
