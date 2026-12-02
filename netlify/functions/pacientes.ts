import { criarRotaPacientes } from './_shared/rota-pacientes.ts';

export const config = {
  path: [
    '/api/pacientes',
    '/api/pacientes/resumo',
    '/api/pacientes/:paciente_id/vinculo',
    '/api/familiar/pacientes',
    '/api/familiar/pacientes/:paciente_id/portal',
    '/api/familiar/pacientes/*',
    '/api/cadastro/barreira',
    '/api/cadastro/barreira/reservar',
    '/api/cadastro/barreira/encerrar',
    '/api/cadastro/barreira/reconhecer',
  ],
};

export default criarRotaPacientes(process.env);
