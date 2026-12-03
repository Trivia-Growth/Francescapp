import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaRealizacaoCompromisso } from './_shared/rota-realizacao-compromisso.ts';

export const config = {
  path: [
    '/api/agenda/realizacao',
    '/api/agenda/realizacao/consulta',
    '/api/agenda/realizacao/disponibilidade',
  ],
};

export default criarRotaRealizacaoCompromisso(process.env, configurarDependenciasNativas);
