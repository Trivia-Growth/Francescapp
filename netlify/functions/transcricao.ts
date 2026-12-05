import { criarRotaTranscricao } from './_shared/rota-transcricao.ts';

export const config = {
  path: [
    '/api/pacientes/:paciente_id/transcricoes',
    '/api/pacientes/:paciente_id/transcricoes/:audio_id',
    '/api/transcricao/disponibilidade',
  ],
};

export default criarRotaTranscricao(process.env);
