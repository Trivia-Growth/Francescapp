import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaAvisos } from './_shared/rota-avisos.ts';

export default criarRotaAvisos(process.env, configurarDependenciasNativas);
