import { caminhosEtapasCaso } from '../../packages/contracts/src/etapas-caso.ts';
import { criarRotaPacientes } from './_shared/rota-pacientes.ts';

export const config = {
  path: [
    '/api/pacientes',
    '/api/pacientes/resumo',
    ...Object.values(caminhosEtapasCaso),
    '/api/pacientes/:paciente_id/vinculo',
    '/api/familiar/pacientes',
    '/api/familiar/pacientes/*',
    '/api/cadastro/barreira',
    '/api/cadastro/barreira/reservar',
    '/api/cadastro/barreira/encerrar',
    '/api/cadastro/barreira/reconhecer',
  ],
};

export default criarRotaPacientes(process.env);
