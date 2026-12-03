import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaEstadoEmocional } from './_shared/rota-estado-emocional.ts';

export const config = { path: '/api/admin/estado-emocional' };

export default criarRotaEstadoEmocional(process.env, configurarDependenciasNativas);
