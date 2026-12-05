import { criarRotaExportacoes } from './_shared/rota-exportacoes.ts';

export const config = {
  path: [
    '/api/pacientes/:paciente_id/exportacoes',
    '/api/pacientes/:paciente_id/exportacoes/entrega',
  ],
};

export default criarRotaExportacoes(process.env);
