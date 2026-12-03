import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaAcessos } from './_shared/rota-acessos.ts';

export const config = { path: ['/api/acessos', '/api/acessos/operacoes/:id'] };

export default criarRotaAcessos(process.env, configurarDependenciasNativas);
