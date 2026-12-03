import { criarRotaPacientes } from './_shared/rota-pacientes.ts';

export const config = {
  path: [
    '/api/pacientes',
    '/api/pacientes/resumo',
    '/api/casos/:paciente_id/etapa',
    '/api/casos/:paciente_id/etapa/historico',
    '/api/casos/:paciente_id/andamento',
    '/api/carteira/etapas',
    '/api/carteira/distribuicao-etapas',
    '/api/pacientes/:paciente_id/vinculo',
    '/api/familiar/pacientes',
    '/api/familiar/pacientes/:paciente_id/portal',
    '/api/familiar/pacientes/:paciente_id',
    '/api/cadastro/barreira',
    '/api/cadastro/barreira/reservar',
    '/api/cadastro/barreira/encerrar',
    '/api/cadastro/barreira/reconhecer',
    '/api/pacientes/casos',
  ],
};

export default criarRotaPacientes(process.env);
