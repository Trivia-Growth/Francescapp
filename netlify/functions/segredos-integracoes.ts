import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaSegredosIntegracoes } from './_shared/rota-segredos-integracoes.ts';

export default criarRotaSegredosIntegracoes(process.env, configurarDependenciasNativas);
