import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaTurnoExecucao } from './_shared/rota-turno-execucao.ts';

export default criarRotaTurnoExecucao(process.env, configurarDependenciasNativas);
