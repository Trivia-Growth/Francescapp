import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaRealizacaoCompromisso } from './_shared/rota-realizacao-compromisso.ts';

export default criarRotaRealizacaoCompromisso(process.env, configurarDependenciasNativas);
