import { criarRotaPacientes } from './_shared/rota-pacientes.ts';

export const config = {
  path: ['/api/familiar/pacientes/:paciente_id'],
};

export default criarRotaPacientes(process.env);
