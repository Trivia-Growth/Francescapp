import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaFichaPlantao } from './_shared/rota-ficha-plantao.ts';

export default criarRotaFichaPlantao(process.env, configurarDependenciasNativas);
