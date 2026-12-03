import { criarRotaEdicaoPaciente } from './_shared/rota-edicao-paciente.ts';

export const config = {
  excludedPath: ['/api/pacientes/resumo', '/api/pacientes/casos'],
  path: [
    '/api/pacientes/:paciente_id',
    '/api/pacientes/edicao/disponibilidade',
    '/api/pacientes/edicao/reserva/consultar',
    '/api/pacientes/edicao/reserva',
    '/api/pacientes/edicao/reserva/encerrar',
    '/api/pacientes/edicao/reserva/reconhecer',
  ],
};

export default criarRotaEdicaoPaciente(process.env);
