import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaEstadoEmocional } from './_shared/rota-estado-emocional.ts';

export default criarRotaEstadoEmocional(process.env, configurarDependenciasNativas);
