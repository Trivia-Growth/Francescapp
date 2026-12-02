import { criarRotaAcessoPaciente } from './_shared/rota-acesso-paciente.ts';

export const config = {
  path: [
    '/api/pacientes/:paciente_id/acessos',
    '/api/pacientes/:paciente_id/acessos/:acesso_id/revogar',
  ],
};

export default criarRotaAcessoPaciente(process.env);
