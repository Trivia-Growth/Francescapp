import { criarRotaPacientes } from './_shared/rota-pacientes.ts';

export const config = {
  path: [
    '/api/casos/:paciente_id/etapa/historico',
    '/api/carteira/etapas',
    '/api/carteira/distribuicao-etapas',
    '/api/pacientes/:paciente_id/vinculo',
    '/api/familiar/pacientes/:paciente_id/portal',
    '/api/familiar/pacientes/:paciente_id',
  ],
};

export default criarRotaPacientes(process.env);
