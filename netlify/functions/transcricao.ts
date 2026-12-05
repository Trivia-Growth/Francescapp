import { criarRotaTranscricao } from './_shared/rota-transcricao.ts';

export const config = {
  path: ['/api/pacientes/:paciente_id/transcricoes'],
};

export default criarRotaTranscricao(process.env);
