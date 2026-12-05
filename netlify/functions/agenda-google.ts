import { criarRotaAgendaGoogle } from './_shared/rota-agenda-google.ts';

export const config = {
  path: [
    '/api/agenda/google/conectar',
    '/api/agenda/google/desconectar',
    '/api/agenda/google/desconexao/recibo',
    '/api/agenda/google/desconexao/cancelar',
    '/api/agenda/google/conexao',
    '/api/agenda/google/callback',
    '/api/agenda/google/compromissos',
    '/api/agenda/google/operacoes',
    '/api/agenda/google/vinculos',
    '/api/agenda/google/vinculos/retirar',
    '/api/agenda/google/vinculos/consulta',
    '/api/agenda/google/pendencia',
    '/api/agenda/google/reconciliar',
  ],
};

export default criarRotaAgendaGoogle(process.env);
