import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaSubstituicaoCaseManager } from './_shared/rota-substituicao-case-manager.ts';

export default criarRotaSubstituicaoCaseManager(process.env, configurarDependenciasNativas);
