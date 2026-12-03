import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaAcessos } from './_shared/rota-acessos.ts';

export default criarRotaAcessos(process.env, configurarDependenciasNativas);
