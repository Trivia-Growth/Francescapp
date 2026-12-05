import { criarRotaAgendaGoogle } from './_shared/rota-agenda-google.ts';

export const config = {
  path: [
    '/api/agenda/google/compromissos',
    '/api/agenda/google/operacoes',
    '/api/agenda/google/vinculos',
    '/api/agenda/google/reconciliar',
  ],
};

export default criarRotaAgendaGoogle(process.env);
