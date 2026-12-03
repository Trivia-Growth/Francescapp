import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaAvisos } from './_shared/rota-avisos.ts';

export const config = {
  path: ['/api/avisos', '/api/avisos/leitura', '/api/avisos/disponibilidade'],
};

export default criarRotaAvisos(process.env, configurarDependenciasNativas);
