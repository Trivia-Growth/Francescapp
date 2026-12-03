import { criarRotaContato } from './_shared/rota-contato.ts';

export const config = {
  path: '/api/pacientes/:paciente_id/contatos',
};

export default criarRotaContato(process.env);
