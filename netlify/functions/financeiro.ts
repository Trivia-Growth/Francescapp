import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaFinanceiro } from './_shared/rota-financeiro.ts';

export default criarRotaFinanceiro(process.env, configurarDependenciasNativas);
