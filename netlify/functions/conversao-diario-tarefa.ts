import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaConversaoDiarioTarefa } from './_shared/rota-conversao-diario-tarefa.ts';

export default criarRotaConversaoDiarioTarefa(process.env, configurarDependenciasNativas);
