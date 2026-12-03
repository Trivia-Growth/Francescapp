import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaTurnos } from './_shared/rota-turnos.ts';

export const config = {
  path: [
    '/api/pacientes/:paciente_id/turnos/abrir',
    '/api/pacientes/:paciente_id/turnos/encerrar',
    '/api/pacientes/:paciente_id/turnos/atual',
    '/api/pacientes/:paciente_id/turnos/ultimo',
    '/api/pacientes/:paciente_id/turnos/escala',
    '/api/pacientes/:paciente_id/turnos/escala/:escala_id',
    '/api/pacientes/:paciente_id/turnos/:turno_id/passagem',
    '/api/pacientes/:paciente_id/turnos/:turno_id/passagem/ciencia',
    '/api/pacientes/:paciente_id/turnos/:turno_id',
    '/api/turnos/barreira',
    '/api/turnos/barreira/reservar',
    '/api/turnos/barreira/encerrar',
    '/api/turnos/barreira/reconhecer',
  ],
};

export default criarRotaTurnos(process.env, configurarDependenciasNativas);
