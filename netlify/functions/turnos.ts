import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaTurnos } from './_shared/rota-turnos.ts';

export default criarRotaTurnos(process.env, configurarDependenciasNativas);
